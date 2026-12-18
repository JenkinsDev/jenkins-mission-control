// Compiles each background's SkSL with CanvasKit, the web build of Skia that
// react-native-skia ships with. It is a different Skia release from the phone's,
// so a pass here is strong evidence, not proof, that the phone compiles them too.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

import { BACKGROUNDS } from '../../../app/background-store.ts';
import { phasesAt, SHADER_SOURCES, type Phases } from '../shaders.ts';

const require = createRequire(import.meta.url);

// Every uniform the canvas sets, by name. A shader must not declare any other.
const UNIFORMS = [
  't', 'te', 'scroll', 'pan', 'energy', 'alert', 'k', 'res', 'c1', 'c3',
  'touch', 'tap', 'agents', 'agentCol', 'nAgents', 'share', 'present',
  'beat', 'curl', 'waveA', 'waveB', 'slow', 'swirl',
];

test('each background compiles in Skia and takes only the uniforms the canvas sets', async () => {
  const init = require('canvaskit-wasm') as () => Promise<{
    RuntimeEffect: {
      Make(source: string, onError?: (message: string) => void): {
        getUniformCount(): number;
        getUniformName(i: number): string;
        delete(): void;
      } | null;
    };
  }>;
  const kit = await init();
  for (const { id } of BACKGROUNDS) {
    let error = '';
    const effect = kit.RuntimeEffect.Make(SHADER_SOURCES[id], (message) => {
      error = message;
    });
    assert.ok(effect, `${id} did not compile: ${error}`);
    const names: string[] = [];
    for (let i = 0; i < effect.getUniformCount(); i++) names.push(effect.getUniformName(i));
    for (const name of names) assert.ok(UNIFORMS.includes(name), `${id} declares ${name}`);
    effect.delete();
  }
});

const TURN = Math.PI * 2;
const all = (p: Phases) => [...p.beat, ...p.curl, ...p.waveA, ...p.waveB, ...p.slow, ...p.swirl];

// The shortest way round between two angles.
function turnGap(a: number, b: number): number {
  const d = Math.abs(a - b) % TURN;
  return Math.min(d, TURN - d);
}

test('phases stay within one turn however long the app is open', () => {
  for (const t of [0, 1, 1000, 86400, 30 * 86400]) {
    for (const value of all(phasesAt(t, t * 0.7))) {
      assert.ok(value >= -1 && value < TURN, `${value} at t = ${t}`);
    }
  }
});

test('phases move smoothly from frame to frame, with no jump at any time', () => {
  // A frame at 60 Hz, after up to a month. With te = 0.9 t the mock's caustic time,
  // 0.18 t + 0.25 te, reached 628.3 and jumped back to 0 at t = 1551.4.
  const dt = 1 / 60;
  for (const t of [0, 1551.36, 1551.4, 86400, 30 * 86400]) {
    const te = t * 0.9;
    const before = all(phasesAt(t, te));
    const after = all(phasesAt(t + dt, te + dt * 0.9));
    before.forEach((value, i) => {
      // The fastest phase is the caustic's 2.5 x 1.15 x 0.43 per second.
      assert.ok(turnGap(value, after[i]) < 0.05, `phase ${i} jumped at t = ${t}`);
    });
  }
});

test('the caustic phases match the mock before its wrap', () => {
  const t = 100;
  const te = 40;
  const tt = 0.18 * t + 0.25 * te + 23;
  const phases = phasesAt(t, te);
  [1, 2, 3, 4].forEach((j, i) => {
    const m = 1 - 3.5 / j;
    assert.ok(turnGap(phases.waveA[i], tt * m) < 1e-9);
    assert.ok(turnGap(phases.waveB[i], tt * 1.15 * m) < 1e-9);
  });
});
