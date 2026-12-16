import { bytesToBase64, utf8Encode } from './bytes';

export type BridgeStatus = 'disconnected' | 'connecting' | 'online' | 'error';

export interface BridgeTerminal {
  address: string;
  name?: string;
  title?: string;
  program?: string | null;
  template?: string | null;
  cwd?: string | null;
  status?: string | null;
}

interface PendingRequest {
  resolve(value: unknown): void;
  reject(error: Error): void;
}

interface BridgeCallbacks {
  onStatus(status: BridgeStatus, detail: string): void;
  onTerminals(terminals: BridgeTerminal[]): void;
  onOpenTerminal(address: string | null): void;
  onGrid(cols: number, rows: number): void;
  onOutput(bytes: Uint8Array): void;
  onLog(line: string): void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function parseTerminal(value: unknown): BridgeTerminal | null {
  if (!isRecord(value) || typeof value.address !== 'string') return null;
  return {
    address: value.address,
    name: optionalString(value.name),
    title: optionalString(value.title),
    program: optionalString(value.program) ?? null,
    template: optionalString(value.template) ?? null,
    cwd: optionalString(value.cwd) ?? null,
    status: optionalString(value.status) ?? null,
  };
}

function parseTerminals(state: unknown): BridgeTerminal[] | null {
  if (!isRecord(state) || !Array.isArray(state.terminals)) return null;
  const terminals: BridgeTerminal[] = [];
  for (const item of state.terminals) {
    const terminal = parseTerminal(item);
    if (terminal) terminals.push(terminal);
  }
  return terminals;
}

export function bridgeSocketUrl(input: string): string {
  let url = input.trim();
  if (!url) throw new Error('URL is empty');
  if (/^https?:\/\//i.test(url)) url = url.replace(/^http/i, 'ws');
  else if (!/^wss?:\/\//i.test(url)) url = 'wss://' + url;
  const slash = url.indexOf('/', url.indexOf('://') + 3);
  if (slash === -1) return url + '/ws';
  if (url.slice(slash) === '/') return url + 'ws';
  return url;
}

export class BridgeClient {
  private ws: WebSocket | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingRequest>();
  private stream: number | undefined;
  private terminalAddress: string | undefined;
  private opening = false;
  private cols = 80;
  private rows = 24;
  private closing = false;

  constructor(private readonly callbacks: BridgeCallbacks) {}

  connect(rawUrl: string, rawToken: string): void {
    this.close();
    this.resetSession();
    let socketUrl: string;
    try {
      socketUrl = bridgeSocketUrl(rawUrl);
    } catch (error) {
      this.callbacks.onStatus('error', (error as Error).message);
      return;
    }
    const token = rawToken.trim();
    this.closing = false;
    this.callbacks.onStatus('connecting', socketUrl);
    this.callbacks.onLog(`bridge connect ${socketUrl}`);

    let ws: WebSocket;
    try {
      const NativeWebSocket = WebSocket as unknown as new (
        url: string,
        protocols: string[] | undefined,
        options: { headers: Record<string, string> },
      ) => WebSocket;
      ws = new NativeWebSocket(socketUrl, undefined, {
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (error) {
      this.callbacks.onStatus('error', (error as Error).message);
      return;
    }
    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    ws.onopen = () => {
      if (ws !== this.ws) return;
      this.callbacks.onLog('socket open');
      this.handshake(ws).catch((error: Error) => {
        if (ws !== this.ws) return;
        this.fail(`handshake: ${error.message}`);
      });
    };
    ws.onmessage = (event) => {
      if (ws !== this.ws) return;
      this.handleMessage(event.data);
    };
    ws.onerror = () => {
      if (ws !== this.ws) return;
      this.callbacks.onLog('socket error');
    };
    ws.onclose = (event) => {
      if (ws !== this.ws) return;
      const reason = [event.code, event.reason].filter(Boolean).join(' ');
      this.ws = null;
      this.resetSession();
      this.rejectPending(new Error('connection closed'));
      if (!this.closing) {
        this.callbacks.onLog(`socket closed ${reason}`.trim());
        this.callbacks.onStatus('error', `closed ${reason}`.trim());
      }
    };
  }

  close(): void {
    const ws = this.ws;
    if (!ws) return;
    this.closing = true;
    if (ws.readyState === WebSocket.OPEN && this.stream !== undefined) {
      ws.send(
        JSON.stringify({
          id: this.nextId++,
          method: 'terminal.close',
          params: { stream: this.stream },
        }),
      );
    }
    ws.close();
    this.ws = null;
    this.resetSession();
    this.rejectPending(new Error('closed'));
    this.callbacks.onStatus('disconnected', 'closed');
  }

  openTerminal(address: string): void {
    void this.openTerminalAsync(address);
  }

  sendInput(data: string): boolean {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN || this.stream === undefined) return false;
    const bytes = utf8Encode(data);
    this.request('terminal.input', {
      stream: this.stream,
      data: bytesToBase64(bytes),
    }).catch((error: Error) => this.callbacks.onLog(`input failed ${error.message}`));
    return true;
  }

  setSize(cols: number, rows: number): void {
    if (cols <= 0 || rows <= 0) return;
    this.cols = cols;
    this.rows = rows;
    if (this.stream !== undefined && this.ws?.readyState === WebSocket.OPEN) {
      this.request('terminal.resize', { stream: this.stream, cols, rows }).catch(
        (error: Error) => this.callbacks.onLog(`resize failed ${error.message}`),
      );
    }
  }

  private resetSession(): void {
    this.stream = undefined;
    this.terminalAddress = undefined;
    this.opening = false;
    this.callbacks.onOpenTerminal(null);
    this.callbacks.onTerminals([]);
  }

  private async handshake(ws: WebSocket): Promise<void> {
    const hello = await this.request<unknown>('hello', { app: 'mission-control' });
    if (ws !== this.ws) return;
    const env = isRecord(hello) && isRecord(hello.environment) ? hello.environment : null;
    const envName = env ? optionalString(env.name) ?? '?' : '?';
    const features =
      isRecord(hello) && Array.isArray(hello.features)
        ? hello.features.filter((feature): feature is string => typeof feature === 'string')
        : [];
    this.callbacks.onLog(`hello ${envName} [${features.join(',')}]`);
    this.callbacks.onStatus('online', envName !== '?' ? `online: ${envName}` : 'online');
    const state = await this.request<unknown>('state.subscribe', {});
    if (ws !== this.ws) return;
    this.handleState(state);
  }

  private fail(detail: string): void {
    const ws = this.ws;
    this.ws = null;
    this.resetSession();
    this.rejectPending(new Error(detail));
    ws?.close();
    this.callbacks.onLog(detail);
    this.callbacks.onStatus('error', detail);
  }

  private request<T = unknown>(method: string, params: Record<string, unknown>): Promise<T> {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('not connected'));
    }
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: (value) => resolve(value as T), reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  private rejectPending(error: Error): void {
    for (const entry of this.pending.values()) entry.reject(error);
    this.pending.clear();
  }

  private handleState(state: unknown): void {
    const terminals = parseTerminals(state);
    if (terminals !== null) this.callbacks.onTerminals(terminals);
  }

  private async openTerminalAsync(address: string): Promise<void> {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      this.callbacks.onLog('open failed: not connected');
      return;
    }
    if (this.opening) return;
    this.opening = true;
    try {
      if (this.stream !== undefined) {
        const oldStream = this.stream;
        this.stream = undefined;
        this.terminalAddress = undefined;
        this.callbacks.onOpenTerminal(null);
        try {
          await this.request('terminal.close', { stream: oldStream });
        } catch {
          // The old stream may already be gone; open the tapped one anyway.
        }
        if (ws !== this.ws) return;
      }
      this.callbacks.onLog(`opening ${address}`);
      const result = await this.request<unknown>('terminal.open', {
        terminal: address,
        cols: this.cols,
        rows: this.rows,
        mode: 'control',
      });
      if (ws !== this.ws) return;
      if (
        !isRecord(result) ||
        typeof result.stream !== 'number' ||
        typeof result.cols !== 'number' ||
        typeof result.rows !== 'number'
      ) {
        throw new Error('bad terminal.open result');
      }
      this.stream = result.stream;
      this.terminalAddress = address;
      this.callbacks.onLog(`open stream ${result.stream} ${result.cols}x${result.rows}`);
      this.callbacks.onOpenTerminal(address);
      this.callbacks.onGrid(result.cols, result.rows);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.callbacks.onLog(`open failed ${message}`);
      this.callbacks.onStatus('error', `terminal.open: ${message}`);
      this.callbacks.onOpenTerminal(null);
    } finally {
      this.opening = false;
    }
  }

  private handleMessage(data: unknown): void {
    if (typeof data === 'string') {
      try {
        this.handleJson(JSON.parse(data) as unknown);
      } catch {
        this.callbacks.onLog('bad json frame');
      }
      return;
    }
    if (data instanceof ArrayBuffer) {
      this.handleBinary(new Uint8Array(data));
      return;
    }
    if (ArrayBuffer.isView(data)) {
      this.handleBinary(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
      return;
    }
    const blobLike = data as { arrayBuffer?: () => Promise<ArrayBuffer> } | null;
    if (blobLike?.arrayBuffer) {
      blobLike
        .arrayBuffer()
        .then((buffer) => {
          if (this.ws) this.handleBinary(new Uint8Array(buffer));
        })
        .catch(() => this.callbacks.onLog('bad binary frame'));
    }
  }

  private handleJson(message: unknown): void {
    if (!isRecord(message)) return;
    if (typeof message.id === 'number') {
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      if (isRecord(message.error)) {
        const code = optionalString(message.error.code) ?? 'error';
        const text = optionalString(message.error.message) ?? '';
        pending.reject(new Error(`${code}: ${text}`));
      } else {
        pending.resolve(message.result);
      }
      return;
    }
    if (typeof message.event === 'string') this.handleEvent(message.event, message.data);
  }

  private handleEvent(event: string, data: unknown): void {
    if (event === 'state') {
      this.handleState(data);
    } else if (event === 'terminal.size') {
      if (
        isRecord(data) &&
        data.stream === this.stream &&
        typeof data.cols === 'number' &&
        typeof data.rows === 'number'
      ) {
        this.callbacks.onGrid(data.cols, data.rows);
      }
    } else if (event === 'terminal.closed') {
      if (isRecord(data) && data.stream === this.stream) {
        const reason = optionalString(data.reason) ?? '';
        this.stream = undefined;
        this.terminalAddress = undefined;
        this.callbacks.onOpenTerminal(null);
        this.callbacks.onLog(`terminal closed ${reason}`.trim());
        this.callbacks.onStatus('online', `terminal closed: ${reason}`.trim());
      }
    }
  }

  private handleBinary(bytes: Uint8Array): void {
    if (bytes.length < 4) return;
    const stream =
      (bytes[0] | (bytes[1] << 8) | (bytes[2] << 16) | (bytes[3] << 24)) >>> 0;
    if (this.stream === undefined || stream !== this.stream) return;
    this.callbacks.onOutput(bytes.subarray(4));
  }
}
