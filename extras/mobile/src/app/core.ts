import { AppState } from 'react-native';

import {
  createCore,
  type Core,
  type FetchLike,
  type SocketFactory,
  type SocketLike,
} from '../core/index.ts';
import { connectBackgroundStorage } from './background-store.ts';
import { connectMachineStorage } from './machine-store.ts';
import { secrets, storage } from './storage.ts';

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
connectMachineStorage(storage);

AppState.addEventListener('change', (state) => {
  if (state === 'active') core.resume();
});
