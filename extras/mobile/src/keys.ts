export type KeyBarItem = {
  label: string;
  data: string;
};

// Edit this list to change the key bar above the keyboard.
export const KEY_BAR: KeyBarItem[] = [
  { label: 'Esc', data: '\u001b' },
  { label: 'Tab', data: '\t' },
  { label: '⇧Tab', data: '\u001b[Z' },
  { label: '↑', data: '\u001b[A' },
  { label: '↓', data: '\u001b[B' },
  { label: '←', data: '\u001b[D' },
  { label: '→', data: '\u001b[C' },
  { label: 'Ctrl+C', data: '\u0003' },
  { label: 'Ctrl+D', data: '\u0004' },
  { label: 'Del', data: '\u007f' },
  { label: 'Enter', data: '\r' },
  { label: '~', data: '~' },
  { label: '|', data: '|' },
  { label: '/', data: '/' },
  { label: '-', data: '-' },
];
