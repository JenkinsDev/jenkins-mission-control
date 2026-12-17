import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useConnection, useCore } from '../../app/hooks';
import { useNav, type FileParams } from '../../app/routes';
import { RpcError } from '../../core/client.ts';
import { terminalKey, type FileReadResult } from '../../core/index.ts';
import { MarkdownText } from '../agent/MarkdownText';
import { useLinks } from '../agent/useLinks';
import {
  Icon,
  Screen,
  Skeleton,
  fontFamilies,
  rd,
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

function FileHeader({
  title,
  subtitle,
  onBack,
}: {
  title: string;
  subtitle: string;
  onBack: () => void;
}) {
  return (
    <View style={styles.header}>
      <Pressable
        style={styles.headerButton}
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel="Back"
        hitSlop={6}
      >
        <Icon name="back" size={18} color={rd.text} />
      </Pressable>
      <View style={styles.who}>
        <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function StateMessage({
  title,
  message,
  actionLabel,
  onAction,
}: {
  title: string;
  message: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <View style={styles.state}>
      <Text style={styles.stateTitle}>{title}</Text>
      <Text style={styles.stateMessage}>{message}</Text>
      <Pressable
        style={styles.stateButton}
        onPress={onAction}
        accessibilityRole="button"
        accessibilityLabel={actionLabel}
        hitSlop={6}
      >
        <Text style={styles.stateButtonText}>{actionLabel}</Text>
      </Pressable>
    </View>
  );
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
      <FileHeader title={title} subtitle={machineName} onBack={() => nav.back()} />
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
      <Screen backdrop={false} scrim={false} style={styles.root}>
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
              <StateMessage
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
      <Screen backdrop={false} scrim={false} style={styles.root}>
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
    <Screen backdrop={false} scrim={false} style={styles.root}>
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
  root: {
    flex: 1,
    backgroundColor: rd.phone,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 6,
    paddingBottom: 10,
    paddingHorizontal: 14,
    backgroundColor: 'rgba(11,12,20,0.94)',
  },
  headerButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: rd.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  who: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 16,
    lineHeight: 21,
    color: rd.text,
  },
  subtitle: {
    marginTop: 2,
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
    color: rd.faint,
  },
  stateContent: {
    flexGrow: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  stateBody: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  state: {
    alignItems: 'center',
    padding: 24,
    gap: 8,
  },
  stateTitle: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 16,
    lineHeight: 21,
    color: rd.text,
    textAlign: 'center',
  },
  stateMessage: {
    fontFamily: fontFamilies.regular,
    fontSize: 13.5,
    lineHeight: 19,
    color: rd.dim,
    textAlign: 'center',
  },
  stateButton: {
    marginTop: 4,
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 9,
    backgroundColor: 'rgba(255,255,255,0.07)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateButtonText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 13.5,
    lineHeight: 17,
    color: rd.text,
  },
  loading: {
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 12,
  },
  markdownBody: {
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  linkError: {
    marginTop: 8,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.needs,
  },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: LINE_HEIGHT,
  },
  lineHighlight: {
    backgroundColor: rd.card,
  },
  lineNumber: {
    fontFamily: fontFamilies.mono,
    fontSize: 14,
    lineHeight: LINE_HEIGHT,
    color: rd.faint,
    textAlign: 'right',
    paddingRight: 12,
    paddingLeft: 16,
  },
  lineScroll: {
    flex: 1,
  },
  lineScrollContent: {
    paddingRight: 16,
  },
  code: {
    fontFamily: fontFamilies.mono,
    fontSize: 14,
    lineHeight: LINE_HEIGHT,
    color: rd.text,
  },
  truncated: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.dim,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
  },
});
