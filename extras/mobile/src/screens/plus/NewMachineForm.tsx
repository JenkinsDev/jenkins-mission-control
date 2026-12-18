import { CameraView, useCameraPermissions } from 'expo-camera';
import type { BarcodeScanningResult } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, StyleSheet, View } from 'react-native';

import { useCore } from '../../app/hooks.ts';
import { useShell } from '../../app/shell';
import { formatPairingCode, pairingCodeForRequest } from '../pairing/code';
import { deviceName } from '../pairing/device';
import { pairErrorMessage } from '../pairing/errors';
import { PairField } from '../pairing/PairField';
import { SecondaryButton } from '../pairing/parts';
import { FormHeader, FormLabel, FormText, GoButton } from './formParts';

// The + sheet's New machine form. It pairs the same way as PairScreen
// (src/screens/pairing/index.tsx): scan the code Mission Control shows on the computer, or
// type its address and code. Pairing links opened from outside the app still go to PairScreen.

export interface NewMachineFormProps {
  /** Back to the + sheet's chooser. */
  onBack: () => void;
  /** The machine was paired: close the + sheet. */
  onDone: () => void;
}

export function NewMachineForm({ onBack, onDone }: NewMachineFormProps) {
  const core = useCore();
  const shell = useShell();
  const [permission, requestPermission] = useCameraPermissions();
  const [url, setUrl] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scanOpen, setScanOpen] = useState(true);
  const [appActive, setAppActive] = useState(() => AppState.currentState === 'active');
  const requestedPermission = useRef(false);
  const scanned = useRef(false);
  const pairing = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setAppActive(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!scanOpen) {
      requestedPermission.current = false;
      return;
    }
    if (!appActive) return;
    if (
      permission &&
      !permission.granted &&
      permission.canAskAgain &&
      !requestedPermission.current
    ) {
      requestedPermission.current = true;
      void requestPermission();
    }
  }, [appActive, permission, requestPermission, scanOpen]);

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
    pairing.current = true;
    setBusy(true);
    setError(null);
    core.pairing
      .pair({ url: cleanUrl, code: cleanCode, device: deviceName() })
      .then(() => {
        pairing.current = false;
        if (!mounted.current) return;
        setBusy(false);
        onDone();
        shell.goTo(2);
      })
      .catch((err: unknown) => {
        pairing.current = false;
        if (!mounted.current) return;
        setBusy(false);
        setError(pairErrorMessage(err));
      });
  };

  const submit = () => {
    if (busy) return;
    startPair(url, code);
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
      startPair(parsed.url, parsed.code);
    } catch (err) {
      setError(pairErrorMessage(err));
      setScanOpen(false);
    }
  };

  const openScanner = () => {
    setError(null);
    scanned.current = false;
    setScanOpen(true);
  };

  const scanner = () => {
    if (permission === null) {
      return <View style={styles.cameraBox} />;
    }
    if (!permission.granted) {
      return (
        <>
          <FormText style={styles.firstText}>
            Mission Control needs the camera to scan the pairing code.
          </FormText>
          {permission.canAskAgain ? (
            <SecondaryButton
              label="Allow camera"
              onPress={() => {
                void requestPermission();
              }}
            />
          ) : (
            <>
              <FormText>
                Camera access is off. Turn it on in Android Settings, or type the address and code
                below.
              </FormText>
              <SecondaryButton
                label="Open settings"
                onPress={() => {
                  void Linking.openSettings().catch(() => {});
                }}
              />
            </>
          )}
        </>
      );
    }
    return (
      <>
        <View style={styles.cameraBox}>
          {appActive ? (
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={handleBarcode}
              onMountError={() => {
                setError('The camera could not start. Type the address and code below, then try again.');
                setScanOpen(false);
              }}
            />
          ) : null}
        </View>
        <FormText>
          Open Mission Control on the computer and click Phone in the title bar for a code, then
          point the camera at it.
        </FormText>
        <SecondaryButton
          label="Type the address and code instead"
          onPress={() => setScanOpen(false)}
        />
      </>
    );
  };

  return (
    <>
      <FormHeader title="New machine" onBack={onBack} />
      <FormLabel>Scan</FormLabel>
      {scanOpen ? scanner() : <SecondaryButton label="Scan a code" onPress={openScanner} style={styles.secondaryFirst} />}
      {error ? (
        <FormText tone="error" style={styles.error}>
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
      <GoButton label={busy ? 'Pairing…' : 'Pair'} disabled={busy} onPress={submit} />
    </>
  );
}

const styles = StyleSheet.create({
  cameraBox: {
    height: 220,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  firstText: {
    marginTop: 0,
  },
  error: {
    marginTop: 10,
  },
  secondaryFirst: {
    marginTop: 0,
  },
});
