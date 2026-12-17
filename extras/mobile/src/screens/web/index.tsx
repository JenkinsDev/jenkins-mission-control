import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { useConnection, useCore } from '../../app/hooks';
import { useNav, type WebParams } from '../../app/routes';
import type { WebOpenResult } from '../../core/index.ts';
import {
  Empty,
  IconButton,
  Screen,
  Skeleton,
  TitleBar,
  colors,
  spacing,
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
    <View style={{ paddingTop: insets.paddingTop }}>
      <TitleBar
        title={`localhost:${port}`}
        subtitle={machineName}
        onBack={() => nav.back()}
        actions={
          <IconButton
            icon="reload"
            label="Reload"
            onPress={reload}
            disabled={loading}
          />
        }
      />
    </View>
  );

  let body;
  if (loading) {
    body = <LoadingPage />;
  } else if (requestError) {
    body = (
      <View style={styles.center}>
        <Empty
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
        <Empty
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
    <Screen>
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
  },
  loading: {
    paddingHorizontal: spacing.screenEdge,
    paddingTop: spacing.x16,
    gap: spacing.x12,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.screenEdge,
  },
  web: {
    flex: 1,
    backgroundColor: colors.background,
  },
  progressTrack: {
    height: 2,
    backgroundColor: colors.barTrack,
  },
  progressFill: {
    height: 2,
    backgroundColor: colors.accent,
  },
  webview: {
    flex: 1,
    backgroundColor: colors.background,
  },
});
