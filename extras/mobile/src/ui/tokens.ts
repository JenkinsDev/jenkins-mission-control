// Values for the redesigned screens, taken from the final mock
// (features/phone-redesign/design/phone-ui-r29.html). One CSS px there is one dp here.
// The older `colors` in theme.ts stay for the screens that are not redesigned yet.

export const rd = {
  // Statuses. These colours carry meaning: don't reuse them for priorities or bars.
  needs: '#f0849a',
  stalled: '#e8b06a',
  read: '#86aaf0',
  running: '#72d0c2',
  idle: '#7d7b93',

  text: '#f1eff8',
  muted: '#c9c7da',
  dim: '#a3a1b8',
  faint: '#8a889f',

  // Everything you read sits on a solid card.
  card: 'rgba(17,18,30,0.96)',
  phone: '#0b0c14',

  // Kanban columns.
  todo: '#9aa3ba',
  inProgress: '#72d0c2',
  done: '#e9e7f3',
} as const;

export const rdRadii = {
  card: 14,
} as const;

// The mock's two easing curves, for Reanimated's Easing.bezier.
export const curves = {
  spring: [0.34, 1.3, 0.5, 1] as const,
  ease: [0.2, 0.7, 0.2, 1] as const,
};

// Weights in the mock map to the bundled Geist files. 650 and 700 render as SemiBold
// in the mock too, because Geist-SemiBold is the heaviest face it loads.
// Set fontFamily only; never fontWeight, which makes Android pick another face.
