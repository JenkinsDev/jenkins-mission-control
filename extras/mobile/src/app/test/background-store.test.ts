import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKGROUNDS,
  connectBackgroundStorage,
  getBackground,
  setBackground,
} from '../background-store.ts';

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

test('five backgrounds, Wake first', () => {
  assert.deepEqual(BACKGROUNDS.map((b) => b.id), ['wake', 'curtains', 'ink', 'shallows', 'lanterns']);
});

test('a stored choice is read back', () => {
  connectBackgroundStorage(memory({ 'mc.background': 'ink' }));
  assert.equal(getBackground(), 'ink');
});

test('an unknown stored value falls back to Wake', () => {
  connectBackgroundStorage(memory({ 'mc.background': 'neon' }));
  assert.equal(getBackground(), 'wake');
});

test('a new choice is stored', () => {
  const store = memory();
  connectBackgroundStorage(store);
  setBackground('lanterns');
  assert.equal(getBackground(), 'lanterns');
  assert.equal(store.data.get('mc.background'), 'lanterns');
});
