import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { useConnection, useCore } from '../../app/hooks';
import { useNav, type WebParams } from '../../app/routes';
import type { WebOpenResult } from '../../core/index.ts';
import {
  Icon,
  Screen,
  Skeleton,
  fontFamilies,
  rd,
  usePageInsets,
} from '../../ui';

function messageOf(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err) return err;
  if (err && typeof err === 'object') {
    const message = (err as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return 'Request failed';
}

function WebHeader({
  title,
  subtitle,
  onBack,
  onReload,
  reloadDisabled,
  topInset,
}: {
  title: string;
  subtitle: string;
  onBack: () => void;
  onReload: () => void;
  reloadDisabled: boolean;
  topInset: number;
}) {
  return (
    <View style={[styles.header, { paddingTop: 6 + topInset }]}>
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
      <Pressable
        style={[styles.headerButton, reloadDisabled ? styles.disabled : null]}
        onPress={onReload}
        disabled={reloadDisabled}
        accessibilityRole="button"
        accessibilityLabel="Reload"
        accessibilityState={{ disabled: reloadDisabled }}
        hitSlop={6}
      >
        <Icon name="reload" size={18} color={rd.text} />
      </Pressable>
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

function LoadingPage() {
  return (
    <View style={styles.loading}>
      <Skeleton width="45%" height={22} />
      <Skeleton width="90%" height={54} />
      <Skeleton width="75%" height={54} />
      <Skeleton width="82%" height={54} />
    </View>
  );
}

export function WebScreen({ environment, port, path }: WebParams) {
  const core = useCore();
  const nav = useNav();
  const connection = useConnection(environment);
  const insets = usePageInsets();
  const webRef = useRef<WebView<{}>>(null);
  const canGoBackRef = useRef(false);

  const [attempt, setAttempt] = useState(0);
  const [url, setUrl] = useState<string | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [webError, setWebError] = useState<string | null>(null);
  const [pageLoading, setPageLoading] = useState(true);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setRequestError(null);
    setWebError(null);
    setUrl(null);
    setPageLoading(true);
    setProgress(0);
    canGoBackRef.current = false;

    const handle = core.connection(environment);
    if (!handle) {
      setLoading(false);
      setRequestError('Not connected');
      return;
    }
    handle
      .request<WebOpenResult>('web.open', { port, path: path || '/' })
      .then((result) => {
        if (cancelled) return;
        if (!result?.url) {
          setRequestError('The bridge did not return a page address.');
          setLoading(false);
          return;
        }
        setUrl(result.url);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setRequestError(messageOf(err));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [core, environment, port, path, attempt]);

  const retry = useCallback(() => {
    setAttempt((value) => value + 1);
  }, []);

  const reload = useCallback(() => {
    if (!url || webError || requestError) {
      retry();
      return;
    }
    setPageLoading(true);
    setProgress(0.05);
    webRef.current?.reload();
  }, [requestError, retry, url, webError]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (url && !webError && !requestError && canGoBackRef.current) {
        webRef.current?.goBack();
        return true;
      }
      nav.back();
      return true;
    });
    return () => subscription.remove();
  }, [nav, requestError, url, webError]);

  const machineName = connection?.environment.name ?? environment;
  const header = (
    <WebHeader
      title={`localhost:${port}`}
      subtitle={machineName}
      onBack={() => nav.back()}
      onReload={reload}
      reloadDisabled={loading}
      topInset={insets.paddingTop}
    />
  );

  let body;
  if (loading) {
    body = <LoadingPage />;
  } else if (requestError) {
    body = (
      <View style={styles.center}>
        <StateMessage
          title="Couldn't open the page"
          message={requestError}
          actionLabel="Try again"
          onAction={retry}
        />
      </View>
    );
  } else if (webError) {
    body = (
      <View style={styles.center}>
        <StateMessage
          title="Couldn't load the page"
          message={webError}
          actionLabel="Try again"
          onAction={retry}
        />
      </View>
    );
  } else if (url) {
    const width = `${Math.max(0.04, Math.min(1, progress)) * 100}%`;
    body = (
      <View style={styles.web}>
        {pageLoading ? (
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width }]} />
          </View>
        ) : null}
        <WebView<{}>
          ref={webRef}
          source={{ uri: url }}
          style={styles.webview}
          javaScriptEnabled
          domStorageEnabled
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          allowsBackForwardNavigationGestures
          onLoadStart={() => {
            setPageLoading(true);
            setProgress(0.05);
          }}
          onLoadProgress={(event) => {
            setPageLoading(true);
            setProgress(event.nativeEvent.progress);
          }}
          onLoadEnd={() => {
            setPageLoading(false);
            setProgress(1);
          }}
          onNavigationStateChange={(state) => {
            canGoBackRef.current = state.canGoBack;
          }}
          onError={(event) => {
            setWebError(event.nativeEvent.description || "The page didn't load.");
            setPageLoading(false);
          }}
        />
      </View>
    );
  }

  return (
    <Screen backdrop={false} scrim={false} style={styles.root}>
      <View style={styles.root}>
        {header}
        {body}
      </View>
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
  disabled: {
    opacity: 0.4,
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
  loading: {
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 12,
  },
  center: {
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
  web: {
    flex: 1,
    backgroundColor: rd.phone,
  },
  progressTrack: {
    height: 2,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  progressFill: {
    height: 2,
    backgroundColor: rd.text,
  },
  webview: {
    flex: 1,
    backgroundColor: rd.phone,
  },
});
