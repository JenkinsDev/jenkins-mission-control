import { spawn } from 'node:child_process';

export class TailscaleError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'TailscaleError';
    this.code = code;
  }
}

const STATUS_TIMEOUT_MS = 3500;
const SERVE_TIMEOUT_MS = 10000;
const MAX_OUTPUT = 1024 * 1024;

export function defaultTailscaleRunner(args, { timeoutMs = SERVE_TIMEOUT_MS } = {}) {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    let child;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      try {
        child?.kill('SIGKILL');
      } catch {
        // The process is already gone.
      }
      finish({ code: -1, stdout, stderr, timedOut: true });
    }, timeoutMs);
    timer.unref?.();
    try {
      child = spawn('tailscale', args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch {
      finish({ code: -1, stdout: '', stderr: '', spawnError: true });
      return;
    }
    child.stdout.on('data', (chunk) => {
      if (stdout.length < MAX_OUTPUT) stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      if (stderr.length < MAX_OUTPUT) stderr += chunk.toString('utf8');
    });
    child.on('error', () => finish({ code: -1, stdout, stderr, spawnError: true }));
    child.on('close', (code) => finish({ code: code ?? -1, stdout, stderr }));
  });
}

async function run(runner, args, opts) {
  const result = await runner(args, opts);
  if (typeof result === 'number') {
    return { code: result, stdout: '', stderr: '' };
  }
  return {
    code: result?.code ?? result?.status ?? 0,
    stdout: String(result?.stdout ?? ''),
    stderr: String(result?.stderr ?? ''),
  };
}

function stderrDiagnostic(stderr) {
  if (!stderr || !stderr.trim()) return 'unknown';
  if (/handler does not exist/i.test(stderr)) return 'no-existing-handler';
  if (/not logged in|logged out|needs? login/i.test(stderr)) return 'not-logged-in';
  if (
    /doesn't appear to be running|tailscaled\.service not running|tailscale is stopped|failed to connect to local tailscale/i.test(
      stderr,
    )
  ) {
    return 'not-running';
  }
  if (/permission denied|access denied|must be root|operation not permitted/i.test(stderr)) {
    return 'permission-denied';
  }
  if (/doesn't support connecting to remote destinations/i.test(stderr)) {
    return 'unsupported-target';
  }
  return 'unknown';
}

export function parseTailscaleStatus(raw) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new TailscaleError('status-parse', 'Tailscale status was not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new TailscaleError('status-parse', 'Tailscale status was not a JSON object.');
  }
  const self = parsed.Self && typeof parsed.Self === 'object' ? parsed.Self : {};
  let magicDns = null;
  if (typeof self.DNSName === 'string') {
    const name = self.DNSName.trim().replace(/\.$/, '');
    if (name) magicDns = name;
  }
  let login = null;
  if (typeof self.LoginName === 'string' && self.LoginName.trim()) {
    login = self.LoginName.trim();
  } else if (self.UserID != null && parsed.User && typeof parsed.User === 'object') {
    const user = parsed.User[String(self.UserID)] ?? parsed.User[self.UserID];
    if (user && typeof user.LoginName === 'string' && user.LoginName.trim()) {
      login = user.LoginName.trim();
    }
  }
  const running =
    parsed.BackendState === undefined ? null : parsed.BackendState === 'Running';
  const capMap = self.CapMap;
  const httpsServe =
    capMap && typeof capMap === 'object' && !Array.isArray(capMap)
      ? Object.hasOwn(capMap, 'https')
      : null;
  return { running, magicDns, login, httpsServe };
}

export async function readTailscaleStatus({ runner = defaultTailscaleRunner } = {}) {
  let result;
  try {
    result = await run(runner, ['status', '--json'], { timeoutMs: STATUS_TIMEOUT_MS });
  } catch {
    throw new TailscaleError('tailscale-missing', 'Could not run the tailscale command.');
  }
  if (result.code !== 0) {
    const diagnostic = stderrDiagnostic(result.stderr);
    throw new TailscaleError(
      'tailscale-status',
      `Could not read Tailscale status (${diagnostic}).`,
    );
  }
  return parseTailscaleStatus(result.stdout);
}

export function tailscaleHttpsUrl(magicDns, port) {
  const host = String(magicDns).replace(/\.$/, '');
  return port === 443 ? `https://${host}` : `https://${host}:${port}`;
}

