// Copied from pingdotgg/t3code (MIT, T3 Tools Inc.), adapted to take bytes as base64.
import { forwardRef, useImperativeHandle, useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { bytesToBase64 } from './bytes';
import { NativeTerminalView, type TerminalNativeHandle } from './native';

export interface TerminalSurfaceHandle {
  writeBytes(bytes: Uint8Array, reset?: boolean): void;
}

interface Props {
  terminalKey: string;
  sharedGrid?: number[];
  onInput(data: string): void;
  onResize(cols: number, rows: number): void;
  onTouch?(): void;
}

const BG = '#101114';
const FG = '#e6e6e6';

export const TerminalSurface = forwardRef<TerminalSurfaceHandle, Props>(function TerminalSurface(
  { terminalKey, sharedGrid, onInput, onResize, onTouch },
  ref,
) {
  const nativeRef = useRef<TerminalNativeHandle>(null);

  useImperativeHandle(ref, () => ({
    writeBytes(bytes, reset = false) {
      const view = nativeRef.current;
      if (!view) return;
      view.writeOutputBase64(bytesToBase64(bytes), reset).catch((error: unknown) => {
        console.warn('terminal write failed', error);
      });
    },
  }));

  return (
    <View style={styles.box} onTouchStart={onTouch}>
      <NativeTerminalView
        ref={nativeRef}
        style={styles.view}
        terminalKey={terminalKey}
        initialBuffer=""
        fontSize={11}
        fontFamily="monospace"
        appearanceScheme="dark"
        backgroundColor={BG}
        foregroundColor={FG}
        mutedForegroundColor="#8a8f98"
        sharedGrid={sharedGrid ?? []}
        onInput={(event) => onInput(event.nativeEvent.data)}
        onResize={(event) => onResize(event.nativeEvent.cols, event.nativeEvent.rows)}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  box: {
    flex: 1,
    minHeight: 60,
    backgroundColor: BG,
    borderWidth: 1,
    borderColor: '#2a2d34',
  },
  view: {
    flex: 1,
  },
});
