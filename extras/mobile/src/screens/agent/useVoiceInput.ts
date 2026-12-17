import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { loadSpeech } from "./speech";
import {
  addResult,
  emptyTranscript,
  joinSpoken,
  microphoneRefused,
  spokenText,
  voiceErrorMessage,
  voiceNeedsBuild,
  voiceUnavailable,
} from "./voice";

export interface VoiceInput {
  listening: boolean;
  error: string | null;
  // Starts listening, or stops when already listening.
  toggle: () => void;
  // Stops at once, drops anything not yet written and clears the message, for example on send.
  cancel: () => void;
  // Pass the message box's own changes through this. Typing while listening stops listening.
  onUserChange: (value: string) => void;
}

// Dictation into the composer with Android's own recognizer. Recognized text is written into
// the message box after whatever was typed before listening started. It never sends.
export function useVoiceInput(
  value: string,
  onChangeText: (value: string) => void,
): VoiceInput {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeRef = useRef(false);
  const startingRef = useRef(false);
  const mountedRef = useRef(true);
  const baseRef = useRef("");
  const transcriptRef = useRef(emptyTranscript);
  // Every value written this session, so the message box echoing one back isn't taken for typing.
  const writtenRef = useRef(new Set<string>());
  const valueRef = useRef(value);
  valueRef.current = value;
  const changeRef = useRef(onChangeText);
  changeRef.current = onChangeText;

  const finish = useCallback(() => {
    activeRef.current = false;
    writtenRef.current = new Set();
    setListening(false);
  }, []);

  const cancel = useCallback(() => {
    setError(null);
    if (!activeRef.current) return;
    finish();
    loadSpeech()?.abort();
  }, [finish]);

  useEffect(() => {
    const speech = loadSpeech();
    if (!speech) return;
    const subscriptions = [
      speech.addListener("result", (event) => {
        if (!activeRef.current) return;
        const text = event.results[0]?.transcript ?? "";
        transcriptRef.current = addResult(transcriptRef.current, text, event.isFinal);
        const next = joinSpoken(baseRef.current, spokenText(transcriptRef.current));
        writtenRef.current.add(next);
        changeRef.current(next);
      }),
      speech.addListener("error", (event) => {
        if (!activeRef.current) return;
        setError(voiceErrorMessage(event.error));
        finish();
      }),
      speech.addListener("end", () => {
        if (!activeRef.current) return;
        finish();
      }),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, [finish]);

  const toggle = useCallback(async () => {
    const speech = loadSpeech();
    if (!speech) {
      setError(voiceNeedsBuild);
      return;
    }
    if (activeRef.current) {
      // Stopping keeps what was heard: the recognizer sends its last result before it ends.
      setListening(false);
      speech.stop();
      return;
    }
    if (startingRef.current) return;
    startingRef.current = true;
    setError(null);
    try {
      if (!speech.isRecognitionAvailable()) {
        setError(voiceUnavailable);
        return;
      }
      const permission = await speech.requestPermissionsAsync();
      if (!mountedRef.current) return;
      if (!permission.granted) {
        setError(microphoneRefused);
        return;
      }
      baseRef.current = valueRef.current;
      transcriptRef.current = emptyTranscript;
      writtenRef.current = new Set();
      activeRef.current = true;
      setListening(true);
      speech.start({
        // An empty language makes Android use the device's own language.
        lang: "",
        interimResults: true,
        continuous: true,
        maxAlternatives: 1,
      });
    } catch {
      activeRef.current = false;
      setListening(false);
      setError(voiceUnavailable);
    } finally {
      startingRef.current = false;
    }
  }, []);

  const onUserChange = useCallback(
    (next: string) => {
      if (activeRef.current && !writtenRef.current.has(next)) cancel();
      changeRef.current(next);
    },
    [cancel],
  );

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background" && activeRef.current) {
        setListening(false);
        loadSpeech()?.stop();
      }
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (activeRef.current) {
        activeRef.current = false;
        loadSpeech()?.abort();
      }
    };
  }, []);

  const toggleNow = useCallback(() => void toggle(), [toggle]);

  return {
    listening,
    error,
    toggle: toggleNow,
    cancel,
    onUserChange,
  };
}
