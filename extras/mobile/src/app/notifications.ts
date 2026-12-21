import * as Notifications from 'expo-notifications';
import { AppState, Linking } from 'react-native';
import { useCallback, useEffect, useState } from 'react';

import { createAlertsLedger, type PostAction } from '../core/alerts.ts';
import type { Core } from '../core/core.ts';
import { createEnvironments } from '../core/environments.ts';
import { NEEDS_YOU_CHANNEL, UPDATES_CHANNEL, alertContent } from './alert-links.ts';
import { createAlertSync, type AlertSync } from './alert-sync.ts';
import { secrets, storage } from './storage.ts';

/** The feature a bridge lists in hello when it has GET /alerts, and when it can send pushes. */
export const ALERTS_FEATURE = 'alerts';
export const PUSH_FEATURE = 'push';

// The agent open on screen. Set by the agent screen while it is focused.
let openAgent: { environment: string; terminal: string } | null = null;

let channelsReady: Promise<void> | null = null;

// Told when the user allows notifications, so the open app gives its token straight away.
const grantListeners = new Set<() => void>();

/** Two channels: one that makes a sound, one that doesn't. Both keep names off the lock screen. */
function ensureChannels(): Promise<void> {
  channelsReady ??= Promise.all([
    Notifications.setNotificationChannelAsync(NEEDS_YOU_CHANNEL, {
      name: 'Needs you',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
      enableVibrate: true,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
      showBadge: true,
    }),
    Notifications.setNotificationChannelAsync(UPDATES_CHANNEL, {
      name: 'Updates',
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: null,
      enableVibrate: false,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
      showBadge: true,
    }),
  ]).then(
    () => {},
    () => {
      channelsReady = null;
    },
  );
  return channelsReady;
}

// Notifications posted while the app is open show as they do when it is closed.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const notifier = {
  async post(action: PostAction): Promise<void> {
    await ensureChannels();
    const content = alertContent(action);
    // The tag is the identifier, so posting the same alert again replaces it.
    await Notifications.scheduleNotificationAsync({
      identifier: action.tag,
      content: {
        title: content.title,
        body: content.body,
        data: content.data,
        sound: action.sound ? 'default' : false,
      },
      trigger: { channelId: content.channel },
    });
  },
  async clear(tag: string): Promise<void> {
    await Notifications.dismissNotificationAsync(tag);
  },
};

let sync: AlertSync | null = null;

/** One ledger and one queue per JavaScript context, shared by the task and the open app. */
function alertSync(): AlertSync {
  if (sync) return sync;
  sync = createAlertSync({
    ledger: createAlertsLedger(storage),
    fetch: (url, init) => fetch(url, init),
    notifier,
    machine(id) {
      // Read fresh each time: the task may run long after the app last saved a machine.
      const environments = createEnvironments({ storage, secrets });
      const record = environments.get(id);
      return record ? { url: record.url, token: environments.token(id) } : null;
    },
    openAgent: () => (AppState.currentState === 'active' ? openAgent : null),
  });
  return sync;
}

/** Checks one machine. The background task runs this for each push. */
export function checkAlerts(machineId: string): Promise<unknown> {
  return alertSync().check(machineId);
}

/** Checks every paired machine, as when the app opens. */
export function checkAllAlerts(): Promise<unknown> {
  const ids = createEnvironments({ storage, secrets }).list().map((record) => record.id);
  return Promise.all(ids.map((id) => alertSync().check(id)));
}

/** The machine a data-only push names, or null. */
export function pushEnvironment(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const data = (payload as { data?: unknown }).data;
  if (!data || typeof data !== 'object') return null;
  const fields = data as Record<string, unknown>;
  if (typeof fields.environment === 'string' && fields.environment) return fields.environment;
  if (typeof fields.dataString === 'string') {
    try {
      const parsed = JSON.parse(fields.dataString) as Record<string, unknown>;
      if (typeof parsed.environment === 'string' && parsed.environment) return parsed.environment;
    } catch {
      return null;
    }
  }
  return null;
}

/** Called while an agent is open on screen. */
export function setOpenAgent(environment: string, terminal: string): void {
  openAgent = { environment, terminal };
}

/** Called when that agent leaves the screen. Another agent opened since is left alone. */
export function closeOpenAgent(environment: string, terminal: string): void {
  if (openAgent?.environment === environment && openAgent.terminal === terminal) openAgent = null;
}

/** Removes this agent's notifications from the phone. The ledger keeps the ids, so they stay gone. */
export async function clearAgentNotifications(environment: string, terminal: string): Promise<void> {
  try {
    const presented = await Notifications.getPresentedNotificationsAsync();
    for (const notification of presented) {
      const data = notification.request.content.data as Record<string, unknown> | undefined;
      if (data?.environment === environment && data?.terminal === terminal) {
        await Notifications.dismissNotificationAsync(notification.request.identifier);
      }
    }
  } catch {
    // Nothing to clear when notifications are unavailable.
  }
}

function linkOf(response: Notifications.NotificationResponse | null | undefined): string | null {
  const data = response?.notification.request.content.data as Record<string, unknown> | undefined;
  return typeof data?.link === 'string' ? data.link : null;
}

/** Calls back with the link of each tapped notification, including the one that opened the app. */
export function subscribeNotificationLinks(onLink: (link: string) => void): () => void {
  let active = true;
  const last = Notifications.getLastNotificationResponse();
  const lastLink = linkOf(last);
  if (lastLink) {
    Notifications.clearLastNotificationResponse();
    onLink(lastLink);
  }
  const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
    if (!active) return;
    const link = linkOf(response);
    if (link) {
      Notifications.clearLastNotificationResponse();
      onLink(link);
    }
  });
  return () => {
    active = false;
    subscription.remove();
  };
}

