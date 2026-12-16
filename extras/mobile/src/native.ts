import { requireNativeView } from 'expo';
import type { Ref } from 'react';
import type { NativeSyntheticEvent, ViewProps } from 'react-native';

export interface TerminalInputEvent {
  data: string;
}

export interface TerminalResizeEvent {
  cols: number;
  rows: number;
}

export interface TerminalNativeHandle {
  writeOutput(data: string, reset: boolean): Promise<void>;
  writeOutputBase64(data: string, reset: boolean): Promise<void>;
  resetInput(): Promise<void>;
}

export interface TerminalNativeProps extends ViewProps {
  ref?: Ref<TerminalNativeHandle>;
  terminalKey: string;
  initialBuffer: string;
  fontSize: number;
  fontFamily: string;
  autoFocus?: boolean;
  readOnly?: boolean;
  appearanceScheme?: 'dark' | 'light';
  backgroundColor?: string;
  foregroundColor?: string;
  mutedForegroundColor?: string;
  sharedGrid?: number[];
  focusRequest?: number;
  onInput?: (event: NativeSyntheticEvent<TerminalInputEvent>) => void;
  onResize?: (event: NativeSyntheticEvent<TerminalResizeEvent>) => void;
}

export interface ComposerSelection {
  start: number;
  end: number;
}

export interface ComposerChangeEvent {
  value: string;
  selection: ComposerSelection;
  eventCount: number;
  dictationId?: number;
}

export interface ComposerPasteTextEvent extends ComposerChangeEvent {
  text: string;
}

export interface ComposerNativeHandle {
  focus(): Promise<void>;
  blur(): Promise<void>;
  setSelection(start: number, end: number): Promise<void>;
}

export interface ComposerNativeProps extends ViewProps {
  ref?: Ref<ComposerNativeHandle>;
  controlledDocumentJson: string;
  themeJson: string;
  clipboardFragment: string;
  placeholder: string;
  placeholderHint: string;
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  contentInsetVertical: number;
  singleLineCentered: boolean;
  editable: boolean;
  readOnly: boolean;
  scrollEnabled: boolean;
  autoFocus: boolean;
  autoCorrect: boolean;
  spellCheck: boolean;
  enterBehavior: 'send' | 'newline';
  submitEnabled: boolean;
  textPasteThresholdBytes: number;
  maxInputChars: number;
  onComposerChange?: (event: NativeSyntheticEvent<ComposerChangeEvent>) => void;
  onComposerSelectionChange?: (event: NativeSyntheticEvent<ComposerChangeEvent>) => void;
  onComposerSubmit?: (event: NativeSyntheticEvent<{ alternate: boolean }>) => void;
  onComposerPasteText?: (event: NativeSyntheticEvent<ComposerPasteTextEvent>) => void;
  onComposerFocus?: () => void;
  onComposerBlur?: () => void;
}

export const NativeTerminalView = requireNativeView<TerminalNativeProps>('T3TerminalSurface');
export const NativeComposerEditor = requireNativeView<ComposerNativeProps>('T3ComposerEditor');
