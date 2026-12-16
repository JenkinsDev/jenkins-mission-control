import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Dimensions,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BridgeClient, type BridgeStatus, type BridgeTerminal } from '../BridgeClient';
import { formatBytes, utf8Encode } from '../bytes';
import { KEY_BAR, type KeyBarItem } from '../keys';
import { MessageBox } from '../MessageBox';
import { TerminalSurface, type TerminalSurfaceHandle } from '../TerminalSurface';
import { colors } from '../ui/theme';

function localEcho(bytes: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (const b of bytes) {
    if (b === 0x0d) {
      out.push(0x0d, 0x0a);
    } else if (b === 0x7f || b === 0x08) {
      out.push(0x08, 0x20, 0x08);
    } else if (b === 0x09) {
      out.push(0x09);
    } else if (b < 0x20) {
      out.push(0x5e, b === 0x00 ? 0x40 : b + 0x40);
    } else {
      out.push(b);
    }
  }
  return Uint8Array.from(out);
}

export interface TestScreenProps {
  onBack(): void;
  onOpenGallery(): void;
}

export function TestScreen({ onBack, onOpenGallery }: TestScreenProps) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const screenHeight = Dimensions.get('screen').height;
  const compact = windowHeight < 500;

  const [rootHeight, setRootHeight] = useState(0);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [logs, setLogs] = useState<string[]>(['ready']);
  const [activeTarget, setActiveTarget] = useState<'local' | 'bridge'>('local');
  const [bridgeUrl, setBridgeUrl] = useState('');
  const [bridgeToken, setBridgeToken] = useState('');
  const [bridgeStatus, setBridgeStatus] = useState<BridgeStatus>('disconnected');
  const [bridgeDetail, setBridgeDetail] = useState('not connected');
  const [bridgeTerminals, setBridgeTerminals] = useState<BridgeTerminal[]>([]);
  const [bridgeOpen, setBridgeOpen] = useState<string | null>(null);
  const [bridgeGrid, setBridgeGrid] = useState<number[]>([]);
  const [message, setMessage] = useState('');

  const localRef = useRef<TerminalSurfaceHandle>(null);
  const bridgeTermRef = useRef<TerminalSurfaceHandle>(null);
  const logRef = useRef<ScrollViewInstance>(null);

  const addLog = useCallback((line: string) => {
    setLogs((previous) => [...previous.slice(-79), line]);
  }, []);

  const bridgeRef = useRef<BridgeClient | null>(null);
  if (!bridgeRef.current) {
    bridgeRef.current = new BridgeClient({
      onStatus: (status, detail) => {
        setBridgeStatus(status);
        setBridgeDetail(detail);
      },
      onTerminals: setBridgeTerminals,
      onOpenTerminal: setBridgeOpen,
      onGrid: (cols, rows) => setBridgeGrid([cols, rows]),
      onOutput: (bytes) => bridgeTermRef.current?.writeBytes(bytes, false),
      onLog: addLog,
    });
  }

  useEffect(() => {
    localRef.current?.writeBytes(utf8Encode('Local echo. Type keys to see them and their bytes.\r\n'));
    return () => bridgeRef.current?.close();
  }, []);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (event) => {
      setKeyboardHeight(event.endCoordinates.height);
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const resizedBy = Math.max(0, screenHeight - rootHeight);
  const bottomPad =
    keyboardHeight > 0
      ? Math.max(insets.bottom, keyboardHeight + insets.bottom - resizedBy)
      : insets.bottom;

  const handleLocalInput = (data: string) => {
    setActiveTarget('local');
    const bytes = utf8Encode(data);
    addLog(`local in  ${formatBytes(bytes)}`);
    localRef.current?.writeBytes(localEcho(bytes));
  };

  const handleBridgeInput = (data: string) => {
    setActiveTarget('bridge');
    const bytes = utf8Encode(data);
    const sent = bridgeRef.current?.sendInput(data) ?? false;
    addLog(`bridge in ${formatBytes(bytes)}${sent ? '' : ' (not sent)'}`);
  };

  const connectBridge = () => {
    bridgeTermRef.current?.writeBytes(new Uint8Array(0), true);
    setBridgeGrid([]);
    bridgeRef.current?.connect(bridgeUrl, bridgeToken);
  };

  const pressKey = (item: KeyBarItem) => {
    const bytes = utf8Encode(item.data);
    addLog(`key ${item.label} ${formatBytes(bytes)}`);
    if (activeTarget === 'bridge') {
      if (!bridgeRef.current?.sendInput(item.data)) addLog('bridge not sent: no terminal open');
    } else {
      localRef.current?.writeBytes(localEcho(bytes));
    }
  };

  const sendMessage = () => {
    addLog(`msg send ${JSON.stringify(message)}`);
    setMessage('');
  };

  return (
    <View
      style={styles.root}
      onLayout={(event) => setRootHeight(event.nativeEvent.layout.height)}
    >
      <StatusBar style="light" />
      <View
        style={[
          styles.content,
          {
            paddingTop: insets.top + 4,
            paddingLeft: insets.left + 8,
            paddingRight: insets.right + 8,
            paddingBottom: bottomPad + 4,
          },
        ]}
      >
        <View style={styles.headerRow}>
          <Text style={styles.title}>Mission Control · test screen</Text>
          <View style={styles.headerRight}>
            <Text style={styles.status}>{bridgeStatus}</Text>
            <Pressable style={styles.smallButton} onPress={onBack} focusable={false}>
              <Text style={styles.buttonText}>Back</Text>
            </Pressable>
            <Pressable style={styles.smallButton} onPress={onOpenGallery} focusable={false}>
              <Text style={styles.buttonText}>UI Gallery</Text>
            </Pressable>
          </View>
        </View>

        <Text style={styles.label}>1 Terminal · local echo</Text>
        <TerminalSurface
          ref={localRef}
          terminalKey="local"
          onInput={handleLocalInput}
          onResize={() => {}}
          onTouch={() => setActiveTarget('local')}
        />

        <Text style={styles.label}>2 Terminal · bridge</Text>
        <View style={styles.row}>
          <TextInput
            style={[styles.input, styles.flex]}
            value={bridgeUrl}
            onChangeText={setBridgeUrl}
            placeholder="Bridge URL (https://host or ws://host/ws)"
            placeholderTextColor="#6e7681"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Pressable style={styles.button} onPress={connectBridge} focusable={false}>
            <Text style={styles.buttonText}>Connect</Text>
          </Pressable>
        </View>
        <View style={styles.row}>
          <TextInput
            style={[styles.input, styles.flex]}
            value={bridgeToken}
            onChangeText={setBridgeToken}
            placeholder="Token"
            placeholderTextColor="#6e7681"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Text style={styles.bridgeInfo} numberOfLines={1}>
            {bridgeDetail}
          </Text>
        </View>
        {(bridgeTerminals.length > 0 || bridgeStatus === 'online') && (
          <View style={[styles.terminalList, { maxHeight: compact ? 54 : 92 }]}>
            <Text style={styles.listLabel}>
              {bridgeTerminals.length === 0
                ? 'No terminals on this bridge'
                : 'Terminals · tap one to open (control)'}
            </Text>
            <ScrollView nestedScrollEnabled>
              {bridgeTerminals.map((terminal) => {
                const opened = terminal.address === bridgeOpen;
                const name = terminal.name || terminal.title || terminal.address;
                const program = terminal.program || terminal.template || '?';
                const cwd = terminal.cwd || '';
                return (
                  <Pressable
                    key={terminal.address}
                    style={[styles.terminalRow, opened && styles.terminalRowOpen]}
                    focusable={false}
                    onPress={() => bridgeRef.current?.openTerminal(terminal.address)}
                  >
                    <Text style={styles.terminalName} numberOfLines={1}>
                      {name}
                      {opened ? ' · open' : ''}
                    </Text>
                    <Text style={styles.terminalMeta} numberOfLines={1}>
                      {program} · {cwd}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}
        <TerminalSurface
          ref={bridgeTermRef}
          terminalKey="bridge"
          sharedGrid={bridgeGrid}
          onInput={handleBridgeInput}
          onResize={(cols, rows) => bridgeRef.current?.setSize(cols, rows)}
          onTouch={() => setActiveTarget('bridge')}
        />

        <View style={styles.headerRow}>
          <Text style={styles.label}>3 Message box</Text>
          <Pressable style={styles.smallButton} onPress={sendMessage} focusable={false}>
            <Text style={styles.buttonText}>Send</Text>
          </Pressable>
        </View>
        <MessageBox
          value={message}
          onChangeText={setMessage}
          onSubmit={sendMessage}
          onLog={addLog}
        />

        <View style={[styles.logBox, { height: compact ? 46 : 78 }]}>
          <ScrollView
            ref={logRef}
            onContentSizeChange={() => logRef.current?.scrollToEnd({ animated: false })}
          >
            {logs.map((line, index) => (
              <Text key={index} style={styles.logText} selectable>
                {line}
              </Text>
            ))}
          </ScrollView>
        </View>

        {keyboardHeight > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="always"
            style={styles.keyBar}
            contentContainerStyle={styles.keyBarContent}
          >
            <Pressable
              style={[styles.key, styles.keyTarget]}
              focusable={false}
              onPress={() => setActiveTarget(activeTarget === 'local' ? 'bridge' : 'local')}
            >
              <Text style={styles.keyText}>keys→{activeTarget === 'local' ? 'Local' : 'Bridge'}</Text>
            </Pressable>
            {KEY_BAR.map((item) => (
              <Pressable
                key={item.label}
                style={styles.key}
                focusable={false}
                onPress={() => pressKey(item)}
              >
                <Text style={styles.keyText}>{item.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    backgroundColor: colors.background,
  },
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flex: 1,
    gap: 4,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    color: '#e6e6e6',
    fontSize: 13,
    fontWeight: '600',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  status: {
    color: '#8a8f98',
    fontSize: 11,
  },
  label: {
    color: '#a8b0bb',
    fontSize: 11,
    marginTop: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  flex: {
    flex: 1,
  },
  input: {
    color: '#e6e6e6',
    backgroundColor: '#171a20',
    borderWidth: 1,
    borderColor: '#2a2d34',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 4,
    fontSize: 12,
  },
  button: {
    backgroundColor: '#2b3a55',
    borderRadius: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  smallButton: {
    backgroundColor: '#2b3a55',
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  buttonText: {
    color: '#e6e6e6',
    fontSize: 12,
  },
  bridgeInfo: {
    flex: 1,
    color: '#8a8f98',
    fontSize: 11,
  },
  terminalList: {
    backgroundColor: '#171a20',
    borderWidth: 1,
    borderColor: '#2a2d34',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  listLabel: {
    color: '#8a8f98',
    fontSize: 10,
    paddingVertical: 2,
  },
  terminalRow: {
    paddingVertical: 2,
    borderTopWidth: 1,
    borderTopColor: '#2a2d34',
  },
  terminalRowOpen: {
    backgroundColor: '#2b3a55',
  },
  terminalName: {
    color: '#e6e6e6',
    fontSize: 11,
    fontWeight: '600',
  },
  terminalMeta: {
    color: '#8a8f98',
    fontSize: 10,
  },
  logBox: {
    backgroundColor: '#171a20',
    borderWidth: 1,
    borderColor: '#2a2d34',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  logText: {
    color: '#c9d1d9',
    fontSize: 10,
    lineHeight: 13,
  },
  keyBar: {
    flexGrow: 0,
    marginHorizontal: -8,
  },
  keyBarContent: {
    paddingHorizontal: 4,
    gap: 4,
    alignItems: 'center',
  },
  key: {
    backgroundColor: '#232833',
    borderWidth: 1,
    borderColor: '#343b48',
    borderRadius: 4,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  keyTarget: {
    backgroundColor: '#2b3a55',
  },
  keyText: {
    color: '#e6e6e6',
    fontSize: 12,
  },
});
