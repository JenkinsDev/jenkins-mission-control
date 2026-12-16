import { CameraView, useCameraPermissions } from 'expo-camera';
import type { BarcodeScanningResult } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import {
  AppState,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { useCore, useEnvironments } from '../../app/hooks';
import { useNav } from '../../app/routes';
import type { PairLink } from '../../core/index.ts';
import {
  BackBar,
  Button,
  Confirm,
  Icon,
  Panel,
  Screen,
  Skeleton,
  colors,
  radii,
  spacing,
  typography,
  usePageInsets,
  KeyboardSpace,
} from '../../ui';
import { formatPairingCode, pairingCodeForRequest } from './code';
import { pairErrorMessage } from './errors';
import { PairField } from './PairField';

/** What the desktop lists this phone as, for example "samsung SM-S926U". */
function deviceName(): string {
  if (Platform.OS !== 'android') return 'Phone';
  const { Brand, Model } = Platform.constants;
  return [Brand, Model].filter(Boolean).join(' ').slice(0, 80) || 'Android phone';
}

export function FirstRunScreen() {
  const nav = useNav();
  return (
    <Screen insets>
      <View style={styles.welcome}>
        <View style={styles.welcomeBody}>
          <Icon name="scan" size={34} color={colors.accent} />
          <Text style={styles.welcomeTitle}>Mission Control</Text>
          <Text style={styles.welcomeText}>
            Pair this phone with a machine on your Tailnet to see its agents, Kanban and
            usage here.
          </Text>
          <Text style={styles.welcomeText}>
            Open Mission Control on the computer, click Phone in the title bar, and scan the
            code it shows.
          </Text>
        </View>
        <Button
          label="Scan a code"
          variant="primary"
          icon="scan"
          onPress={() => nav.pair()}
          style={styles.welcomeButton}
        />
      </View>
    </Screen>
  );
}

export interface PairScreenProps {
  link?: string;
  focused?: boolean;
}

export function PairScreen({ link, focused = true }: PairScreenProps) {
  const insets = usePageInsets();
  const core = useCore();
  const nav = useNav();
  const environments = useEnvironments();
  const [permission, requestPermission] = useCameraPermissions();
  const [url, setUrl] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scanOpen, setScanOpen] = useState(!link);
  const [confirmLink, setConfirmLink] = useState<PairLink | null>(null);
  const [appActive, setAppActive] = useState(() => AppState.currentState === 'active');
  const requestedPermission = useRef(false);
  const scanned = useRef(false);
  const pairing = useRef(false);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setAppActive(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!link) return;
    try {
      const parsed = core.pairing.parseLink(link);
      setUrl(parsed.url);
      setCode(formatPairingCode(parsed.code));
      setError(null);
      setScanOpen(false);
      setConfirmLink(parsed);
    } catch (err) {
      setConfirmLink(null);
      setError(pairErrorMessage(err));
      setScanOpen(false);
    }
  }, [core, link]);

  useEffect(() => {
    if (!scanOpen) {
      requestedPermission.current = false;
      return;
    }
    if (!focused || !appActive) return;
    if (
      permission &&
      !permission.granted &&
      permission.canAskAgain &&
      !requestedPermission.current
    ) {
      requestedPermission.current = true;
      void requestPermission();
    }
  }, [appActive, focused, permission, requestPermission, scanOpen]);

  const startPair = (rawUrl: string, rawCode: string) => {
    if (pairing.current) return;
    const cleanUrl = rawUrl.trim();
    const cleanCode = pairingCodeForRequest(rawCode);
    if (!cleanUrl || !cleanCode) {
      setError(
        'Enter the machine address and pairing code shown by Mission Control on the computer, then try again.',
      );
      return;
    }
    const hadMachines = environments.length > 0;
    pairing.current = true;
    setBusy(true);
    setError(null);
    core.pairing
      .pair({ url: cleanUrl, code: cleanCode, device: deviceName() })
      .then(() => {
        pairing.current = false;
        setBusy(false);
        if (hadMachines) nav.back();
      })
      .catch((err: unknown) => {
        pairing.current = false;
        setBusy(false);
        setError(pairErrorMessage(err));
      });
  };

  const submit = () => {
    if (busy) return;
    startPair(url, code);
  };

  const confirmPair = () => {
    if (!confirmLink) return;
    const target = confirmLink;
    setConfirmLink(null);
    if (!busy) startPair(target.url, target.code);
  };

  const handleBarcode = (result: BarcodeScanningResult) => {
    if (scanned.current || busy) return;
    scanned.current = true;
    try {
      const parsed = core.pairing.parseLink(result.data);
      setUrl(parsed.url);
      setCode(formatPairingCode(parsed.code));
      setError(null);
      setScanOpen(false);
      setConfirmLink(null);
      startPair(parsed.url, parsed.code);
    } catch (err) {
      setError(pairErrorMessage(err));
      setScanOpen(false);
    }
  };

  const openScanner = () => {
    setError(null);
    setConfirmLink(null);
    scanned.current = false;
    setScanOpen(true);
  };

  const showCamera = scanOpen && focused && appActive;

  const cameraBox = () => {
    if (permission === null) {
      return (
        <View style={styles.cameraBox}>
          <Skeleton height={220} />
        </View>
      );
    }
    if (!permission.granted) {
      return (
        <View>
          <Text style={styles.scanText}>
            Mission Control needs the camera to scan the pairing code.
          </Text>
          {permission.canAskAgain ? (
            <Button
              label="Allow camera"
              variant="primary"
              onPress={() => {
                void requestPermission();
              }}
              style={styles.permissionButton}
            />
          ) : (
            <>
              <Text style={styles.scanText}>
                Camera access is off. Turn it on in Android Settings, or type the address and
                code below.
              </Text>
              <Button
                label="Open settings"
                onPress={() => {
                  void Linking.openSettings().catch(() => {});
                }}
                style={styles.permissionButton}
              />
            </>
          )}
        </View>
      );
    }
    return (
      <>
        <View style={styles.cameraBox}>
          {showCamera ? (
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={handleBarcode}
              onMountError={() => {
                setError(
                  'The camera could not start. Type the address and code below, then try again.',
                );
                setScanOpen(false);
              }}
            />
          ) : null}
        </View>
        <Text style={styles.scanText}>
          Open Mission Control on the computer and click Phone in the title bar for a code,
          then point the camera at it.
        </Text>
        <Button label="Type the address and code instead" onPress={() => setScanOpen(false)} />
      </>
    );
  };

  return (
    <View style={styles.root}>
      <Screen>
        <KeyboardSpace>
        <ScrollView contentContainerStyle={insets} keyboardShouldPersistTaps="handled">
        <BackBar
          title="Pair"
          subtitle="Connect this phone to a machine"
          onBack={nav.back}
          actions={null}
        />
          <Panel>
            <View style={styles.panelBody}>
              {scanOpen ? (
                cameraBox()
              ) : (
                <Button label="Scan a code" icon="scan" onPress={openScanner} />
              )}
            </View>
          </Panel>

          <Panel>
            <View style={styles.panelBody}>
              {error ? (
                <Text style={styles.error} accessibilityRole="alert">
                  {error}
                </Text>
              ) : null}
              <PairField
                label="Machine address"
                value={url}
                onChangeText={setUrl}
                placeholder="https://macbook.tailnet.ts.net:4318"
                editable={!busy}
                keyboardType="url"
              />
              <PairField
                label="Pairing code"
                value={code}
                onChangeText={(text) => setCode(formatPairingCode(text))}
                placeholder="Code from Mission Control"
                editable={!busy}
              />
              <Button
                label={busy ? 'Pairing…' : 'Pair'}
                variant="primary"
                onPress={submit}
                disabled={busy}
                style={styles.pairButton}
              />
            </View>
          </Panel>
        </ScrollView>
        </KeyboardSpace>
      </Screen>

      <Confirm
        visible={confirmLink !== null}
        title="Pair this phone?"
        message={
          confirmLink
            ? `Machine: ${confirmLink.name ?? 'Not given'}\nAddress: ${confirmLink.url}\n\nPairing gives this phone access to the machine's agents.`
            : undefined
        }
        confirmLabel="Pair"
        cancelLabel="Cancel"
        onConfirm={confirmPair}
        onCancel={() => setConfirmLink(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  welcome: {
    flex: 1,
    paddingHorizontal: spacing.x24,
    paddingTop: spacing.x24,
    paddingBottom: spacing.x24,
    justifyContent: 'space-between',
  },
  welcomeBody: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.x12,
  },
  welcomeTitle: {
    ...typography.title,
    textAlign: 'center',
    marginTop: spacing.x4,
  },
  welcomeText: {
    ...typography.body,
    color: colors.muted,
    textAlign: 'center',
  },
  welcomeButton: {
    height: 52,
  },
  panelBody: {
    padding: spacing.panelPadding,
  },
  cameraBox: {
    height: 220,
    borderRadius: radii.card,
    overflow: 'hidden',
    backgroundColor: colors.terminal,
  },
  scanText: {
    ...typography.small,
    color: colors.muted,
    marginTop: spacing.x12,
    marginBottom: spacing.x12,
  },
  permissionButton: {
    marginTop: spacing.x4,
  },
  error: {
    ...typography.small,
    color: colors.urgent,
    marginBottom: spacing.x4,
  },
  pairButton: {
    height: 52,
    marginTop: spacing.x20,
  },
});
