import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createPairing, PAIRING_MAX_TRIES, PAIRING_TTL_MS } from './src/server/auth.mjs';
import { createKanbanClient } from './src/server/kanban.mjs';
import { createBridgeServer } from './src/server/server.mjs';
import { openStore, resolveStateDir } from './src/server/store.mjs';
import {
  buildPairLink,
  ensureTailscaleServe,
  readTailscaleStatus,
  tailscaleHttpsUrl,
} from './src/server/tailscale.mjs';

const pkg = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

function resolvePort(name, fallback, { allowZero = false } = {}) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < (allowZero ? 0 : 1) || port > 65535) {
    throw new Error(`${name} must be a port number, got "${raw}".`);
  }
  return port;
}

function logLine(line) {
  process.stdout.write(`${line}\n`);
}

async function loadChat({ hc }) {
  const mod = await import('./src/chat/index.mjs');
  const factory = mod.createChats ?? mod.createChat ?? mod.default;
  if (typeof factory !== 'function') {
    throw new Error('src/chat/index.mjs does not export createChats.');
  }
  const listeners = new Set();
  const chats = factory({
    onItems(chat, items) {
      for (const fn of [...listeners]) {
        try {
          fn({ chat, items });
        } catch {
          // A socket listener failing must not stop the chat reader.
        }
      }
    },
    async resolveTerminal(terminal) {
      const address =
        terminal && typeof terminal === 'object'
          ? terminal.address ?? terminal.terminal
          : terminal;
      const info = address != null ? await hc?.terminalInfo?.(address) : null;
      if (!info) return {};
      return {
        program: info.chat ?? undefined,
        pid: info.pid,
        cwd: info.cwd,
        title: info.title,
        startedAt: info.startedAt,
      };
    },
  });
  return {
    open: (params) => chats.open(params),
    older: (params) => chats.older(params),
    item: (params) => chats.item(params),
    close: (params) => chats.close(params),
    closeAll: () => {
      chats.closeAll?.();
    },
    onItems(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

async function serve({ tailscale }) {
  const dev = process.env.MC_BRIDGE_DEV === '1';
  if (dev && tailscale) {
    console.error('MC_BRIDGE_DEV=1 cannot be used together with --tailscale.');
    process.exit(1);
  }
  let port;
  let webPort;
  let kanbanPort;
  try {
    port = resolvePort('MC_BRIDGE_PORT', 4318, { allowZero: true });
    webPort = resolvePort('MC_BRIDGE_WEB_PORT', 4319, { allowZero: true });
    kanbanPort = resolvePort('MC_KANBAN_PORT', 4317);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
  const store = openStore({ dir: resolveStateDir() });
  let status = null;
  if (!dev) {
    try {
      status = await readTailscaleStatus();
    } catch (err) {
      console.error(err.message);
      process.exit(1);
    }
    if (!status.login) {
      console.error('Could not find the Tailscale login that owns this machine.');
      process.exit(1);
    }
  }
  const ownerLogin = dev ? null : status.login;
  const magicDns = dev ? null : status.magicDns;
  if (tailscale && !magicDns) {
    console.error('Tailscale has no MagicDNS name for this machine.');
    process.exit(1);
  }
  if (tailscale) {
    try {
      await ensureTailscaleServe({
        port,
        status,
        magicDns,
        log: logLine,
      });
    } catch (err) {
      console.error(err.message);
      process.exit(1);
    }
    try {
      await ensureTailscaleServe({
        port: 4319,
        servePort: 4319,
        localPort: webPort,
        status,
        magicDns,
        log: logLine,
      });
    } catch (err) {
      console.error(err.message);
    }
  }

  const { createHc } = await import('./src/hc/index.mjs');
  const hc = createHc({
    log: (text) => logLine(`${new Date().toISOString()} hc ${text}`),
  });
  let chat;
  try {
    chat = await loadChat({ hc, log: logLine });
  } catch (err) {
    hc.close?.();
    console.error(err.message);
    process.exit(1);
  }
  const kanban = createKanbanClient({ port: kanbanPort });
  const bridge = createBridgeServer({
    store,
    hc,
    chat,
    kanban,
    version: pkg.version,
    dev,
    ownerLogin,
    magicDns,
    webPort,
    bridgePort: port,
    log: logLine,
  });

  let shuttingDown = false;
  async function quit() {
    if (shuttingDown) return;
    shuttingDown = true;
    try {
      await bridge.shutdown();
      hc.close?.();
      await chat?.closeAll?.();
    } catch {
      // Keep exiting.
    }
    bridge.server.close(() => process.exit(0));
    bridge.server.closeIdleConnections?.();
    setTimeout(() => process.exit(0), 2000).unref?.();
  }

  bridge.server.on('error', async (err) => {
    console.error(
      err.code === 'EADDRINUSE'
        ? `Port ${port} is already in use.`
        : `Bridge server failed: ${err.message}`,
    );
    try {
      await bridge.shutdown();
      hc.close?.();
      await chat?.closeAll?.();
    } catch {
      // Keep exiting.
    }
    process.exit(1);
  });
  bridge.server.listen(port, '127.0.0.1', () => {
    const actual = bridge.server.address();
    logLine(`Listening on http://127.0.0.1:${typeof actual === 'object' ? actual.port : port}`);
  });
  process.on('SIGINT', quit);
  process.on('SIGTERM', quit);
}

async function qrRows(text) {
  const { default: QRCode } = await import('qrcode-terminal/vendor/QRCode/index.js');
  const { default: level } = await import('qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel.js');
  const qr = new QRCode(-1, level.M);
  qr.addData(text);
  qr.make();
  return qr.modules.map((row) => row.map((dark) => (dark ? '1' : '0')).join(''));
}

function cancelPairing() {
  openStore({ dir: resolveStateDir() }).deletePairing();
}

async function pair({ json = false } = {}) {
  const dev = process.env.MC_BRIDGE_DEV === '1';
  let port;
  try {
    port = resolvePort('MC_BRIDGE_PORT', 4318, { allowZero: true });
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
  const store = openStore({ dir: resolveStateDir() });
  let magicDns = null;
  if (dev) {
    magicDns = 'localhost';
  } else {
    try {
      const status = await readTailscaleStatus();
      magicDns = status.magicDns;
    } catch (err) {
      console.error(err.message);
      process.exit(1);
    }
    if (!magicDns) {
      console.error('Could not find the MagicDNS name for this machine.');
      process.exit(1);
    }
  }
  const { code, expiresAt } = createPairing(store);
  const url = tailscaleHttpsUrl(magicDns, port);
  const { name } = store.getEnvironment();
  const link = buildPairLink({ url, code, name });
  if (json) {
    console.log(JSON.stringify({ url, link, code, name, expiresAt, qr: await qrRows(link) }));
    return;
  }
  const qrcode = (await import('qrcode-terminal')).default;
  await new Promise((resolve) => {
    qrcode.generate(link, { small: true }, (qr) => {
      process.stdout.write(`${qr}\n`);
      resolve();
    });
  });
  process.stdout.write(`${link}\n`);
  process.stdout.write(`Pairing code expires in ${Math.round(PAIRING_TTL_MS / 60000)} minutes.\n`);
}

function devices({ json = false } = {}) {
  const store = openStore({ dir: resolveStateDir() });
  const list = store.listDevices();
  if (json) {
    const pairing = store.readPairing();
    console.log(JSON.stringify({
      devices: list.map(({ id, name, createdAt }) => ({ id, name, createdAt })),
      pairing: pairing && {
        expiresAt: pairing.expiresAt,
        locked: pairing.tries >= PAIRING_MAX_TRIES,
      },
    }));
    return;
  }
  if (list.length === 0) {
    console.log('No paired devices.');
    return;
  }
  for (const device of list) {
    const when = new Date(device.createdAt).toISOString();
    console.log(`${device.id}  ${device.name}  ${when}`);
  }
}

function revoke(id) {
  if (!id) {
    console.error('Usage: node bridge.mjs revoke <device id>');
    process.exit(1);
  }
  const store = openStore({ dir: resolveStateDir() });
  if (!store.removeDevice(id)) {
    console.error(`No paired device ${id}.`);
    process.exit(1);
  }
  console.log(`Revoked ${id}.`);
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'serve') {
    const unknown = args.filter((arg) => arg !== '--tailscale');
    if (unknown.length > 0) {
      console.error('Usage: node bridge.mjs serve [--tailscale]');
      process.exit(1);
    }
    await serve({ tailscale: args.includes('--tailscale') });
    return;
  }
  if (command === 'pair') {
    if (args.length > 1 || (args.length === 1 && !['--json', '--cancel'].includes(args[0]))) {
      console.error('Usage: node bridge.mjs pair [--json | --cancel]');
      process.exit(1);
    }
    if (args[0] === '--cancel') cancelPairing();
    else await pair({ json: args[0] === '--json' });
    return;
  }
  if (command === 'devices') {
    if (args.length > 1 || (args.length === 1 && args[0] !== '--json')) {
      console.error('Usage: node bridge.mjs devices [--json]');
      process.exit(1);
    }
    devices({ json: args[0] === '--json' });
    return;
  }
  if (command === 'revoke') {
    revoke(args[0]);
    return;
  }
  console.error('Usage: node bridge.mjs serve [--tailscale] | pair [--json | --cancel] | devices [--json] | revoke <id>');
  process.exit(1);
}

// The installed path is a link to the clone, so compare real paths.
if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
