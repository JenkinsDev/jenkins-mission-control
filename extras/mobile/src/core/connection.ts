import { createClient, RpcError } from "./client.ts";
import type { Client, ClientClose, SocketFactory, SocketLike } from "./client.ts";
import { systemClock } from "./clock.ts";
import type { Clock } from "./clock.ts";
import type {
  EnvironmentInfo,
  HelloResult,
  SpaceCreateParams,
  SpaceCreateResult,
  State,
} from "./protocol.ts";
import type { Storage } from "./storage.ts";

export type ConnectionStatus = "connecting" | "online" | "offline" | "unauthorised";

export interface ConnectionSnapshot {
  status: ConnectionStatus;
  epoch: number;
  environment: EnvironmentInfo;
  features: string[];
  state: State | null;
  seenAt: number | null;
  error: string | null;
}

export interface ConnectionOptions {
  environment: { id: string; name: string; url: string };
  token: string;
  socketFactory: SocketFactory;
  clock?: Clock;
  random?: () => number;
  app?: string;
  requestTimeoutMs?: number;
  storage?: Storage;
}

export interface ConnectionHandle {
  readonly id: string;
  getSnapshot(): ConnectionSnapshot;
  subscribe(listener: () => void): () => void;
  request<T = unknown>(
    method: string,
    params?: unknown,
    options?: { timeoutMs?: number },
  ): Promise<T>;
  onEvent(listener: (event: string, data: unknown) => void): () => void;
  onBinary(listener: (stream: number, bytes: Uint8Array) => void): () => void;
}

export interface Connection extends ConnectionHandle {
  readonly url: string;
  start(): void;
  stop(): void;
  resume(): void;
  setToken(token: string): void;
  setName(name: string): void;
  dispose(): void;
}

export const AGENT_REQUEST_TIMEOUT_MS = 90_000;
export const CONNECTION_STATE_WRITE_MS = 5_000;

export function connectionStateKey(id: string): string {
  return `mc.state.${id}`;
}

export function connectionHasFeature(
  connection: Pick<ConnectionHandle, "getSnapshot"> | null,
  feature: string,
): boolean {
  return connection?.getSnapshot().features.includes(feature) ?? false;
}

/** Hello lists this when the bridge can make a space. */
export const SPACE_CREATE_FEATURE = "space.create";

export function createSpace(
  connection: Pick<ConnectionHandle, "request">,
  params: SpaceCreateParams,
): Promise<SpaceCreateResult> {
  return connection.request<SpaceCreateResult>("space.create", params);
}

export function clearConnectionState(storage: Storage, id: string): void {
  storage.removeItem(connectionStateKey(id));
}

const LONG_REQUEST_METHODS = new Set(["agent.send", "agent.start"]);

const BASE_BACKOFF_MS = 250;
const MAX_BACKOFF_MS = 30_000;
const STABLE_RESET_MS = 30_000;
const RESUME_REPLACEMENT_MS = 150;
const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;

function isAuthStatus(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const value = err as { status?: unknown; code?: unknown };
  return (
    value.status === 401 ||
    value.status === 403 ||
    value.code === 401 ||
    value.code === 403 ||
    value.code === "unauthorised" ||
    value.code === "unauthorized"
  );
}

function isClientAuthError(err: unknown): boolean {
  if (isAuthStatus(err)) return true;
  return err instanceof RpcError && err.code === "unauthorised";
}

function isAuthClose(code: number | undefined, reason?: string): boolean {
  if (code === 4401 || code === 4403) return true;
  return typeof reason === "string" && /\b(401|403|unauthori[sz]ed|forbidden)\b/i.test(reason);
}

function retryDelay(failures: number, random: () => number): number {
  const step = Math.max(0, failures - 1);
  const base = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** step);
  const jittered = base * (0.75 + 0.5 * random());
  return Math.max(1, Math.min(MAX_BACKOFF_MS, Math.round(jittered)));
}

interface Attempt {
  kind: "connect" | "replacement";
  client: Client | null;
  timer: unknown;
  cancelled: boolean;
}

