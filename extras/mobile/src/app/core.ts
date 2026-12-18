import * as SecureStore from 'expo-secure-store';
import Storage from 'expo-sqlite/kv-store';
import { AppState } from 'react-native';

import {
  createCore,
  type Core,
  type FetchLike,
  type SocketFactory,
  type SocketLike,
  type Storage as CoreStorage,
} from '../core/index.ts';
import { connectBackgroundStorage } from './background-store.ts';

const storage: CoreStorage = {
  getItem: (key) => Storage.getItemSync(key),
  setItem: (key, value) => {
    Storage.setItemSync(key, value);
  },
  removeItem: (key) => {
    Storage.removeItemSync(key);
  },
};

const secrets: CoreStorage = {
  getItem: (key) => SecureStore.getItem(key),
  setItem: (key, value) => {
    SecureStore.setItem(key, value);
  },
  removeItem: (key) => {
    void SecureStore.deleteItemAsync(key).catch(() => {});
  },
};

type HeaderSocket = new (
  url: string,
  protocols: string | string[] | null,
  options: { headers: Record<string, string> },
) => WebSocket;

const socketFactory: SocketFactory = (url, headers) => {
  const Socket = WebSocket as unknown as HeaderSocket;
  const socket = new Socket(url, null, { headers });
  socket.binaryType = 'arraybuffer';
  return socket as unknown as SocketLike;
};

const fetchLike: FetchLike = (url, init) => fetch(url, init);

export const core: Core = createCore({
  storage,
  secrets,
  socketFactory,
  fetch: fetchLike,
});

connectBackgroundStorage(storage);

AppState.addEventListener('change', (state) => {
  if (state === 'active') core.resume();
});
