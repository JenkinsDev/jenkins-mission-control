import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const MAX_BYTES = 512 * 1024;
const NUL_SCAN_BYTES = 8 * 1024;

export class FileError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'FileError';
    this.code = code;
  }
}

function fail(code, message) {
  throw new FileError(code, message);
}

function isInside(root, target) {
  const rel = path.relative(root, target);
  if (rel === '') return true;
  return rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

async function hasGit(dir) {
  try {
    await fs.access(path.join(dir, '.git'));
    return true;
  } catch {
    return false;
  }
}

export function createFiles({ terminalInfo } = {}) {
  async function read(params) {
    if (!params || typeof params !== 'object' || Array.isArray(params)) {
      fail('invalid', 'file.read needs terminal and path.');
    }
    const { terminal, path: input } = params;
    if (typeof terminal !== 'string' || !terminal) {
      fail('invalid', 'file.read needs a terminal.');
    }
    if (typeof input !== 'string' || !input) {
      fail('invalid', 'file.read needs a path.');
    }
    const info = typeof terminalInfo === 'function' ? await terminalInfo(terminal) : null;
    const cwd = info?.cwd;
    if (typeof cwd !== 'string' || !cwd) {
      fail('not_found', 'File was not found.');
    }

    let realCwd;
    try {
      realCwd = await fs.realpath(cwd);
    } catch {
      fail('not_found', 'File was not found.');
    }

    const roots = [realCwd];
    let dir = realCwd;
    for (;;) {
      if (await hasGit(dir)) {
        if (dir !== realCwd) {
          try {
            roots.push(await fs.realpath(dir));
          } catch {
            // The parent vanished; keep the cwd root only.
          }
        }
        break;
      }
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }

    let target;
    if (input === '~') target = os.homedir();
    else if (input.startsWith('~/')) target = path.join(os.homedir(), input.slice(2));
    else if (path.isAbsolute(input)) target = input;
    else target = path.resolve(cwd, input);

    let real;
    try {
      real = await fs.realpath(target);
    } catch {
      fail('not_found', 'File was not found.');
    }
    if (!roots.some((root) => isInside(root, real))) {
      fail('not_found', 'File was not found.');
    }

    let stat;
    try {
      stat = await fs.stat(real);
    } catch {
      fail('not_found', 'File was not found.');
    }
    if (!stat.isFile()) {
      fail('not_found', 'File was not found.');
    }

    let handle;
    try {
      try {
        handle = await fs.open(real, 'r');
      } catch {
        fail('not_found', 'File was not found.');
      }
      const buffer = Buffer.alloc(MAX_BYTES);
      let total = 0;
      try {
        while (total < MAX_BYTES) {
          const { bytesRead } = await handle.read(buffer, total, MAX_BYTES - total, total);
          if (bytesRead === 0) break;
          total += bytesRead;
        }
      } catch {
        fail('not_found', 'File was not found.');
      }
      if (buffer.subarray(0, Math.min(total, NUL_SCAN_BYTES)).includes(0)) {
        fail('unsupported', 'Only text files can be opened.');
      }
      return {
        path: real,
        name: path.basename(real),
        text: buffer.subarray(0, total).toString('utf8'),
        size: stat.size,
        truncated: stat.size > MAX_BYTES,
      };
    } finally {
      await handle?.close().catch(() => {});
    }
  }

  return { read };
}