/** The bridge's socket address. Machines are saved by their https address. */
export function socketUrl(url: string): string {
  const base = url.trim().replace(/\/+$/, "").replace(/^http/i, "ws");
  return base.endsWith("/ws") ? base : `${base}/ws`;
}

export function createConnection(options: ConnectionOptions): Connection {
  const clock = options.clock ?? systemClock;
  const random = options.random ?? Math.random;
  const socketFactory = options.socketFactory;
  const app = options.app ?? "mission-control";
  const timeoutMs = options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;

  let token = options.token;
  let desired = true;
  let savedState: State | null = null;
  let savedSeenAt: number | null = null;
  if (options.storage) {
    try {
      const raw = options.storage.getItem(connectionStateKey(options.environment.id));
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          const value = parsed as { state?: unknown; seenAt?: unknown };
          if (value.state && typeof value.state === "object") savedState = value.state as State;
          if (typeof value.seenAt === "number" && Number.isFinite(value.seenAt)) {
            savedSeenAt = value.seenAt;
          }
        }
      }
    } catch {
      // Ignore a corrupt saved state.
    }
  }
  let snapshot: ConnectionSnapshot = {
    status: "connecting",
    epoch: 0,
    environment: { id: options.environment.id, name: options.environment.name },
    features: [],
    state: savedState,
    seenAt: savedSeenAt,
    error: null,
  };

  const listeners = new Set<() => void>();
  const eventListeners = new Set<(event: string, data: unknown) => void>();
  const binaryListeners = new Set<(stream: number, bytes: Uint8Array) => void>();

  let active: Client | null = null;
  let connectAttempt: Attempt | null = null;
  let replacementAttempt: Attempt | null = null;
  let failures = 0;
  let retryTimer: unknown = null;
  let stableTimer: unknown = null;

  let probing = false;
  let raceDone = false;
  let oldProbePending = false;
  let replacementFailed = false;
  let probeTimer: unknown = null;

  let persistTimer: unknown = null;
  let lastPersistAt: number | null = null;
  let persistDirty = false;

  function update(patch: Partial<ConnectionSnapshot>): void {
    snapshot = { ...snapshot, ...patch };
    for (const listener of [...listeners]) listener();
  }

  function writePersisted(): void {
    persistTimer = null;
    persistDirty = false;
    if (!options.storage) return;
    lastPersistAt = clock.now();
    try {
      options.storage.setItem(
        connectionStateKey(options.environment.id),
        JSON.stringify({ state: snapshot.state, seenAt: snapshot.seenAt }),
      );
    } catch {
      // Storage errors must not break the connection.
    }
  }

  function schedulePersist(): void {
    if (!options.storage) return;
    persistDirty = true;
    const now = clock.now();
    if (lastPersistAt === null || now - lastPersistAt >= CONNECTION_STATE_WRITE_MS) {
      if (persistTimer !== null) {
        clock.clearTimeout(persistTimer);
        persistTimer = null;
      }
      writePersisted();
      return;
    }
    if (persistTimer === null) {
      persistTimer = clock.setTimeout(() => {
        persistTimer = null;
        if (persistDirty) writePersisted();
      }, CONNECTION_STATE_WRITE_MS - (now - lastPersistAt));
    }
  }

  function clearPersistTimer(): void {
    if (persistTimer !== null) {
      clock.clearTimeout(persistTimer);
      persistTimer = null;
    }
  }

  function clearRetryTimer(): void {
    if (retryTimer !== null) {
      clock.clearTimeout(retryTimer);
      retryTimer = null;
    }
  }

  function clearStableTimer(): void {
    if (stableTimer !== null) {
      clock.clearTimeout(stableTimer);
      stableTimer = null;
    }
  }

  function clearProbeTimer(): void {
    if (probeTimer !== null) {
      clock.clearTimeout(probeTimer);
      probeTimer = null;
    }
  }

  function cancelAttempt(attempt: Attempt | null): void {
    if (!attempt) return;
    attempt.cancelled = true;
    clock.clearTimeout(attempt.timer);
    if (attempt.client) {
      const client = attempt.client;
      attempt.client = null;
      client.close();
    }
    if (connectAttempt === attempt) connectAttempt = null;
    if (replacementAttempt === attempt) replacementAttempt = null;
  }

  function setUnauthorised(error?: unknown): void {
    clearRetryTimer();
    clearStableTimer();
    clearProbeTimer();
    probing = false;
    raceDone = false;
    oldProbePending = false;
    replacementFailed = false;
    cancelAttempt(connectAttempt);
    cancelAttempt(replacementAttempt);
    const old = active;
    active = null;
    if (old) old.close();
    const message =
      error instanceof Error
        ? error.message
        : typeof error === "string"
          ? error
          : "Unauthorised";
    update({ status: "unauthorised", error: message });
  }

  function scheduleRetry(): void {
    clearRetryTimer();
    const delay = retryDelay(failures, random);
    retryTimer = clock.setTimeout(() => {
      retryTimer = null;
      if (!desired || snapshot.status !== "offline") return;
      update({ status: "connecting", error: null });
      beginAttempt("connect");
    }, delay);
  }

  function finishResumeFailure(): void {
    if (!probing) return;
    probing = false;
    raceDone = false;
    oldProbePending = false;
    replacementFailed = false;
    clearProbeTimer();
    cancelAttempt(replacementAttempt);
    const old = active;
    active = null;
    if (old) old.close();
    clearStableTimer();
    failures += 1;
    update({ status: "offline", error: "Connection lost" });
    scheduleRetry();
  }

  function adoptClient(client: Client, hello: HelloResult | null): void {
    active = client;
    const environment: EnvironmentInfo = {
      ...snapshot.environment,
      ...(hello?.environment ?? {}),
      id: options.environment.id,
      name: snapshot.environment.name || hello?.environment?.name || options.environment.name,
    };
    const features = Array.isArray(hello?.features) ? [...hello.features] : [];
    update({
      status: "online",
      epoch: snapshot.epoch + 1,
      environment,
      features,
      seenAt: clock.now(),
      error: null,
    });

    client.onEvent((event, data) => {
      if (active !== client) return;
      if (event === "state" && data && typeof data === "object") {
        update({ state: data as State, seenAt: client.lastFrameAt() });
        schedulePersist();
      }
      for (const listener of [...eventListeners]) listener(event, data);
    });
    client.onBinary((stream, bytes) => {
      if (active !== client) return;
      for (const listener of [...binaryListeners]) listener(stream, bytes);
    });
    client.onClose((info) => {
      if (active !== client) return;
      handleActiveClose(client, info);
    });

    client.request<State>("state.subscribe").then(
      (state) => {
        if (active !== client) return;
        if (state && typeof state === "object") {
          update({ state, seenAt: client.lastFrameAt() });
          schedulePersist();
        }
      },
      () => {
        // The socket close handler owns reconnect.
      },
    );

    clearStableTimer();
    stableTimer = clock.setTimeout(() => {
      stableTimer = null;
      if (active === client) failures = 0;
    }, STABLE_RESET_MS);
  }

  function startReplacement(): void {
    if (!probing || raceDone || replacementAttempt || replacementFailed) return;
    beginAttempt("replacement");
  }

  function onOldProbeResult(probeClient: Client, ok: boolean, err: unknown): void {
    if (!probing || raceDone) return;
    oldProbePending = false;
    if (ok) {
      if (active !== probeClient) return;
      raceDone = true;
      probing = false;
      replacementFailed = false;
      clearProbeTimer();
      cancelAttempt(replacementAttempt);
      return;
    }
    if (active !== probeClient) {
      if (replacementFailed) finishResumeFailure();
      return;
    }
    if (isClientAuthError(err)) {
      setUnauthorised(err);
      return;
    }
    if (replacementFailed) {
      finishResumeFailure();
      return;
    }
    startReplacement();
  }

  function handleActiveClose(client: Client, info: ClientClose): void {
    if (active !== client) return;
    active = null;
    if (isAuthClose(info.code, info.reason)) {
      setUnauthorised(new RpcError("unavailable", info.reason || "Unauthorised"));
      return;
    }
    clearStableTimer();
    if (probing) {
      if (replacementAttempt) return;
      if (replacementFailed) finishResumeFailure();
      else startReplacement();
      return;
    }
    failures += 1;
    update({
      status: "offline",
      error: info.reason || "Connection closed",
      seenAt: client.lastFrameAt(),
    });
    schedulePersist();
    scheduleRetry();
  }

  function onAttemptFailed(attempt: Attempt, err: unknown, closeCode?: number): void {
    if (attempt.cancelled) return;
    attempt.cancelled = true;
    clock.clearTimeout(attempt.timer);
    if (attempt.client) {
      const client = attempt.client;
      attempt.client = null;
      client.close();
    }
    if (connectAttempt === attempt) connectAttempt = null;
    if (replacementAttempt === attempt) replacementAttempt = null;

    if (isAuthClose(closeCode, err instanceof Error ? err.message : undefined) || isClientAuthError(err)) {
      setUnauthorised(err);
      return;
    }

    if (attempt.kind === "connect") {
      const message = err instanceof Error ? err.message : "Connection failed";
      failures += 1;
      update({ status: "offline", error: message });
      scheduleRetry();
      return;
    }

    // A replacement socket failed while the resume probe is still out.
    replacementFailed = true;
    if (!oldProbePending || active === null) finishResumeFailure();
  }

  function succeedAttempt(attempt: Attempt, client: Client, hello: HelloResult): void {
    if (attempt.cancelled) {
      client.close();
      return;
    }
    attempt.cancelled = true;
    clock.clearTimeout(attempt.timer);
    if (connectAttempt === attempt) connectAttempt = null;
    if (replacementAttempt === attempt) replacementAttempt = null;

    if (attempt.kind === "connect") {
      const previous = active;
      active = null;
      if (previous) previous.close();
      adoptClient(client, hello);
      return;
    }

    if (!probing || raceDone) {
      client.close();
      return;
    }
    raceDone = true;
    probing = false;
    oldProbePending = false;
    replacementFailed = false;
    clearProbeTimer();
    const old = active;
    adoptClient(client, hello);
    if (old) old.close();
  }

  function beginAttempt(kind: "connect" | "replacement"): void {
    const attempt: Attempt = {
      kind,
      client: null,
      timer: null,
      cancelled: false,
    };
    if (kind === "connect") {
      cancelAttempt(connectAttempt);
      connectAttempt = attempt;
    } else {
      cancelAttempt(replacementAttempt);
      replacementAttempt = attempt;
    }

    attempt.timer = clock.setTimeout(() => {
      if (attempt.cancelled) return;
      onAttemptFailed(attempt, new RpcError("unavailable", "Connection timed out"));
    }, timeoutMs);

    let result: ReturnType<SocketFactory>;
    try {
      result = socketFactory(socketUrl(options.environment.url), {
        Authorization: `Bearer ${token}`,
      });
    } catch (err) {
      onAttemptFailed(attempt, err);
      return;
    }

    if (typeof (result as Promise<SocketLike>).then === "function") {
      (result as Promise<SocketLike>).then(
        (socket) => attachSocket(attempt, socket),
        (err) => onAttemptFailed(attempt, err),
      );
    } else {
      attachSocket(attempt, result as SocketLike);
    }
  }

  function attachSocket(attempt: Attempt, socket: SocketLike): void {
    if (attempt.cancelled || !desired) {
      clock.clearTimeout(attempt.timer);
      try {
        socket.close();
      } catch {
        // Already closed.
      }
      if (connectAttempt === attempt) connectAttempt = null;
      if (replacementAttempt === attempt) replacementAttempt = null;
      return;
    }
    const client = createClient({ socket, clock, timeoutMs });
    attempt.client = client;
    client.onClose((info) => {
      onAttemptFailed(
        attempt,
        new RpcError("unavailable", info.reason || "Connection closed"),
        info.code,
      );
    });
    client.onOpen(() => {
      if (attempt.cancelled) return;
      client.request<HelloResult>("hello", { app }).then(
        (hello) => {
          if (attempt.cancelled) {
            client.close();
            return;
          }
          succeedAttempt(attempt, client, hello);
        },
        (err) => onAttemptFailed(attempt, err),
      );
    });
  }

  function connectNow(): void {
    clearRetryTimer();
    beginAttempt("connect");
  }

  function start(): void {
    if (desired) return;
    desired = true;
    failures = 0;
    probing = false;
    raceDone = false;
    oldProbePending = false;
    replacementFailed = false;
    update({ status: "connecting", error: null });
    connectNow();
  }

  function stop(): void {
    if (!desired && snapshot.status === "offline") return;
    desired = false;
    clearRetryTimer();
    clearStableTimer();
    clearProbeTimer();
    probing = false;
    raceDone = false;
    oldProbePending = false;
    replacementFailed = false;
    cancelAttempt(connectAttempt);
    cancelAttempt(replacementAttempt);
    const old = active;
    active = null;
    if (old) old.close();
    update({ status: "offline", error: null });
  }

  function dispose(): void {
    stop();
    clearPersistTimer();
    listeners.clear();
    eventListeners.clear();
    binaryListeners.clear();
  }

  function resume(): void {
    if (!desired) return;
    if (snapshot.status === "unauthorised") return;

    if (active && snapshot.status === "online") {
      if (probing) return;
      probing = true;
      raceDone = false;
      oldProbePending = true;
      replacementFailed = false;
      const probeClient = active;
      clearProbeTimer();
      probeTimer = clock.setTimeout(() => {
        probeTimer = null;
        if (probing && !raceDone) startReplacement();
      }, RESUME_REPLACEMENT_MS);
      probeClient.request<HelloResult>("hello", { app }).then(
        () => onOldProbeResult(probeClient, true, null),
        (err) => onOldProbeResult(probeClient, false, err),
      );
      return;
    }

    if (snapshot.status === "offline") {
      clearRetryTimer();
      update({ status: "connecting", error: null });
      connectNow();
    }
  }

  function setToken(next: string): void {
    if (next === token) return;
    token = next;
    if (snapshot.status === "unauthorised") {
      desired = true;
      failures = 0;
      update({ status: "connecting", error: null });
      connectNow();
    }
  }

  function setName(name: string): void {
    if (snapshot.environment.name === name) return;
    update({ environment: { ...snapshot.environment, name } });
  }

  function request<T = unknown>(
    method: string,
    params?: unknown,
    requestOptions?: { timeoutMs?: number },
  ): Promise<T> {
    if (!active) {
      const message =
        snapshot.status === "unauthorised" ? "Unauthorised" : "Not connected";
      return Promise.reject(new RpcError("unavailable", message));
    }
    let options = requestOptions;
    if ((!options || options.timeoutMs === undefined) && LONG_REQUEST_METHODS.has(method)) {
      options = { ...options, timeoutMs: AGENT_REQUEST_TIMEOUT_MS };
    }
    return active.request<T>(method, params, options);
  }

  function addEventListener(listener: (event: string, data: unknown) => void): () => void {
    eventListeners.add(listener);
    return () => {
      eventListeners.delete(listener);
    };
  }

  function addBinaryListener(listener: (stream: number, bytes: Uint8Array) => void): () => void {
    binaryListeners.add(listener);
    return () => {
      binaryListeners.delete(listener);
    };
  }

  // Connect straight away; stop() disconnects and start() connects again.
  connectNow();

  return {
    id: options.environment.id,
    url: options.environment.url,
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    request,
    onEvent: addEventListener,
    onBinary: addBinaryListener,
    start,
    stop,
    resume,
    setToken,
    setName,
    dispose,
  };
}
