# Spec: the Settings screen

A new stack screen with one section, Background. The reference is layout 4,
Carousel, in [../design/settings-r1.html](../design/settings-r1.html), with
the section label and the carousel only. The key of state colours under it
is left out.

## Needs
`BackgroundCanvas` from the engine card (`src/ui/background/`) and the store
in `src/app/background-store.ts`.

## Navigation
- `Nav` in `src/app/routes.ts` gets `settings(): void`. This is an addition;
  nothing else in `Nav` changes.
- `navigation.tsx` registers a `Settings` stack screen next to `Machines`
  and implements `nav.settings()`.
- Entry point (decision #131): a gear at the right of the "Agents" title on
  the Agents page. `LanesPage` (`src/ui/LanesPage.tsx`) gets an optional
  `actions` prop drawn at the right of its title row. Callouts doesn't pass
  it and must look exactly as before. Use `IconButton` as other title bars
  do, with the label "Settings", and add a `settings` gear shape to
  `src/ui/Icon.tsx` in the style of its other icons (24 grid, stroked, the
  Lucide "settings" gear).

## Screen
- Title bar with back and the title "Settings", as Machines does.
- Behind everything, the chosen background full screen through
  `BackgroundCanvas`, without scroll or touch inputs.
- Section label "Background", styled like the section labels on the
  redesigned screens.
- A horizontal carousel that snaps to the centre. Cards are 200 × 300 dp
  with radius 14 (`rdRadii.card`), each a live `BackgroundCanvas` of its
  background. The name sits under the card (14, semibold) and the text
  from `BACKGROUNDS` under that (12, `rd.dim`), both centred.
- The card in the middle is the choice. When the carousel settles,
  `setBackground` runs, so the screen behind and the app change at once.
  The middle card has a 1.5 dp border in `colors.accentLine`.
- On open, the carousel starts on the stored choice without animating.
  Tapping a card that isn't in the middle scrolls it there.
- Accessibility: each card is a button labelled with its name, and the
  middle one reports itself as selected.

## Done when
- `npm run typecheck` passes.
- The user checks on the phone: the carousel snaps, the backdrop changes as
  the middle card changes, the choice survives a restart, and the previews
  don't make the screen stutter.