// Set once the app has asked for the notification permission on its first launch.
const ASKED_KEY = 'mc.notifications.asked';

/** Asks for the permission once, on the first launch. Later the Machines row asks. */
async function askOnce(): Promise<void> {
  if (storage.getItem(ASKED_KEY)) return;
  storage.setItem(ASKED_KEY, '1');
  try {
    // Android 13 and later show the prompt only once a channel exists.
    await ensureChannels();
    const current = await Notifications.getPermissionsAsync();
    if (current.granted || !current.canAskAgain) return;
    const result = await Notifications.requestPermissionsAsync();
    if (result.granted) for (const listener of [...grantListeners]) listener();
  } catch {
    // The Machines row can still ask.
  }
}

async function permissionGranted(): Promise<boolean> {
  try {
    return (await Notifications.getPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

async function devicePushToken(): Promise<string | null> {
  try {
    // The raw FCM token. The bridge sends through FCM itself, never through Expo's service.
    const token = await Notifications.getDevicePushTokenAsync();
    return typeof token.data === 'string' && token.data ? token.data : null;
  } catch {
    // A build without google-services.json has no Firebase, so no token.
    return null;
  }
}

/**
 * Runs while the app is open: gives each machine that can send pushes this phone's token,
 * checks every machine when the app opens or comes back, and clears a removed machine's
 * notifications.
 */
export function startNotifications(core: Core): () => void {
  let token: string | null = null;
  let disposed = false;
  // The connection epoch and token each machine was last given, so a reconnect gives it again.
  const registered = new Map<string, string>();
  const unsubscribers = new Map<string, () => void>();
  let known = new Set(core.environments.list().map((record) => record.id));

  async function register(id: string): Promise<void> {
    const connection = core.connection(id);
    if (!connection || !token) return;
    const snapshot = connection.getSnapshot();
    if (snapshot.status !== 'online' || !snapshot.features.includes(PUSH_FEATURE)) return;
    const key = `${snapshot.epoch}|${token}`;
    if (registered.get(id) === key) return;
    if (!(await permissionGranted())) return;
    registered.set(id, key);
    connection.request('push.register', { token }).catch(() => {
      if (registered.get(id) === key) registered.delete(id);
    });
  }

  function registerAll(): void {
    for (const record of core.environments.list()) void register(record.id);
  }

  function watchConnections(): void {
    for (const unsubscribe of unsubscribers.values()) unsubscribe();
    unsubscribers.clear();
    for (const record of core.environments.list()) {
      const connection = core.connection(record.id);
      if (!connection) continue;
      unsubscribers.set(record.id, connection.subscribe(() => void register(record.id)));
    }
  }

  const unsubscribeEnvironments = core.environments.subscribe(() => {
    const ids = new Set(core.environments.list().map((record) => record.id));
    for (const id of known) {
      if (!ids.has(id)) {
        registered.delete(id);
        void alertSync().forget(id);
      }
    }
    // A newly paired machine records what is already open without a sound.
    for (const id of ids) {
      if (!known.has(id)) void alertSync().check(id);
    }
    known = ids;
    // The core may replace a connection after a change of address, so watch the new one.
    watchConnections();
    registerAll();
  });

  watchConnections();

  void ensureChannels().then(askOnce);
  void devicePushToken().then((value) => {
    if (disposed) return;
    token = value;
    registerAll();
  });

  const tokenSubscription = Notifications.addPushTokenListener((next) => {
    if (typeof next.data !== 'string' || !next.data) return;
    token = next.data;
    registered.clear();
    registerAll();
  });

  const onGrant = () => {
    registered.clear();
    registerAll();
  };
  grantListeners.add(onGrant);

  void checkAllAlerts();
  const appState = AppState.addEventListener('change', (state) => {
    if (state !== 'active') return;
    void checkAllAlerts();
    // Permission may have been turned on in Android settings while the app was away.
    registered.clear();
    registerAll();
  });

  return () => {
    disposed = true;
    unsubscribeEnvironments();
    for (const unsubscribe of unsubscribers.values()) unsubscribe();
    unsubscribers.clear();
    tokenSubscription.remove();
    appState.remove();
    grantListeners.delete(onGrant);
  };
}

export type NotificationPermission = 'granted' | 'ask' | 'settings' | 'unknown';

/** The phone's notification permission, and how to ask for it. */
export function useNotificationPermission(): {
  permission: NotificationPermission;
  request(): void;
} {
  const [permission, setPermission] = useState<NotificationPermission>('unknown');

  const read = useCallback(async () => {
    try {
      const result = await Notifications.getPermissionsAsync();
      if (result.granted) setPermission('granted');
      else setPermission(result.canAskAgain ? 'ask' : 'settings');
    } catch {
      setPermission('unknown');
    }
  }, []);

  useEffect(() => {
    void read();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void read();
    });
    return () => subscription.remove();
  }, [read]);

  const request = useCallback(() => {
    if (permission === 'settings') {
      void Linking.openSettings();
      return;
    }
    void (async () => {
      try {
        const result = await Notifications.requestPermissionsAsync();
        if (result.granted) {
          setPermission('granted');
          void ensureChannels();
          for (const listener of [...grantListeners]) listener();
        } else {
          setPermission(result.canAskAgain ? 'ask' : 'settings');
        }
      } catch {
        void Linking.openSettings();
      }
    })();
  }, [permission]);

  return { permission, request };
}
