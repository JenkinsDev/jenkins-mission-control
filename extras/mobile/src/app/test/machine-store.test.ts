import test from 'node:test';
import assert from 'node:assert/strict';
import {
  connectMachineStorage,
  getMachineChoice,
  resolveMachineChoice,
  setMachineChoice,
} from '../machine-store.ts';

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

test('starts on All when nothing is stored', () => {
  connectMachineStorage(memory());
  assert.equal(getMachineChoice(), null);
});

test('a stored choice is read back', () => {
  connectMachineStorage(memory({ 'mc.machine': 'desk' }));
  assert.equal(getMachineChoice(), 'desk');
});

test('a new choice is stored', () => {
  const store = memory();
  connectMachineStorage(store);
  setMachineChoice('mbp');
  assert.equal(getMachineChoice(), 'mbp');
  assert.equal(store.data.get('mc.machine'), 'mbp');
});

test('choosing All clears the stored choice', () => {
  const store = memory({ 'mc.machine': 'mbp' });
  connectMachineStorage(store);
  setMachineChoice(null);
  assert.equal(getMachineChoice(), null);
  assert.equal(store.data.has('mc.machine'), false);
});

test('a machine that is no longer paired counts as All', () => {
  assert.equal(resolveMachineChoice('gone', ['mbp', 'desk']), null);
  assert.equal(resolveMachineChoice('mbp', ['mbp', 'desk']), 'mbp');
  assert.equal(resolveMachineChoice(null, ['mbp', 'desk']), null);
});
