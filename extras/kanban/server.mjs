import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStore } from './src/store.mjs';
import { createHttpServer } from './src/http.mjs';

const pkg = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const version = pkg.version;

function resolveDataDir() {
  const raw = process.env.MC_KANBAN_DATA;
  if (!raw) return path.join(os.homedir(), '.local', 'state', 'mission-control', 'kanban');
  if (raw === '~') return os.homedir();
  if (raw.startsWith('~/')) return path.join(os.homedir(), raw.slice(2));
  return path.resolve(raw);
}

const port = Number(process.env.MC_KANBAN_PORT ?? 4317);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error(`MC_KANBAN_PORT must be a port number, got "${process.env.MC_KANBAN_PORT}".`);
  process.exit(1);
}

const dataDir = resolveDataDir();
let store;
try {
  fs.mkdirSync(dataDir, { recursive: true });
  store = openStore(path.join(dataDir, 'kanban.db'));
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const { server, shutdown } = createHttpServer(store, {
  version,
  log: (line) => process.stdout.write(`${line}\n`),
});

server.on('error', async (err) => {
  if (err.code === 'EADDRINUSE') {
    let healthy = false;
    try {
      const response = await fetch(`http://127.0.0.1:${port}/health`, {
        signal: AbortSignal.timeout(2000),
      });
      if (response.ok) {
        const body = await response.json();
        healthy = Boolean(body && body.name === 'mc-kanban');
      }
    } catch {
      healthy = false;
    }
    console.error(`Port ${port} is already in use.`);
    try {
      store.close();
    } catch {
      // The store is being discarded while exiting.
    }
    process.exit(healthy ? 0 : 1);
    return;
  }
  console.error(`Kanban server failed: ${err.message}`);
  try {
    store.close();
  } catch {
    // The store is being discarded while exiting.
  }
  process.exit(1);
});

server.listen(port, '127.0.0.1');

let shuttingDown = false;
function handleSignal() {
  if (shuttingDown) return;
  shuttingDown = true;
  shutdown();
  server.close(() => {
    try {
      store.close();
    } catch {
      // The store is already closed.
    }
    process.exit(0);
  });
  server.closeIdleConnections?.();
}

process.on('SIGINT', handleSignal);
process.on('SIGTERM', handleSignal);
