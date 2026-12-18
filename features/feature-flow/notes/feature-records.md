# Feature records on the board

Spec for phase 2, agreed with David on 2026-12-18. The look is
[design/features-r2.html](../design/features-r2.html), version 3, without its
Close out button.

## Shape
A feature belongs to one project. Its slug is the folder name under
`features/`. A card links to any number of features in its own project.

```sql
CREATE TABLE features (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  slug        TEXT NOT NULL,            -- kebab-case, 1 to 60 characters
  title       TEXT NOT NULL,            -- 1 to 200 characters
  archived_at INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  UNIQUE (project_id, slug)
);
CREATE TABLE card_features (
  card_id    TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  feature_id INTEGER NOT NULL REFERENCES features(id) ON DELETE CASCADE,
  PRIMARY KEY (card_id, feature_id)
);
```
Agents and the views name a feature by its slug inside a project. REST
routes use the numeric id.

A feature's `state`, worked out by the server:
- `no_cards`: no unarchived cards. Shown calmly as "No cards yet".
- `nothing_left`: has cards, and every one is in a done column.
- `stale`: has open cards and no activity for 7 days. Activity is the
  latest card `updated_at` or note `created_at`, because adding a note
  doesn't change `updated_at`.
- `active`: everything else.

## Edits, in order
1. `docs/contracts/kanban.md` first: the tables, the version 6 upgrade,
   limits, shapes, routes, MCP tools and reply lines.
2. `extras/kanban/src/store.mjs` (**riskiest: it upgrades the live
   database**, which the server copies first):
   - `SCHEMA_VERSION` 6, both tables in `SCHEMA_SQL`, `UPGRADE_TO_6_SQL`
     run from version 5, following the existing upgrade steps.
   - `createFeature(projectId, {slug, title})`, `updateFeature(id, {title?,
     archived?})`, `deleteFeature(id)`, and `features: [slug]` on
     `updateCard` without a `rev`, like `priority`. The list replaces the
     card's features.
   - Refused: a slug that isn't kebab-case, a slug already used in the
     project (when it belongs to an archived feature, the message says to
     restore it), a feature from another project, an archived feature, an
     unknown slug (the message says to create it with `create_feature`).
     Limits: 200 features per project, 10 per card.
   - `buildBoard`: top-level `features: [Feature]`, where Feature is
     `{ id, slug, title, archived, state, cards: [card id], open,
     last_activity, created_at, updated_at }`. Archived features come in
     `archived_features` only with `?archived=1`. Each `CardSummary` gets
     `features: [slug]`.
   - `buildCard`: `features: [slug]`.
3. `src/validate.mjs`, `src/http.mjs`: `POST /projects/:id/features`,
   `PATCH /features/:id`, `DELETE /features/:id`, and `features` on
   `PATCH /cards/:id`.
4. `src/mcp.mjs`, `src/format.mjs`:
   - New tools `create_feature` (project, slug, title), `archive_feature`
     (project, slug) and `set_card_features` (card, features), like
     `set_priority`. Agents can't delete or restore features. The views do
     that.
   - `create_card` and `create_cards` take `features: [slug]`.
   - `get_board` lists the features with state and open count above the
     columns, and each card line shows its features. `get_card` has a
     Features line.
   - `finish_card`: after the move, for each of the card's features that
     now has nothing left, one line: "That was the last open card of
     <slug>. Propose a close-out of features/<slug>/ to the user, and
     archive the feature with archive_feature when it's done." Only leads
     call `finish_card`.
5. `extras/bridge/src/server/kanban.mjs`: let the three feature routes
   through `kanban.request`.
6. Desktop, `extras/herdr-app/mods/hd-kanban/`, from version 3 of the mock:
   the count and its menu on cards, the Features popover in the project row
   with states, New, Archive and the archived list with Restore, the filter,
   and features in the card dialog.
7. Phone, `extras/mobile/src/screens/kanban/`, from version 3: the count on
   cards, the Features button and sheet, the "Showing the cards of <title>"
   line with Show all, features in the card overlay, the archived list.
   Fix the project name being cut off in the mock.
8. `skills/feature-development-flow/SKILL.md`: create the feature record
   with the folder, link cards to it, drop the `Feature:` line, archive the
   record at close-out.
9. Docs: `docs/setup/kanban.md`, `docs/setup/herdr.md`,
   `docs/setup/mobile.md`.

The live server is only restarted on version 6 by David or with his yes.

## Out of scope
The server reading folders or git (it doesn't know where repos are:
`projects.folder` is empty for every project, and the phone talks to
several machines), features across projects, nesting features, a Close out
button, and bringing back the status script.

## Assumptions
- Agents will call `create_feature` when they make a folder. **Least sure**:
  it's a "remember to do it" step, but only once per feature, and linking a
  card to a missing slug is refused with a message that says to create it.
- `finish_card` is the moment work ends. Cards dragged to Done in a view
  don't trigger the prompt; the views show "Nothing left" instead.
- An older phone app ignores the new fields, since they are only added.

## Decisions
- **Features are records with real links** (#101). Rejected: a text field,
  where a typo makes a second feature.
- **A card can belong to several features.**
- **A feature is not a card.** Rejected: an epic card with a new link kind,
  because it would sit in a column that means nothing for it, count in the
  board's totals, and give "done" two meanings.
- **Card features are set as a whole list**, like priority.
- **The server works out the state**, so both views show the same thing.
- **All at once** (#102): server, tools and both views ship together.
  Rejected: server and tools first.
- **Design: round 2, version 3** (#121, then round 2). Cards show a layers
  icon and how many features they're in; the list is a popover on desktop
  and a sheet on the phone. Rejected: pills (A), a fourth view (B),
  swimlanes (C); in round 2, text tags (1), colour marks (2), a names line
  and banner (4).
- **No Close out button** (#136). "Nothing left" is a plain state and
  Archive is the only action. Rejected: a button that makes a close-out card.
- **Stale is a clock and plain text**, never amber, so it can't be confused
  with High priority.
