import { requireOptionalNativeModule } from "expo";
import type { ExpoSpeechRecognitionModule } from "expo-speech-recognition";

export type SpeechModule = typeof ExpoSpeechRecognitionModule;

let loaded: SpeechModule | null | undefined;

// Loads expo-speech-recognition only when its native part is in this build. An APK built
// before voice input was added doesn't have it, and importing the package there would throw.
export function loadSpeech(): SpeechModule | null {
  if (loaded !== undefined) return loaded;
  loaded = null;
  if (requireOptionalNativeModule("ExpoSpeechRecognition")) {
    try {
      loaded = (require("expo-speech-recognition") as typeof import("expo-speech-recognition"))
        .ExpoSpeechRecognitionModule;
    } catch {
      loaded = null;
    }
  }
  return loaded;
}
