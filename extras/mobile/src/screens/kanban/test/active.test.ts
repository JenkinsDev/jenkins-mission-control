import test from 'node:test';
import assert from 'node:assert/strict';

import { chooseActive, type ActiveChoiceInput } from '../active.ts';

const mac = { id: 'mac', online: false };
const desk = { id: 'desk', online: true };

function input(overrides: Partial<ActiveChoiceInput>): ActiveChoiceInput {
  return {
    machines: [mac, desk],
    lists: { desk: { projects: [{ id: 'MC' }, { id: 'OPS' }] } },
    activeMachineId: 'mac',
    boardMachineId: null,
    pickedMachineId: null,
    ...overrides,
  };
}

test('an offline active machine falls back to the first online machine with projects', () => {
  assert.deepEqual(chooseActive(input({})), { machineId: 'desk', projectId: 'MC' });
});

test('a machine whose project list came back offline also falls back', () => {
  const result = chooseActive(
    input({
      machines: [{ id: 'mac', online: true }, desk],
      lists: {
        mac: { projects: [], offline: true },
        desk: { projects: [{ id: 'MC' }] },
      },
    }),
  );
  assert.deepEqual(result, { machineId: 'desk', projectId: 'MC' });
});

test('stays when every machine is offline', () => {
  const result = chooseActive(
    input({ machines: [mac, { id: 'desk', online: false }] }),
  );
  assert.equal(result, null);
});

test('stays when no online machine has projects yet', () => {
  assert.equal(chooseActive(input({ lists: {} })), null);
  assert.equal(chooseActive(input({ lists: { desk: { projects: [] } } })), null);
});

test('stays on an offline machine the user picked', () => {
  assert.equal(chooseActive(input({ pickedMachineId: 'mac' })), null);
});

test('stays on a loaded board whose machine went offline', () => {
  assert.equal(chooseActive(input({ boardMachineId: 'mac' })), null);
});

test('stays on an online active machine', () => {
  assert.equal(chooseActive(input({ activeMachineId: 'desk' })), null);
});

test('chooses the first online machine when the active one is gone', () => {
  assert.deepEqual(chooseActive(input({ activeMachineId: null })), {
    machineId: 'desk',
    projectId: null,
  });
  assert.deepEqual(chooseActive(input({ activeMachineId: 'old' })), {
    machineId: 'desk',
    projectId: null,
  });
  assert.equal(chooseActive(input({ machines: [], activeMachineId: null })), null);
});
