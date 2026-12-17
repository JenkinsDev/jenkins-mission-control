// Pure rules for voice input in the composer. The recognizer itself lives in useVoiceInput.ts.

// What has been said so far in one listening session. Android sends a final result for each
// finished stretch of speech and interim results for the stretch still being spoken.
export interface Transcript {
  finals: string;
  partial: string;
}

export const emptyTranscript: Transcript = { finals: "", partial: "" };

// Puts spoken text after what was typed, with one space between them when needed.
export function joinSpoken(typed: string, spoken: string): string {
  const said = spoken.trim();
  if (!said) return typed;
  if (!typed || /\s$/.test(typed)) return typed + said;
  return `${typed} ${said}`;
}

export function addResult(transcript: Transcript, text: string, isFinal: boolean): Transcript {
  if (isFinal) return { finals: joinSpoken(transcript.finals, text), partial: "" };
  return { finals: transcript.finals, partial: text.trim() };
}

export function spokenText(transcript: Transcript): string {
  return joinSpoken(transcript.finals, transcript.partial);
}

export const voiceUnavailable = "Voice input isn't available on this phone.";
export const voiceNeedsBuild = "Voice input needs the latest app build.";
export const microphoneRefused =
  "Microphone access is off. You can turn it on in the phone's settings.";

// The message to show for a recognizer error code, or null when there is nothing to say.
export function voiceErrorMessage(code: string): string | null {
  switch (code) {
    case "aborted":
      return null;
    case "not-allowed":
      return microphoneRefused;
    case "service-not-allowed":
    case "language-not-supported":
      return voiceUnavailable;
    case "no-speech":
    case "speech-timeout":
      return "No speech was heard.";
    case "network":
      return "Voice input needs an internet connection.";
    case "busy":
      return "Voice input is busy. Try again in a moment.";
    default:
      return "Voice input stopped because of an error.";
  }
}
