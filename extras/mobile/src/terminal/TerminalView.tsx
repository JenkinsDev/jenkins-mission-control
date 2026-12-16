import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { StyleSheet, Text, View } from "react-native";

import { useCore } from "../app/hooks";
import { bytesToBase64 } from "../bytes";
import type { TerminalMode, TerminalHandle } from "../core/index.ts";
import type { TerminalNativeHandle } from "../native";
import { NativeTerminalView } from "../native";
import { Button, colors, fontFamilies, typography } from "../ui";
import { createTerminalTail, type TailInfo } from "./textTail";

export interface TerminalViewHandle {
  input(data: string): void;
}

export interface TerminalViewProps {
  environment: string;
  terminal: string;
  mode: TerminalMode;
  online: boolean;
  placeholderText?: string;
  fontSize?: number;
  initialCols?: number | null;
  initialRows?: number | null;
  trackPrompt?: boolean;
  onTail?: (info: TailInfo) => void;
  style?: StyleProp<ViewStyle>;
}

const EMPTY_GRID: number[] = [];
const TERMINAL_FG = "#d6d6f5";
const TERMINAL_MUTED = "#6b6b94";

function messageOf(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === "string" && err) return err;
  return "Terminal could not open";
}

export const TerminalView = forwardRef<TerminalViewHandle, TerminalViewProps>(function TerminalView(
  {
    environment,
    terminal,
    mode,
    online,
    placeholderText = "Offline",
    fontSize = 12,
    initialCols,
    initialRows,
    trackPrompt = false,
    onTail,
    style,
  },
  ref,
) {
  const core = useCore();
  const nativeRef = useRef<TerminalNativeHandle>(null);
  const handleRef = useRef<TerminalHandle | null>(null);
  const tailRef = useRef(createTerminalTail());
  const lastReportRef = useRef<TailInfo | null>(null);
  const trackRef = useRef(trackPrompt);
  const onTailRef = useRef(onTail);
  const initialColsRef = useRef(initialCols);
  const initialRowsRef = useRef(initialRows);
  const measuredRef = useRef<{ cols: number; rows: number } | null>(null);

  trackRef.current = trackPrompt;
  onTailRef.current = onTail;
  initialColsRef.current = initialCols;
  initialRowsRef.current = initialRows;

  const [grid, setGrid] = useState<number[] | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  const [measured, setMeasured] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const reportTail = useCallback(() => {
    const callback = onTailRef.current;
    if (!callback) return;
    const next = tailRef.current.summary();
    const previous = lastReportRef.current;
    if (
      previous &&
      previous.options === next.options
    ) {
      return;
    }
    lastReportRef.current = next;
    callback(next);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      input(data: string) {
        if (mode !== "control" || !online) return;
        void handleRef.current?.input(data);
      },
    }),
    [mode, online],
  );

  useEffect(() => {
    if (!trackPrompt) return;
    reportTail();
  }, [trackPrompt, reportTail]);

  useEffect(() => {
    setClosed(null);
    if (!online) {
      setGrid(null);
      return;
    }
    // Control sets the program's size, so it waits for the native view to
    // measure how many columns really fit.
    const fits = measuredRef.current;
    if (mode === "control" && !fits) return;

    tailRef.current.reset();
    lastReportRef.current = null;
    if (trackRef.current) reportTail();

    const size =
      mode === "control" && fits
        ? fits
        : {
            cols: Math.max(2, initialColsRef.current ?? 80),
            rows: Math.max(2, initialRowsRef.current ?? 24),
          };

    let cancelled = false;
    let handle: TerminalHandle | null = null;
    try {
      handle = core.openTerminal(environment, {
        terminal,
        cols: size.cols,
        rows: size.rows,
        mode,
        onBytes(bytes, reset) {
          if (cancelled) return;
          nativeRef.current
            ?.writeOutputBase64(bytesToBase64(bytes), reset ?? false)
            .catch((error: unknown) => {
              console.warn("terminal write failed", error);
            });
          tailRef.current.write(bytes);
          if (trackRef.current) reportTail();
        },
        onSize(cols, rows) {
          if (cancelled) return;
          setGrid((previous) =>
            previous && previous[0] === cols && previous[1] === rows
              ? previous
              : [cols, rows],
          );
        },
        onClear() {
          if (cancelled) return;
          nativeRef.current?.writeOutputBase64("", true).catch(() => {});
          tailRef.current.reset();
          lastReportRef.current = null;
        },
        onClosed(reason) {
          if (cancelled) return;
          setClosed(reason ?? "closed");
        },
      });
    } catch (err) {
      setClosed(messageOf(err));
      return;
    }

    handleRef.current = handle;
    return () => {
      cancelled = true;
      if (handleRef.current === handle) handleRef.current = null;
      void handle?.close();
    };
  }, [
    core,
    environment,
    terminal,
    mode,
    online,
    attempt,
    measured,
    reportTail,
  ]);

  const onInput = useCallback(
    (data: string) => {
      if (mode !== "control" || !online) return;
      void handleRef.current?.input(data);
    },
    [mode, online],
  );

  const onResize = useCallback(
    (cols: number, rows: number) => {
      measuredRef.current = { cols, rows };
      setMeasured(true);
      if (mode !== "control" || !online) return;
      void handleRef.current?.resize(cols, rows);
    },
    [mode, online],
  );

  if (!online) {
    return (
      <View style={[styles.root, styles.placeholder, style]}>
        <Text style={styles.placeholderText} numberOfLines={2}>
          {placeholderText}
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.root, style]}>
      <NativeTerminalView
        ref={nativeRef}
        style={styles.view}
        terminalKey={`${environment}:${terminal}:${mode}`}
        initialBuffer=""
        fontSize={fontSize}
        fontFamily={fontFamilies.mono}
        autoFocus={mode === "control"}
        readOnly={mode === "watch"}
        focusable={mode === "control"}
        focusRequest={mode === "control" ? 1 : 0}
        appearanceScheme="dark"
        backgroundColor={colors.terminal}
        foregroundColor={TERMINAL_FG}
        mutedForegroundColor={TERMINAL_MUTED}
        sharedGrid={grid ?? EMPTY_GRID}
        onInput={(event) => onInput(event.nativeEvent.data)}
        onResize={(event) => onResize(event.nativeEvent.cols, event.nativeEvent.rows)}
      />
      {closed ? (
        <View style={styles.overlay}>
          <Text style={styles.closedText} numberOfLines={3}>
            {closed === "closed" ? "Terminal closed" : `Terminal closed: ${closed}`}
          </Text>
          <Button
            label="Try again"
            variant="plain"
            onPress={() => setAttempt((value) => value + 1)}
          />
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  root: {
    flex: 1,
    minHeight: 0,
    backgroundColor: colors.terminal,
    overflow: "hidden",
  },
  placeholder: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  placeholderText: {
    ...typography.small,
    color: colors.dim,
    textAlign: "center",
  },
  view: {
    flex: 1,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(10,12,26,0.92)",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 12,
  },
  closedText: {
    ...typography.small,
    color: colors.muted,
    textAlign: "center",
  },
});
