import * as SecureStore from 'expo-secure-store';
import Storage from 'expo-sqlite/kv-store';

import type { Storage as CoreStorage } from '../core/storage.ts';

/** The app's saved data. The background task reads the same store without starting the core. */
export const storage: CoreStorage = {
  getItem: (key) => Storage.getItemSync(key),
  setItem: (key, value) => {
    Storage.setItemSync(key, value);
  },
  removeItem: (key) => {
    Storage.removeItemSync(key);
  },
};

/** Machine tokens, in Android's secure storage. */
export const secrets: CoreStorage = {
  getItem: (key) => SecureStore.getItem(key),
  setItem: (key, value) => {
    SecureStore.setItem(key, value);
  },
  removeItem: (key) => {
    void SecureStore.deleteItemAsync(key).catch(() => {});
  },
};
