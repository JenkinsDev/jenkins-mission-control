import { CameraView, useCameraPermissions } from 'expo-camera';
import type { BarcodeScanningResult } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useCore, useEnvironments } from '../../app/hooks';
import { useNav } from '../../app/routes';
import type { PairLink } from '../../core/index.ts';
import {
  Confirm,
  Icon,
  KeyboardSpace,
  Screen,
  Skeleton,
  fontFamilies,
  rd,
  usePageInsets,
} from '../../ui';
import { FormText, GoButton } from '../plus/formParts';
import { formatPairingCode, pairingCodeForRequest } from './code';
import { deviceName } from './device';
import { pairErrorMessage } from './errors';
import { PairField } from './PairField';
import { Card, PageHeader, SecondaryButton, pageStyles } from './parts';

export { deviceName } from './device';

export function FirstRunScreen() {
  const nav = useNav();
  const insets = usePageInsets();
  return (
    <Screen backdrop={false} scrim={false} style={pageStyles.root}>
      <View
        style={[
          styles.welcome,
          { paddingTop: insets.paddingTop + 24, paddingBottom: insets.paddingBottom + 24 },
        ]}
      >
        <View style={styles.welcomeBody}>
          <Icon name="scan" size={34} color={rd.text} />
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
        <GoButton label="Scan a code" onPress={() => nav.pair()} />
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
          <FormText style={styles.firstText}>
            Mission Control needs the camera to scan the pairing code.
          </FormText>
          {permission.canAskAgain ? (
            <GoButton
              label="Allow camera"
              onPress={() => {
                void requestPermission();
              }}
              style={styles.cardButton}
            />
          ) : (
            <>
              <FormText>
                Camera access is off. Turn it on in Android Settings, or type the address and
                code below.
              </FormText>
              <SecondaryButton
                label="Open settings"
                onPress={() => {
                  void Linking.openSettings().catch(() => {});
                }}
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
        <FormText>
          Open Mission Control on the computer and click Phone in the title bar for a code,
          then point the camera at it.
        </FormText>
        <SecondaryButton
          label="Type the address and code instead"
          onPress={() => setScanOpen(false)}
        />
      </>
    );
  };

  return (
    <View style={pageStyles.root}>
      <Screen backdrop={false} scrim={false} style={pageStyles.root}>
        <PageHeader
          title="Pair"
          subtitle="Connect this phone to a machine"
          onBack={nav.back}
          topInset={insets.paddingTop}
        />
        <KeyboardSpace>
          <ScrollView
            contentContainerStyle={[pageStyles.content, { paddingBottom: insets.paddingBottom }]}
            keyboardShouldPersistTaps="handled"
          >
            <Card style={styles.cardBody}>
              {scanOpen ? (
                cameraBox()
              ) : (
                <SecondaryButton
                  label="Scan a code"
                  icon="scan"
                  onPress={openScanner}
                  style={styles.firstButton}
                />
              )}
            </Card>

            <Card style={styles.cardBody}>
              {error ? (
                <FormText tone="error" style={styles.firstText}>
                  {error}
                </FormText>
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
              <GoButton label={busy ? 'Pairing…' : 'Pair'} onPress={submit} disabled={busy} />
            </Card>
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
  welcome: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: 'space-between',
  },
  welcomeBody: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  welcomeTitle: {
    marginTop: 4,
    fontFamily: fontFamilies.semiBold,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.22,
    color: rd.text,
    textAlign: 'center',
  },
  welcomeText: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
    color: rd.dim,
    textAlign: 'center',
  },
  cardBody: {
    padding: 14,
  },
  cameraBox: {
    height: 220,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  firstText: {
    marginTop: 0,
  },
  firstButton: {
    marginTop: 0,
  },
  cardButton: {
    marginTop: 10,
  },
});
