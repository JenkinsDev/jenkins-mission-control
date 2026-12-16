import { open } from 'node:fs/promises';
import { watchFile, unwatchFile } from 'node:fs';

const CHUNK = 256 * 1024;

// Follows a JSONL file from a byte offset. Calls onRecords(records) with each
// batch of complete lines and onReset() when the file is replaced or shortens.
export function followJsonl(path, { onRecords, onReset, from = 0, interval = 100 } = {}) {
  let offset = from;
  let identity = null;
  let reading = false;
  let dirty = false;
  let closed = false;

  async function readAvailable() {
    if (reading) {
      dirty = true;
      return;
    }
    reading = true;
    try {
      let handle;
      try {
        handle = await open(path, 'r');
      } catch (error) {
        if (error.code === 'ENOENT' || error.code === 'EACCES') return;
        throw error;
      }
      try {
        const stat = await handle.stat();
        if (!stat.isFile()) return;
        const current = { dev: stat.dev, ino: stat.ino };
        if (identity === null) {
          identity = current;
          if (from > stat.size) offset = 0;
        } else if (
          identity.dev !== current.dev ||
          identity.ino !== current.ino ||
          stat.size < offset
        ) {
          identity = current;
          offset = 0;
          onReset?.();
        }
        const records = [];
        let position = offset;
        let buffer = Buffer.alloc(0);
        while (position < stat.size) {
          const length = Math.min(CHUNK, stat.size - position);
          const chunk = Buffer.alloc(length);
          const { bytesRead } = await handle.read(chunk, 0, length, position);
          if (bytesRead === 0) break;
          const data = buffer.length === 0
            ? chunk.subarray(0, bytesRead)
            : Buffer.concat([buffer, chunk.subarray(0, bytesRead)]);
          const base = position;
          position += bytesRead;
          let start = 0;
          let newline;
          while ((newline = data.indexOf(0x0a, start)) !== -1) {
            const line = data.subarray(start, newline).toString('utf8').trim();
            start = newline + 1;
            offset = base + newline - (data.length - bytesRead) + 1;
            if (line.length === 0) continue;
            try {
              records.push(JSON.parse(line));
            } catch {
              // A bad line is skipped; the cursor still moves past it.
            }
          }
          buffer = Buffer.from(data.subarray(start));
        }
        if (records.length > 0) onRecords?.(records);
      } finally {
        await handle.close().catch(() => {});
      }
    } finally {
      reading = false;
      if (dirty && !closed) {
        dirty = false;
        queueMicrotask(poll);
      }
    }
  }

  function poll() {
    if (closed) return;
    readAvailable().catch(() => {});
  }

  const onStat = () => poll();
  watchFile(path, { interval }, onStat);
  poll();

  return {
    close() {
      closed = true;
      unwatchFile(path, onStat);
    },
  };
}