function isOurProxy(proxy, localPort) {
  if (typeof proxy !== 'string') return false;
  const value = proxy.trim();
  if (!value) return false;
  if (String(localPort) === value) return true;
  const url = value.replace(/^https?:\/\//i, '').replace(/\/$/, '');
  return (
    url === `127.0.0.1:${localPort}` ||
    url === `localhost:${localPort}` ||
    url === `[::1]:${localPort}`
  );
}

// Classifies who holds the root of the Serve HTTPS port: none, ours, or
// another handler that must be left alone.
export function inspectServePort(raw, { servePort, localPort }) {
  let parsed;
  const text = String(raw ?? '').trim();
  if (!text || text === 'null') return 'none';
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new TailscaleError('serve-status-parse', 'Tailscale Serve status was not valid JSON.');
  }
  if (parsed === null) return 'none';
  if (!parsed || typeof parsed !== 'object') {
    throw new TailscaleError('serve-status-parse', 'Tailscale Serve status was not a JSON object.');
  }
  const configs = [parsed];
  for (const group of [parsed.Services, parsed.Foreground]) {
    if (group && typeof group === 'object' && !Array.isArray(group)) {
      for (const value of Object.values(group)) {
        if (value && typeof value === 'object') configs.push(value);
      }
    }
  }
  let found = false;
  let ours = false;
  for (const config of configs) {
    const tcp = config.TCP;
    if (tcp && typeof tcp === 'object' && Object.hasOwn(tcp, String(servePort))) {
      const entry = tcp[String(servePort)];
      if (!entry || typeof entry !== 'object' || entry.HTTPS !== true) {
        return 'other';
      }
    }
    const web = config.Web;
    if (!web || typeof web !== 'object') continue;
    for (const [hostPort, site] of Object.entries(web)) {
      if (!site || typeof site !== 'object') continue;
      const separator = hostPort.lastIndexOf(':');
      if (separator === -1) continue;
      if (Number(hostPort.slice(separator + 1)) !== Number(servePort)) continue;
      const handlers = site.Handlers;
      if (!handlers || typeof handlers !== 'object') continue;
      const entries = Object.entries(handlers);
      if (entries.length === 0) continue;
      for (const [mount, handler] of entries) {
        found = true;
        if (
          mount === '/' &&
          handler &&
          typeof handler === 'object' &&
          isOurProxy(handler.Proxy, localPort)
        ) {
          ours = true;
        } else {
          return 'other';
        }
      }
    }
  }
  if (!found) return 'none';
  return ours ? 'ours' : 'other';
}

export async function ensureTailscaleServe({
  port,
  servePort = port,
  localPort = port,
  status,
  magicDns,
  runner = defaultTailscaleRunner,
  log = () => {},
}) {
  if (status.httpsServe === false) {
    throw new TailscaleError(
      'https-off',
      'Tailscale Serve needs HTTPS enabled on the tailnet. Enable HTTPS certificates in the Tailscale admin console.',
    );
  }
  if (status.running === false) {
    throw new TailscaleError('not-running', 'Tailscale is not running.');
  }
  let serveStatus;
  try {
    serveStatus = await run(runner, ['serve', 'status', '--json'], {
      timeoutMs: SERVE_TIMEOUT_MS,
    });
  } catch {
    throw new TailscaleError('serve-status', 'Could not read Tailscale Serve status.');
  }
  if (serveStatus.code !== 0) {
    throw new TailscaleError(
      'serve-status',
      `Could not read Tailscale Serve status (${stderrDiagnostic(serveStatus.stderr)}).`,
    );
  }
  const holder = inspectServePort(serveStatus.stdout, { servePort, localPort });
  if (holder === 'other') {
    throw new TailscaleError(
      'port-in-use',
      `Port ${servePort} is already being served by something else.`,
    );
  }
  const url = tailscaleHttpsUrl(magicDns, servePort);
  if (holder === 'ours') {
    log(`${new Date().toISOString()} tailscale.serve already`);
    return { url, already: true };
  }
  let result;
  try {
    result = await run(
      runner,
      ['serve', '--bg', `--https=${servePort}`, `http://127.0.0.1:${localPort}`],
      { timeoutMs: SERVE_TIMEOUT_MS },
    );
  } catch {
    throw new TailscaleError('serve-failed', 'Could not run tailscale serve.');
  }
  if (result.code !== 0) {
    throw new TailscaleError(
      'serve-failed',
      `tailscale serve failed (${stderrDiagnostic(result.stderr)}).`,
    );
  }
  return { url, already: false };
}

export async function setupServe({
  ports,
  status,
  magicDns,
  ensure = ensureTailscaleServe,
  log = () => {},
}) {
  if (!magicDns) {
    const message = 'Tailscale has no MagicDNS name for this machine.';
    log(message);
    return ports.map(({ servePort }) => ({ servePort, ok: false, error: message }));
  }
  const results = [];
  for (const { servePort, localPort } of ports) {
    try {
      const result = await ensure({
        port: localPort,
        servePort,
        localPort,
        status,
        magicDns,
      });
      const state = result?.already ? 'already' : 'ok';
      log(`${new Date().toISOString()} tailscale.serve ${servePort} ${state}`);
      results.push({ servePort, ok: true, url: result?.url });
    } catch (err) {
      const message = err?.message ?? String(err);
      const hint = /access denied|permission|not allowed/i.test(message)
        ? ' On Linux run once: sudo tailscale set --operator=$USER'
        : '';
      log(`${new Date().toISOString()} tailscale.serve ${servePort} failed: ${message}${hint}`);
      results.push({ servePort, ok: false, error: message });
    }
  }
  return results;
}

export function buildPairLink({ url, code, name }) {
  return (
    'missioncontrol://pair' +
    `?url=${encodeURIComponent(String(url))}` +
    `&code=${encodeURIComponent(String(code))}` +
    `&name=${encodeURIComponent(String(name))}`
  );
}
