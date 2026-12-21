import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState, Dimensions, Keyboard, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  KeyboardState,
  useAnimatedKeyboard,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  useChat,
  useConnection,
  useCore,
  useOutbox,
} from "../../app/hooks";
import type { AgentParams } from "../../app/routes";
import { useNav } from "../../app/routes";
import type { ChatItem, Terminal } from "../../core/index.ts";
import { terminalKey } from "../../core/index.ts";
import {
  PromptKeys,
  TerminalStrip,
  type TailInfo,
} from "../../terminal";
import {
  Confirm,
  Empty,
  Screen,
  Skeleton,
  rd,
  spacing,
} from "../../ui";
import { AgentMenu } from "./AgentMenu";
import { ChatGlow } from "./ChatGlow";
import { ChatHeader } from "./ChatHeader";
import { ChatList } from "./ChatList";
import { Composer } from "./Composer";
import { ConnectionBanner } from "./ConnectionBanner";
import {
  clearAgentDraft,
  getAgentDraft,
  setAgentDraft,
} from "./drafts";
import { buildEntries, countHelpers, openQuestions } from "./entries";
import { MenuPanel } from "./MenuPanel";
import { OpenQuestion } from "./OpenQuestion";
import { useAgentMenu } from "./useAgentMenu";
import { FullTerminal } from "./FullTerminal";
import { TerminalOnly } from "./TerminalOnly";
import {
  agentName,
  closeConfirmMessage,
  closeConfirmTitle,
  errorMessage,
  formatLastSeen,
  type StopResult,
} from "./text";

export { getAgentDraft, setAgentDraft } from "./drafts";

const EMPTY_TERMINALS: Terminal[] = [];
const EMPTY_CHAT_ITEMS: ChatItem[] = [];

function LoadingBody() {
  return (
    <View style={styles.loadingBody}>
      <Skeleton width={210} height={42} style={styles.skeletonRight} />
      <Skeleton width="85%" height={62} />
      <Skeleton width="70%" height={62} />
      <Skeleton width="92%" height={42} />
    </View>
  );
}

