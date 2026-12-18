import { Platform } from 'react-native';

/** What the desktop lists this phone as, for example "samsung SM-S926U". */
export function deviceName(): string {
  if (Platform.OS !== 'android') return 'Phone';
  const { Brand, Model } = Platform.constants;
  return [Brand, Model].filter(Boolean).join(' ').slice(0, 80) || 'Android phone';
}
