import test from 'node:test';
import assert from 'node:assert/strict';
import { ago, authorLabel, clockTime, lastSeen, noteAge,
  authorProgram,
} from '../format.ts';
import { editOf, isDirty, refreshEdit, withDescription, withTitle } from '../edit.ts';

test('ages read like the desktop and say yesterday for the previous day', () => {
  const now = 1_000_000_000_000;
  assert.equal(ago(now - 10_000, now), 'now');
  assert.equal(ago(now - 5 * 60_000, now), '5m');
  assert.equal(ago(now - 3 * 3600_000, now), '3h');
  assert.equal(ago(now - 30 * 3600_000, now), 'yesterday');
  assert.equal(ago(now - 3 * 86400_000, now), '3d');
  assert.equal(ago(null, now), '');
  assert.equal(noteAge(now - 60 * 60_000, now), '1h');
});

test('note clock time is zero-padded hours and minutes', () => {
  const morning = new Date(2026, 11, 17, 10, 26).getTime();
  const early = new Date(2026, 11, 17, 9, 5).getTime();
  assert.equal(clockTime(morning), '10:26');
  assert.equal(clockTime(early), '09:05');
  assert.equal(clockTime(null), '');
});

test('note authors and last seen lines', () => {
  assert.equal(authorLabel('you'), 'You');
  assert.equal(authorLabel('Claude'), 'Claude');
  const now = 1_000_000_000_000;
  assert.equal(lastSeen(now - 30_000, now), 'Last seen just now');
  assert.equal(lastSeen(now - 60_000, now), 'Last seen 1 minute ago');
  assert.equal(lastSeen(now - 2 * 3600_000, now), 'Last seen 2 hours ago');
  assert.equal(lastSeen(now - 30 * 3600_000, now), 'Last seen yesterday');
  assert.equal(lastSeen(null, now), 'Last seen unknown');
});

test('a card edit keeps unsaved text when a newer card arrives', () => {
  const loaded = { title: 'Old', description: 'Body', rev: 2 };
  let edit = editOf(loaded);
  assert.equal(isDirty(edit), false);
  edit = withTitle(edit, 'Mine');
  assert.equal(isDirty(edit), true);
  const kept = refreshEdit(edit, { title: 'Theirs', description: 'New body', rev: 3 });
  assert.equal(kept.title, 'Mine');
  assert.equal(kept.baseRev, 2);
  const clean = refreshEdit(editOf(loaded), { title: 'Theirs', description: 'New body', rev: 3 });
  assert.equal(clean.title, 'Theirs');
  assert.equal(clean.baseRev, 3);
  assert.equal(isDirty(withDescription(edit, 'Body')), true);
});

test('a note by an agent shows its program, a person shows none', () => {
  assert.equal(authorProgram('Codex t2'), 'codex');
  assert.equal(authorProgram('claude'), 'claude');
  assert.equal(authorProgram('you'), null);
  assert.equal(authorProgram(''), null);
});