export function AgentScreen({ environment, terminal: terminalAddress }: AgentParams) {
  const core = useCore();
  const nav = useNav();
  const connection = useConnection(environment);
  const key = terminalKey(environment, terminalAddress);
  const chat = useChat(key);
  const outbox = useOutbox();
  const insets = useSafeAreaInsets();
  const screenHeight = Dimensions.get("screen").height;

  const [rootHeight, setRootHeight] = useState(0);
  // The keyboard's height, frame by frame on the UI thread, so the message box rises with it.
  const keyboard = useAnimatedKeyboard();
  // Reanimated's Android keyboard height can remain at the last open height when the keyboard
  // hides without an animation (a previous screen, a sheet, or coming back from background).
  // Its height counts only while the keyboard animates or after React Native saw it shown.
  const keyboardShown = useSharedValue(Keyboard.isVisible() ? 1 : 0);
  const headerHidden = useSharedValue(0);
  const [headerHeight, setHeaderHeight] = useState(insets.top + 56);
  const [fullTerminal, setFullTerminal] = useState(false);
  const [chatAttempt, setChatAttempt] = useState(0);
  const [olderBusy, setOlderBusy] = useState(false);
  const [olderError, setOlderError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  const closeBusyRef = useRef(false);

  const [text, setText] = useState(() => getAgentDraft(environment, terminalAddress));
  const textRef = useRef(text);
  const [sendError, setSendError] = useState<string | null>(null);
  const [stopBusy, setStopBusy] = useState(false);
  const [stopError, setStopError] = useState<string | null>(null);
  const [stopNote, setStopNote] = useState<string | null>(null);
  const [keyError, setKeyError] = useState<string | null>(null);
  const keyChainRef = useRef<Promise<void>>(Promise.resolve());
  const [tailInfo, setTailInfo] = useState<TailInfo>({ options: 5 });

  const status = connection?.status ?? "offline";
  const isOnline = status === "online";
  const state = connection?.state ?? null;
  const terminals = state?.terminals ?? EMPTY_TERMINALS;
  const terminal = terminals.find((entry) => entry.address === terminalAddress) ?? null;
  const space =
    terminal?.space && state
      ? state.spaces.find((entry) => entry.id === terminal.space)
      : undefined;
  const tab = space?.tabs.find((entry) => entry.id === terminal?.tab);
  const tabId = terminal?.tab ?? null;
  const machineName = connection?.environment.name ?? environment;
  const title = agentName(terminal ?? undefined, tab?.name);
  const shouldOpenChat =
    !(terminal !== null && terminal.chat === null) &&
    !(state !== null && terminal === null);
  const terminalOnly = terminal !== null && terminal.chat === null;
  const blocked = terminal?.status === "blocked";
  const working = terminal?.status === "working";
  const canAct = isOnline && terminal !== null;
  const showFull = fullTerminal && terminal !== null && isOnline;
  const placeholderText =
    status === "unauthorised"
      ? "Needs pairing again"
      : status === "connecting"
        ? "Connecting…"
        : "Offline";
  const subtitle = showFull || terminalOnly
    ? `Terminal · ${machineName}`
    : space?.name
      ? `${space.name} · ${machineName}`
      : machineName;

  const chatItems = chat?.items ?? EMPTY_CHAT_ITEMS;
  const [hiddenQuestion, setHiddenQuestion] = useState<string | null>(null);
  const asking = useMemo(() => {
    const pending = outbox.some(
      (item) => item.environment === environment && item.terminal === terminalAddress,
    );
    return openQuestions(chatItems, pending);
  }, [chatItems, outbox, environment, terminalAddress]);
  const askingKey = asking.map((item) => item.id).join(" ");
  const showQuestion = asking.length > 0 && hiddenQuestion !== askingKey;
  // A question shown above the message box isn't repeated in the list.
  const entries = useMemo(() => {
    const shown = showQuestion ? chatItems.filter((item) => !asking.includes(item)) : chatItems;
    return buildEntries(shown, outbox, environment, terminalAddress);
  }, [chatItems, asking, showQuestion, outbox, environment, terminalAddress]);
  const helperCount = useMemo(
    () => countHelpers(terminals, terminalAddress),
    [terminals, terminalAddress],
  );


  useEffect(() => {
    const existing = getAgentDraft(environment, terminalAddress);
    textRef.current = existing;
    setText(existing);
    setSendError(null);
    setOlderBusy(false);
    setOlderError(null);
    setTailInfo({ options: 5 });
  }, [environment, terminalAddress]);

  useEffect(() => {
    if (!working) setStopNote(null);
  }, [working]);

  useEffect(() => {
    if (!shouldOpenChat) {
      void core.chats.close(key);
      return;
    }
    if (!isOnline) return;
    void core.chats.open(environment, terminalAddress).catch(() => {});
  }, [core, environment, terminalAddress, key, shouldOpenChat, isOnline, chatAttempt]);

  useEffect(
    () => () => {
      void core.chats.close(key);
    },
    [core, key],
  );

  useEffect(() => {
    if (!isOnline) setFullTerminal(false);
  }, [isOnline]);

  const openFull = useCallback(() => {
    setMenuOpen(false);
    setFullTerminal(true);
  }, []);

  const collapseFull = useCallback(() => {
    setFullTerminal(false);
  }, []);

  const retryOpen = useCallback(() => {
    setChatAttempt((value) => value + 1);
  }, []);

  const loadOlder = useCallback(() => {
    if (olderBusy || !isOnline || !chat?.more) return;
    setOlderBusy(true);
    setOlderError(null);
    core.chats
      .loadOlder(key)
      .catch((err: unknown) => setOlderError(errorMessage(err)))
      .finally(() => setOlderBusy(false));
  }, [core, key, chat?.more, olderBusy, isOnline]);

  const retryOutbox = useCallback(
    (clientId: string) => {
      try {
        core.outbox.retry(clientId);
      } catch (err) {
        setSendError(`Couldn't retry the message: ${errorMessage(err)}`);
      }
    },
    [core],
  );

  const removeOutbox = useCallback(
    (clientId: string) => {
      try {
        core.outbox.remove(clientId);
      } catch (err) {
        setSendError(`Couldn't remove the message: ${errorMessage(err)}`);
      }
    },
    [core],
  );

  const onChangeText = useCallback(
    (value: string) => {
      textRef.current = value;
      setText(value);
      setAgentDraft(environment, terminalAddress, value);
      if (sendError) setSendError(null);
    },
    [environment, terminalAddress, sendError],
  );

  const send = useCallback(() => {
    const value = textRef.current.trim();
    if (!value || !canAct) return;
    try {
      core.outbox.enqueue({ environment, terminal: terminalAddress, text: value });
      textRef.current = "";
      setText("");
      clearAgentDraft(environment, terminalAddress);
      setSendError(null);
    } catch (err) {
      setSendError(`Couldn't queue the message: ${errorMessage(err)}`);
    }
  }, [core, environment, terminalAddress, canAct]);

  const answerQuestion = useCallback(
    (answer: string) => {
      try {
        core.outbox.enqueue({ environment, terminal: terminalAddress, text: answer });
        setSendError(null);
      } catch (err) {
        setSendError(`Couldn't queue the answer: ${errorMessage(err)}`);
      }
    },
    [core, environment, terminalAddress],
  );

  const interrupt = useCallback(async (): Promise<StopResult> => {
    const handle = core.connection(environment);
    if (!handle) return { ok: false, error: "Not connected" };
    try {
      const result = await handle.request<{ outcome: string | null }>(
        "agent.interrupt",
        { terminal: terminalAddress },
      );
      return {
        ok: true,
        note:
          result?.outcome === "still_working" ? "The agent is still working." : null,
      };
    } catch (err) {
      return { ok: false, error: errorMessage(err) };
    }
  }, [core, environment, terminalAddress]);

  const stopFromComposer = useCallback(() => {
    if (stopBusy) return;
    setStopBusy(true);
    setStopError(null);
    setStopNote(null);
    void interrupt().then((result) => {
      setStopBusy(false);
      if (result.ok) setStopNote(result.note);
      else setStopError(`Couldn't stop: ${result.error}`);
    });
  }, [interrupt, stopBusy]);

  const stopFromMenu = useCallback(async (): Promise<StopResult> => {
    const result = await interrupt();
    if (result.ok) {
      setStopError(null);
      setStopNote(result.note);
    }
    return result;
  }, [interrupt]);

  const renameTab = useCallback(
    async (name: string): Promise<string | null> => {
      const handle = core.connection(environment);
      if (!handle) return "Not connected";
      if (!tabId) return "This terminal is not in a tab on this machine.";
      try {
        await handle.request("tab.rename", { id: tabId, name });
        return null;
      } catch (err) {
        return errorMessage(err);
      }
    },
    [core, environment, tabId],
  );

  const closeAgent = useCallback(async () => {
    if (closeBusyRef.current) return;
    closeBusyRef.current = true;
    setCloseError(null);
    const handle = core.connection(environment);
    if (!handle) {
      setCloseError("Not connected");
      closeBusyRef.current = false;
      return;
    }
    try {
      await handle.request("agent.close", { terminal: terminalAddress });
      setConfirmClose(false);
      nav.back();
    } catch (err) {
      setCloseError(errorMessage(err));
    } finally {
      closeBusyRef.current = false;
    }
  }, [core, environment, terminalAddress, nav]);

  const sendKey = useCallback(
    (keyName: string) => {
      if (!canAct) return;
      setKeyError(null);
      const handle = core.connection(environment);
      if (!handle) {
        setKeyError("Not connected");
        return;
      }
      keyChainRef.current = keyChainRef.current.then(async () => {
        try {
          await handle.request("agent.keys", {
            terminal: terminalAddress,
            keys: [keyName],
          });
        } catch (err) {
          setKeyError(`Couldn't send ${keyName}: ${errorMessage(err)}`);
        }
      });
    },
    [core, environment, terminalAddress, canAct],
  );

  const waiting = useAgentMenu(core, environment, terminalAddress, blocked && isOnline && !showFull);
  const [hiddenMenu, setHiddenMenu] = useState<string | null>(null);
  const menu = waiting.menu && waiting.menu.id !== hiddenMenu ? waiting.menu : null;
  const menuPanel = menu ? (
    <MenuPanel
      key={menu.id}
      menu={menu}
      busy={waiting.busy}
      canAct={canAct}
      error={waiting.error}
      onChoose={waiting.choose}
      onHide={() => setHiddenMenu(menu.id)}
    />
  ) : null;

  const onTail = useCallback((info: TailInfo) => {
    setTailInfo((previous) =>
      previous.options === info.options
        ? previous
        : info,
    );
  }, []);

  // When the window itself shrinks for the keyboard, lift only by what it didn't cover.
  const resizedBy = Math.max(0, screenHeight - rootHeight);
  const resized = useSharedValue(0);
  useEffect(() => {
    resized.value = resizedBy;
  }, [resized, resizedBy]);
  useEffect(() => {
    keyboardShown.value = Keyboard.isVisible() ? 1 : 0;
    const show = Keyboard.addListener("keyboardDidShow", () => {
      keyboardShown.value = 1;
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => {
      keyboardShown.value = 0;
    });
    const appState = AppState.addEventListener("change", (next) => {
      if (next !== "active") keyboardShown.value = 0;
    });
    return () => {
      show.remove();
      hide.remove();
      appState.remove();
    };
  }, [keyboardShown]);
  const insetBottom = insets.bottom;
  const dockStyle = useAnimatedStyle(() => {
    const moving =
      keyboard.state.value === KeyboardState.OPENING ||
      keyboard.state.value === KeyboardState.CLOSING;
    const height = keyboardShown.value || moving ? keyboard.height.value : 0;
    return {
      paddingBottom: Math.max(insetBottom, height + insetBottom - resized.value),
    };
  });
  const fullStyle = useAnimatedStyle(
    () => {
      const moving =
        keyboard.state.value === KeyboardState.OPENING ||
        keyboard.state.value === KeyboardState.CLOSING;
      const height = keyboardShown.value || moving ? keyboard.height.value : 0;
      return {
        paddingBottom: showFull
          ? Math.max(insetBottom, height + insetBottom - resized.value)
          : 0,
      };
    },
    [showFull],
  );

  const composer = (
    <Composer
      value={text}
      onChangeText={onChangeText}
      onSend={send}
      onStop={stopFromComposer}
      canAct={canAct}
      working={working}
      stopPending={stopBusy}
      error={sendError ?? stopError}
      note={stopNote}
      placeholder="Message"
    />
  );

  const pairState = (
    <View style={styles.stateBody}>
      <Empty
        title="Needs pairing again"
        message="Pair this machine again to see its agents."
        actionLabel="Pair again"
        onAction={() => nav.pair()}
      />
    </View>
  );

  const offlineState = (
    <View style={styles.stateBody}>
      <Empty
        title="This machine is offline"
        message={connection ? formatLastSeen(connection.seenAt, Date.now()) : "Offline"}
        actionLabel="Try again"
        onAction={() => core.connection(environment)?.resume()}
      />
    </View>
  );

  const chatShown = Boolean(
    connection && state && terminal && !terminalOnly && !(shouldOpenChat && !chat && !isOnline),
  );
  useEffect(() => {
    if (!chatShown || showFull) headerHidden.value = 0;
  }, [chatShown, headerHidden, showFull]);
  const hiddenHeaderY = insets.top - headerHeight;
  const headerStyle = useAnimatedStyle(
    () => ({
      transform: [
        {
          translateY: withTiming(headerHidden.value ? hiddenHeaderY : 0, {
            duration: 180,
            easing: Easing.out(Easing.cubic),
          }),
        },
      ],
    }),
    [hiddenHeaderY],
  );

  let main: ReactNode = null;
  let bottom: ReactNode = null;

  if (!connection) {
    main = (
      <View style={styles.stateBody}>
        <Empty
          title="Machine not found"
          message="This machine is no longer paired with the phone."
          actionLabel="Back"
          onAction={nav.back}
        />
      </View>
    );
  } else if (state === null) {
    if (status === "unauthorised") main = pairState;
    else if (status === "offline") main = offlineState;
    else main = <LoadingBody />;
  } else if (!terminal) {
    if (status === "unauthorised") main = pairState;
    else if (!isOnline) main = offlineState;
    else {
      main = (
        <View style={styles.stateBody}>
          <Empty
            title="This agent has ended"
            message="It is no longer open on this machine."
            actionLabel="Back"
            onAction={nav.back}
          />
        </View>
      );
    }
  } else if (shouldOpenChat && !chat && !isOnline) {
    if (status === "unauthorised") main = pairState;
    else if (status === "offline") main = offlineState;
    else main = <LoadingBody />;
    bottom = <View>{composer}</View>;
  } else if (terminalOnly) {
    main = (
      <TerminalOnly
        environment={environment}
        terminal={terminalAddress}
        online={isOnline}
        placeholderText={placeholderText}
        initialCols={terminal.cols}
        initialRows={terminal.rows}
        trackPrompt={blocked && isOnline}
        onTail={onTail}
        onExpand={openFull}
      />
    );
    bottom = (
      <View>
        {menuPanel ?? (blocked && isOnline ? (
          <PromptKeys
            optionCount={tailInfo.options}
            disabled={!canAct}
            error={keyError}
            onKey={sendKey}
          />
        ) : null)}
        {composer}
      </View>
    );
  } else {
    const chatLoading = !chat || chat.status === "loading";
    const chatError =
      chat?.status === "error" ? chat.error ?? "The chat could not be opened." : null;
    main = (
      <View style={styles.chatPanel}>
        <ChatList
          topSpace={headerHeight}
          headerHidden={headerHidden}
          entries={entries}
          chatKey={key}
          program={terminal?.program ?? chat?.source?.program ?? ""}
          title={title}
          online={isOnline}
          loading={chatLoading}
          waiting={chat?.status === "waiting"}
          error={chatError}
          onOpenTerminal={openFull}
          canRetryOpen={isOnline}
          onRetryOpen={retryOpen}
          canPage={Boolean(chat?.more) && isOnline}
          olderBusy={olderBusy}
          olderError={olderError}
          onLoadOlder={loadOlder}
          onRetryOlder={loadOlder}
          onRetryOutbox={retryOutbox}
          onRemoveOutbox={removeOutbox}
        />
      </View>
    );
    bottom = (
      <View>
        {menuPanel ? (
          <>
            {menuPanel}
            {composer}
          </>
        ) : blocked ? (
          <>
            <TerminalStrip
              environment={environment}
              terminal={terminalAddress}
              online={isOnline}
              placeholderText={placeholderText}
              blocked
              initialCols={terminal.cols}
              initialRows={terminal.rows}
              trackPrompt
              onTail={onTail}
              onExpand={openFull}
            />
            <PromptKeys
              optionCount={tailInfo.options}
              disabled={!canAct}
              error={keyError}
              onKey={sendKey}
            />
          </>
        ) : (
          <>
            {showQuestion ? (
              <OpenQuestion
                key={askingKey}
                items={asking}
                canAct={canAct}
                onAnswer={answerQuestion}
                onHide={() => setHiddenQuestion(askingKey)}
              />
            ) : (
              <TerminalStrip
                environment={environment}
                terminal={terminalAddress}
                online={isOnline}
                placeholderText={placeholderText}
                blocked={false}
                initialCols={terminal.cols}
                initialRows={terminal.rows}
                onExpand={openFull}
              />
            )}
            {composer}
          </>
        )}
      </View>
    );
  }

  const normalView = (
    <View style={styles.flex}>
      <ChatGlow />
      <View style={[styles.flex, chatShown ? null : { paddingTop: headerHeight }]}>{main}</View>
      {bottom ? (
        <Animated.View style={[styles.dock, dockStyle]}>{bottom}</Animated.View>
      ) : null}
      <Animated.View
        style={[styles.header, { paddingTop: insets.top }, headerStyle]}
        onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.height)}
      >
        <ChatHeader
          title={title}
          subtitle={subtitle}
          terminal={terminal}
          onBack={nav.back}
          onMore={() => {
            setCloseError(null);
            setMenuOpen(true);
          }}
        />
        {connection ? (
          <ConnectionBanner
            status={status}
            seenAt={connection.seenAt}
            onPair={() => nav.pair()}
          />
        ) : null}
      </Animated.View>
      <View style={[styles.statusCover, { height: insets.top }]} />
    </View>
  );

  return (
    <Screen scrim={false}>
      <View
        style={styles.root}
        onLayout={(event) => setRootHeight(event.nativeEvent.layout.height)}
      >
        <Animated.View
          style={[styles.content, { paddingTop: showFull ? insets.top : 0 }, fullStyle]}
        >
          {showFull && terminal ? (
            <FullTerminal
              environment={environment}
              terminal={terminalAddress}
              online={isOnline}
              placeholderText={placeholderText}
              title={title}
              machineName={machineName}
              initialCols={terminal.cols}
              initialRows={terminal.rows}
              onBack={nav.back}
              onCollapse={collapseFull}
            />
          ) : (
            normalView
          )}
        </Animated.View>

        {menuOpen && !showFull && terminal ? (
          <AgentMenu
            name={title}
            tabName={tab?.name ?? ""}
            canRename={canAct && tabId !== null}
            canStop={canAct && (working || blocked)}
            canClose={canAct}
            onClose={() => setMenuOpen(false)}
            onRename={renameTab}
            onStop={stopFromMenu}
            onCloseAgent={() => {
              setMenuOpen(false);
              setCloseError(null);
              setConfirmClose(true);
            }}
          />
        ) : null}

        <Confirm
          visible={confirmClose}
          title={closeConfirmTitle(title)}
          message={
            closeError
              ? `${closeConfirmMessage(helperCount)}\n\nCouldn't close: ${closeError}`
              : closeConfirmMessage(helperCount)
          }
          confirmLabel="Close"
          onConfirm={() => {
            void closeAgent();
          }}
          onCancel={() => {
            setConfirmClose(false);
            setCloseError(null);
          }}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    flex: 1,
    backgroundColor: rd.phone,
  },
  flex: {
    flex: 1,
    minHeight: 0,
  },
  stateBody: {
    flex: 1,
    justifyContent: "center",
  },
  loadingBody: {
    flex: 1,
    paddingHorizontal: spacing.screenEdge,
    paddingVertical: spacing.x20,
    gap: spacing.x16,
  },
  skeletonRight: {
    alignSelf: "flex-end",
  },
  chatPanel: {
    flex: 1,
    minHeight: 0,
  },
  // The header floats over the list and slides away while you read back.
  header: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: "rgba(11,12,20,0.94)",
  },
  statusCover: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: "rgba(11,12,20,0.94)",
  },
  dock: {
    paddingTop: 4,
  },
});
