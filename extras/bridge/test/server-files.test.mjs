import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createFiles } from '../src/server/files.mjs';

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'mc-bridge-files-'));
}

function hasCode(code) {
  return (err) => err?.code === code;
}

test('file.read reads relative and absolute paths inside the terminal folder', async () => {
  const dir = tempDir();
  try {
    fs.mkdirSync(path.join(dir, 'sub'));
    fs.writeFileSync(path.join(dir, 'a.txt'), 'hello\n');
    fs.writeFileSync(path.join(dir, 'sub', 'b.txt'), 'world');
    const files = createFiles({
      terminalInfo: (address) => (address === 't1' ? { cwd: dir } : null),
    });

    const rel = await files.read({ terminal: 't1', path: 'a.txt' });
    assert.equal(rel.path, fs.realpathSync(path.join(dir, 'a.txt')));
    assert.equal(rel.name, 'a.txt');
    assert.equal(rel.text, 'hello\n');
    assert.equal(rel.size, 6);
    assert.equal(rel.truncated, false);

    const abs = await files.read({ terminal: 't1', path: path.join(dir, 'sub', 'b.txt') });
    assert.equal(abs.path, fs.realpathSync(path.join(dir, 'sub', 'b.txt')));
    assert.equal(abs.name, 'b.txt');
    assert.equal(abs.text, 'world');
    assert.equal(abs.size, 5);
    assert.equal(abs.truncated, false);

    await assert.rejects(files.read({ terminal: 'missing', path: 'a.txt' }), hasCode('not_found'));
    await assert.rejects(files.read({ terminal: 't1', path: 'missing.txt' }), hasCode('not_found'));
    await assert.rejects(files.read({ terminal: 't1', path: 'sub' }), hasCode('not_found'));
    await assert.rejects(files.read({ terminal: 't1' }), hasCode('invalid'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('file.read allows files in the git repository above the terminal folder', async () => {
  const base = tempDir();
  try {
    const repo = path.join(base, 'repo');
    const cwd = path.join(repo, 'sub', 'deep');
    fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
    fs.mkdirSync(cwd, { recursive: true });
    fs.writeFileSync(path.join(repo, 'README.md'), 'root readme');
    fs.writeFileSync(path.join(cwd, 'inner.txt'), 'inner');
    const files = createFiles({ terminalInfo: () => ({ cwd }) });

    const relative = await files.read({ terminal: 't1', path: '../../README.md' });
    assert.equal(relative.path, fs.realpathSync(path.join(repo, 'README.md')));
    assert.equal(relative.name, 'README.md');
    assert.equal(relative.text, 'root readme');

    const absolute = await files.read({ terminal: 't1', path: path.join(repo, 'README.md') });
    assert.equal(absolute.text, 'root readme');

    const inner = await files.read({ terminal: 't1', path: 'inner.txt' });
    assert.equal(inner.text, 'inner');
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('file.read refuses outside paths, .. escapes and symlinks pointing outside', async () => {
  const base = tempDir();
  try {
    const repo = path.join(base, 'repo');
    const cwd = path.join(repo, 'sub');
    fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
    fs.mkdirSync(cwd, { recursive: true });
    fs.writeFileSync(path.join(repo, 'inside.txt'), 'inside');
    const outside = path.join(base, 'outside.txt');
    fs.writeFileSync(outside, 'outside');
    fs.symlinkSync(outside, path.join(cwd, 'link-out.txt'));
    fs.symlinkSync(path.join(repo, 'inside.txt'), path.join(cwd, 'link-in.txt'));
    const files = createFiles({ terminalInfo: () => ({ cwd }) });

    await assert.rejects(files.read({ terminal: 't1', path: outside }), hasCode('not_found'));
    await assert.rejects(files.read({ terminal: 't1', path: '../../outside.txt' }), hasCode('not_found'));
    await assert.rejects(files.read({ terminal: 't1', path: 'link-out.txt' }), hasCode('not_found'));
    const inside = await files.read({ terminal: 't1', path: 'link-in.txt' });
    assert.equal(inside.text, 'inside');
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('file.read rejects binary files with a NUL byte in the first 8 KB', async () => {
  const dir = tempDir();
  try {
    fs.writeFileSync(path.join(dir, 'bin.dat'), Buffer.from([0x61, 0x00, 0x62]));
    const late = Buffer.concat([
      Buffer.alloc(8192, 0x61),
      Buffer.from([0x00]),
      Buffer.from('b'),
    ]);
    fs.writeFileSync(path.join(dir, 'late.txt'), late);
    const files = createFiles({ terminalInfo: () => ({ cwd: dir }) });

    await assert.rejects(files.read({ terminal: 't1', path: 'bin.dat' }), hasCode('unsupported'));
    const result = await files.read({ terminal: 't1', path: 'late.txt' });
    assert.equal(result.size, late.length);
    assert.equal(result.text.length, late.length);
    assert.equal(result.truncated, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('file.read truncates at 512 KB and reports the whole file size', async () => {
  const dir = tempDir();
  try {
    const big = Buffer.alloc(512 * 1024 + 100, 0x61);
    fs.writeFileSync(path.join(dir, 'big.txt'), big);
    const exact = Buffer.alloc(512 * 1024, 0x62);
    fs.writeFileSync(path.join(dir, 'exact.txt'), exact);
    const files = createFiles({ terminalInfo: () => ({ cwd: dir }) });

    const truncated = await files.read({ terminal: 't1', path: 'big.txt' });
    assert.equal(truncated.path, fs.realpathSync(path.join(dir, 'big.txt')));
    assert.equal(truncated.name, 'big.txt');
    assert.equal(truncated.truncated, true);
    assert.equal(truncated.text.length, 512 * 1024);
    assert.equal(truncated.size, big.length);

    const whole = await files.read({ terminal: 't1', path: 'exact.txt' });
    assert.equal(whole.truncated, false);
    assert.equal(whole.text.length, 512 * 1024);
    assert.equal(whole.size, 512 * 1024);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
