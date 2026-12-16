import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { followJsonl } from '../src/chat/follow.mjs';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(check, timeout = 2000) {
  const started = Date.now();
  for (;;) {
    const value = check();
    if (value) return value;
    if (Date.now() - started > timeout) throw new Error('timed out waiting for condition');
    await sleep(15);
  }
}

async function tempFile(t, content = '') {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mc-follow-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'transcript.jsonl');
  await fs.writeFile(file, content);
  return file;
}

test('reads complete lines only and waits for the newline', async (t) => {
  const file = await tempFile(t);
  const records = [];
  const follow = followJsonl(file, { onRecords: (batch) => records.push(...batch), interval: 20 });
  t.after(() => follow.close());

  await fs.appendFile(file, '{"a":1}\n{"a":');
  await waitFor(() => records.length === 1);
  assert.deepEqual(records, [{ a: 1 }]);
  await sleep(60);
  assert.equal(records.length, 1);

  await fs.appendFile(file, '2}\n');
  await waitFor(() => records.length === 2);
  assert.deepEqual(records[1], { a: 2 });
});

test('starts from a byte offset and skips a bad line', async (t) => {
  const first = '{"n":1}\n';
  const file = await tempFile(t, `${first}not json\n{"n":2}\n`);
  const records = [];
  const follow = followJsonl(file, {
    from: Buffer.byteLength(first),
    onRecords: (batch) => records.push(...batch),
    interval: 20,
  });
  t.after(() => follow.close());
  await waitFor(() => records.length === 1);
  assert.deepEqual(records, [{ n: 2 }]);
});

test('resets when the file is shortened and when it is replaced', async (t) => {
  const file = await tempFile(t, '{"n":1}\n{"n":2}\n');
  const records = [];
  let resets = 0;
  const follow = followJsonl(file, {
    onRecords: (batch) => records.push(...batch),
    onReset: () => resets++,
    interval: 20,
  });
  t.after(() => follow.close());
  await waitFor(() => records.length === 2);

  await fs.writeFile(file, '{"n":3}\n');
  await waitFor(() => resets === 1 && records.length === 3);
  assert.deepEqual(records.at(-1), { n: 3 });

  const replacement = `${file}.new`;
  await fs.writeFile(replacement, '{"n":4}\n');
  await fs.rename(replacement, file);
  await waitFor(() => resets === 2 && records.length === 4);
  assert.deepEqual(records.at(-1), { n: 4 });
});

test('reads lines larger than the chunk size and stops after close', async (t) => {
  const big = 'x'.repeat(400 * 1024);
  const lines = Array.from({ length: 800 }, (_, i) => JSON.stringify({ i }));
  lines.push(JSON.stringify({ big }));
  const file = await tempFile(t, `${lines.join('\n')}\n`);
  const records = [];
  const follow = followJsonl(file, { onRecords: (batch) => records.push(...batch), interval: 20 });
  await waitFor(() => records.length === 801);
  assert.equal(records.at(-1).big.length, big.length);
  assert.equal(records[0].i, 0);

  follow.close();
  await fs.appendFile(file, '{"after":true}\n');
  await sleep(120);
  assert.equal(records.length, 801);
});
