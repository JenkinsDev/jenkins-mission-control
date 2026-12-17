import type { TextStyle } from 'react-native';

export const colors = {
  text: '#e4e4fb',
  muted: '#b7b7d8',
  dim: '#9797bf',
  accent: '#a78bfa',
  // Filled buttons. The lighter accent is for text, icons and lines.
  accentFill: '#3f4488',
  accentLine: '#8f95e8',
  onAccent: '#f4f4ff',
  background: '#0b0f21',
  screen: '#171728',
  canvas: '#141424',
  surface: '#1e1e33',
  raised: '#262640',
  line: 'rgba(255,255,255,0.05)',
  panel: 'rgba(18,21,42,0.9)',
  panelBorder: 'rgba(255,255,255,0.045)',
  divider: 'rgba(255,255,255,0.06)',
  sheet: '#171a33',
  sheetBorder: 'rgba(255,255,255,0.11)',
  terminal: '#0a0c1a',
  blocked: '#fb7185',
  working: '#5fd3c4',
  done: '#60a5fa',
  idle: '#5a5a80',
  warning: '#fbbf24',
  urgent: '#fda4af',
  high: '#fcd34d',
  added: '#86e8c0',
  removed: '#fda4af',
  white: '#ffffff',
  tabBackground: 'rgba(14,17,35,0.96)',
  dock: '#0e1123',
  tabSelectedPill: 'rgba(167,139,250,0.17)',
  tabSelectedIcon: '#cbbcff',
  badgeText: '#1d0a10',
  chipSelectedText: '#171728',
  tagBackground: 'rgba(255,255,255,0.07)',
  tagUrgentBackground: 'rgba(251,113,133,0.15)',
  tagHighBackground: 'rgba(251,191,36,0.13)',
  slotBackground: 'rgba(255,255,255,0.05)',
  asideLine: 'rgba(96,165,250,0.4)',
  asideFill: 'rgba(96,165,250,0.07)',
  asideBorder: 'rgba(96,165,250,0.35)',
  asideText: '#bcd6fb',
  asidePill: 'rgba(96,165,250,0.13)',
  barTrack: 'rgba(255,255,255,0.09)',
  overlay: 'rgba(8,11,23,0.66)',
  skeleton: 'rgba(255,255,255,0.05)',
  skeletonHigh: 'rgba(255,255,255,0.10)',
  sheetHandle: 'rgba(255,255,255,0.2)',
  backdropBase: '#0b0f21',
  backdropShadeEnd: '#080b17',
  shadow: '#07070d',
};


// Space square colours: MARK overrides ansi 1-6; other tokens use hd-indigo ansi.
export const spaceMarkColors: Record<string, string> = {
  ansi6: '#22a99a',
  ansi3: '#e3814f',
  ansi4: '#5b8def',
  ansi5: '#8b7cf6',
  ansi2: '#3fae6a',
  ansi1: '#d9649a',
};

export const ansiColors: readonly string[] = [
  '#2a2a45',
  '#fb7185',
  '#5fd3a6',
  '#fbbf24',
  '#60a5fa',
  '#c084fc',
  '#5fd3c4',
  '#c8c8e8',
  '#4a4a6e',
  '#fda4af',
  '#86e8c0',
  '#fcd34d',
  '#93c5fd',
  '#d8b4fe',
  '#8ae6da',
  '#f2f2ff',
];

export const statusColors = {
  blocked: colors.blocked,
  working: colors.working,
  done: colors.done,
  idle: colors.idle,
} as const;

export const radii = {
  panel: 10,
  card: 8,
  button: 10,
  row: 10,
  chip: 8,
  sheet: 16,
  strip: 10,
  iconButton: 10,
  pill: 8,
  tab: 26,
  field: 10,
  bar: 4,
  badge: 9,
  handle: 2,
  key: 8,
} as const;

export const spacing = {
  x4: 4,
  x8: 8,
  x12: 12,
  x16: 16,
  x20: 20,
  x24: 24,
  screenEdge: 16,
  panelPadding: 16,
} as const;

export const fontFamilies = {
  regular: 'Geist-Regular',
  medium: 'Geist-Medium',
  semiBold: 'Geist-SemiBold',
  mono: 'GeistMono-Regular',
  monoMedium: 'GeistMono-Medium',
} as const;

export const typography = {
  title: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.4,
    color: colors.text,
  } satisfies TextStyle,
  sheetTitle: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 20,
    lineHeight: 26,
    color: colors.text,
  } satisfies TextStyle,
  body: {
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  } satisfies TextStyle,
  label: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  } satisfies TextStyle,
  medium: {
    fontFamily: fontFamilies.medium,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  } satisfies TextStyle,
  small: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
  } satisfies TextStyle,
  smallMedium: {
    fontFamily: fontFamilies.medium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
  } satisfies TextStyle,
  tag: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    lineHeight: 16,
  } satisfies TextStyle,
  mono: {
    fontFamily: fontFamilies.mono,
    fontSize: 12,
    lineHeight: 18,
    color: colors.text,
  } satisfies TextStyle,
  monoMedium: {
    fontFamily: fontFamilies.monoMedium,
    fontSize: 12,
    lineHeight: 18,
    color: colors.text,
  } satisfies TextStyle,
} as const;

export const minTouch = 44;
