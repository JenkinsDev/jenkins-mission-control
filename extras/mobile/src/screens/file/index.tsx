import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useConnection, useCore } from '../../app/hooks';
import { useNav, type FileParams } from '../../app/routes';
import { RpcError } from '../../core/client.ts';
import { terminalKey, type FileReadResult } from '../../core/index.ts';
import { MarkdownText } from '../agent/MarkdownText';
import { useLinks } from '../agent/useLinks';
import {
  Empty,
  Screen,
  Skeleton,
  TitleBar,
  colors,
  fontFamilies,
  spacing,
  typography,
  usePageInsets,
} from '../../ui';

const LINE_HEIGHT = 20;

function fileName(path: string): string {
  const parts = path.split('/').filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : path;
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function messageOf(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err) return err;
  if (err && typeof err === 'object') {
    const message = (err as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return 'Request failed';
}

function fileErrorMessage(err: unknown): string {
  if (err instanceof RpcError) {
    if (err.code === 'not_found') {
      return "This file isn't in the agent's folder, or it doesn't exist.";
    }
    return err.message || messageOf(err);
  }
  return messageOf(err);
}

function LoadingLines() {
  return (
    <View style={styles.loading}>
      <Skeleton width="55%" height={16} />
      <Skeleton width="80%" height={16} />
      <Skeleton width="65%" height={16} />
      <Skeleton width="72%" height={16} />
      <Skeleton width="45%" height={16} />
    </View>
  );
}

export function FileScreen({ environment, terminal, path, line }: FileParams) {
  const core = useCore();
  const nav = useNav();
  const connection = useConnection(environment);
  const insets = usePageInsets();
  const { onLink, message: linkMessage } = useLinks(terminalKey(environment, terminal));

  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<FileReadResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [headerHeight, setHeaderHeight] = useState(0);
  const [listReady, setListReady] = useState(false);
  const listRef = useRef<FlatList<string>>(null);
  const scrolledRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setResult(null);
    setHeaderHeight(0);
    setListReady(false);
    scrolledRef.current = null;

    const handle = core.connection(environment);
    if (!handle) {
      setLoading(false);
      setError('Not connected');
      return;
    }
    handle
      .request<FileReadResult>('file.read', { terminal, path })
      .then((value) => {
        if (cancelled) return;
        setResult(value);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(fileErrorMessage(err));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [core, environment, terminal, path, attempt]);

  const retry = useCallback(() => {
    setAttempt((value) => value + 1);
  }, []);

  const title = result?.name ?? fileName(path);
  const machineName = connection?.environment.name ?? environment;
  const isMarkdown = /\.md$/i.test(result?.name ?? path);
  const lines = useMemo(
    () => (result && !isMarkdown ? result.text.split('\n') : []),
    [result, isMarkdown],
  );
  const lineIndex =
    line !== null && line >= 1 && line <= lines.length ? line - 1 : -1;

  const header = (
    <View onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.height)}>
      <TitleBar title={title} subtitle={machineName} onBack={() => nav.back()} />
    </View>
  );

  const scrollToLine = useCallback(
    (force: boolean) => {
      if (lineIndex < 0 || headerHeight <= 0) return;
      const key = `${path}:${line ?? 0}:${attempt}`;
      if (!force && scrolledRef.current === key) return;
      scrolledRef.current = key;
      listRef.current?.scrollToOffset({
        offset: insets.paddingTop + headerHeight + lineIndex * LINE_HEIGHT,
        animated: false,
      });
    },
    [attempt, headerHeight, insets.paddingTop, line, lineIndex, path],
  );

  useEffect(() => {
    if (listReady) scrollToLine(false);
  }, [listReady, scrollToLine]);

  const renderLine = useCallback(
    ({ item, index }: { item: string; index: number }) => (
      <View
        style={[
          styles.lineRow,
          index === lineIndex ? styles.lineHighlight : null,
        ]}
      >
        <Text style={[styles.lineNumber, { minWidth: Math.max(36, String(lines.length).length * 8 + 20) }]}>
          {index + 1}
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.lineScroll}
          contentContainerStyle={styles.lineScrollContent}
        >
          <Text style={styles.code}>{item.length > 0 ? item : ' '}</Text>
        </ScrollView>
      </View>
    ),
    [lineIndex, lines.length],
  );

  const truncatedNote = result?.truncated ? (
    <Text style={styles.truncated}>
      Showing the first 512 KB of {formatSize(result.size)}.
    </Text>
  ) : null;

  if (loading || error || !result) {
    return (
      <Screen>
        <ScrollView
          contentContainerStyle={[
            styles.stateContent,
            { paddingTop: insets.paddingTop, paddingBottom: insets.paddingBottom },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {header}
          {loading ? (
            <LoadingLines />
          ) : (
            <View style={styles.stateBody}>
              <Empty
                title="Couldn't open this file"
                message={error ?? 'Request failed'}
                actionLabel="Try again"
                onAction={retry}
              />
            </View>
          )}
        </ScrollView>
      </Screen>
    );
  }

  if (isMarkdown) {
    return (
      <Screen>
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingTop: insets.paddingTop, paddingBottom: insets.paddingBottom },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {header}
          <View style={styles.markdownBody}>
            <MarkdownText text={result.text} onLink={onLink} />
            {linkMessage ? <Text style={styles.linkError}>{linkMessage}</Text> : null}
            {truncatedNote}
          </View>
        </ScrollView>
      </Screen>
    );
  }

  return (
    <Screen>
      <FlatList
        ref={listRef}
        data={lines}
        keyExtractor={(_, index) => String(index)}
        renderItem={renderLine}
        getItemLayout={(_, index) => ({
          length: LINE_HEIGHT,
          offset: insets.paddingTop + headerHeight + index * LINE_HEIGHT,
          index,
        })}
        ListHeaderComponent={header}
        ListFooterComponent={truncatedNote ?? undefined}
        contentContainerStyle={{
          paddingTop: insets.paddingTop,
          paddingBottom: insets.paddingBottom,
        }}
        extraData={lineIndex}
        showsVerticalScrollIndicator={false}
        onLayout={() => setListReady(true)}
        onContentSizeChange={() => {
          if (listReady) scrollToLine(true);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  stateContent: {
    flexGrow: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  stateBody: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.screenEdge,
  },
  loading: {
    paddingHorizontal: spacing.screenEdge,
    paddingTop: spacing.x16,
    gap: spacing.x12,
  },
  markdownBody: {
    paddingHorizontal: spacing.screenEdge,
    paddingBottom: spacing.x24,
  },
  linkError: {
    ...typography.small,
    color: colors.blocked,
    marginTop: spacing.x8,
  },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: LINE_HEIGHT,
  },
  lineHighlight: {
    backgroundColor: colors.tagBackground,
  },
  lineNumber: {
    ...typography.small,
    fontFamily: fontFamilies.mono,
    lineHeight: LINE_HEIGHT,
    color: colors.dim,
    textAlign: 'right',
    paddingRight: spacing.x12,
    paddingLeft: spacing.screenEdge,
  },
  lineScroll: {
    flex: 1,
  },
  lineScrollContent: {
    paddingRight: spacing.screenEdge,
  },
  code: {
    ...typography.small,
    fontFamily: fontFamilies.mono,
    lineHeight: LINE_HEIGHT,
    color: colors.text,
  },
  truncated: {
    ...typography.small,
    color: colors.dim,
    paddingHorizontal: spacing.screenEdge,
    paddingTop: spacing.x12,
    paddingBottom: spacing.x16,
  },
});
