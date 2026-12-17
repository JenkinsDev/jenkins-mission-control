// Copied from pingdotgg/t3code (MIT, T3 Tools Inc.), reduced to a plain message box.
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { NativeComposerEditor, type ComposerNativeHandle } from './native';
import { colors, fontFamilies } from './ui/theme';

interface Props {
  value: string;
  onChangeText(value: string): void;
  onSubmit(): void;
  onLog(line: string): void;
  onFocusChange?(focused: boolean): void;
  placeholder?: string;
}

const THEME_JSON = JSON.stringify({
  text: colors.text,
  placeholder: colors.dim,
  selection: colors.accent,
});

export function MessageBox({ value, onChangeText, onSubmit, onLog, onFocusChange, placeholder = 'Message' }: Props) {
  const nativeRef = useRef<ComposerNativeHandle>(null);
  const eventCountRef = useRef(0);
  const [eventCount, setEventCount] = useState(0);

  const acceptEvent = (nextCount: number) => {
    eventCountRef.current = nextCount;
    setEventCount(nextCount);
  };

  const documentJson = JSON.stringify({
    value,
    selection: null,
    tokensJson: '[]',
    mostRecentEventCount: eventCount,
    dictationId: 0,
    isNativeEcho: false,
  });

  return (
    <View style={styles.box}>
      <NativeComposerEditor
        ref={nativeRef}
        style={styles.editor}
        controlledDocumentJson={documentJson}
        themeJson={THEME_JSON}
        clipboardFragment=""
        placeholder={placeholder}
        placeholderHint=""
        fontFamily={fontFamilies.regular}
        fontSize={16}
        lineHeight={22}
        contentInsetVertical={11}
        singleLineCentered={false}
        editable
        readOnly={false}
        scrollEnabled
        autoFocus={false}
        autoCorrect
        spellCheck
        enterBehavior="newline"
        submitEnabled
        textPasteThresholdBytes={0}
        maxInputChars={100000}
        onComposerChange={(event) => {
          const e = event.nativeEvent;
          acceptEvent(e.eventCount);
          onLog(`msg ${JSON.stringify(e.value)} sel ${e.selection.start}..${e.selection.end}`);
          onChangeText(e.value);
        }}
        onComposerSelectionChange={(event) => {
          acceptEvent(event.nativeEvent.eventCount);
        }}
        onComposerSubmit={(event) => {
          onLog(`msg submit alt=${event.nativeEvent.alternate}`);
          onSubmit();
        }}
        onComposerPasteText={(event) => {
          const e = event.nativeEvent;
          acceptEvent(e.eventCount);
          onLog(`msg paste ${JSON.stringify(e.text)}`);
          onChangeText(e.value);
        }}
        onComposerFocus={() => {
          onLog('msg focus');
          onFocusChange?.(true);
        }}
        onComposerBlur={() => {
          onLog('msg blur');
          onFocusChange?.(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    minHeight: 44,
    maxHeight: 132,
  },
  editor: {
    minHeight: 44,
    paddingHorizontal: 8,
  },
});
