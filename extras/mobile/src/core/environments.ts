import { systemClock } from "./clock.ts";
import type { Clock } from "./clock.ts";
import type { Storage } from "./storage.ts";

export interface EnvironmentRecord {
  id: string;
  name: string;
  url: string;
}

export interface EnvironmentsSnapshot {
  environments: EnvironmentRecord[];
}

export interface EnvironmentsOptions {
  storage: Storage;
  secrets: Storage;
  clock?: Clock;
  random?: () => number;
}

export interface AddEnvironmentInput {
  id?: string;
  name: string;
  url: string;
  token: string;
}

export interface EnvironmentsStore {
  getSnapshot(): EnvironmentsSnapshot;
  subscribe(listener: () => void): () => void;
  list(): EnvironmentRecord[];
  get(id: string): EnvironmentRecord | null;
  token(id: string): string | null;
  add(input: AddEnvironmentInput): EnvironmentRecord;
  rename(id: string, name: string): void;
  remove(id: string): void;
  setToken(id: string, token: string): void;
}

const LIST_KEY = "mc.environments";
const tokenKey = (id: string) => `mc.token.${id}`;

export function createEnvironments(options: EnvironmentsOptions): EnvironmentsStore {
  const { storage, secrets } = options;
  const clock = options.clock ?? systemClock;
  const random = options.random ?? Math.random;

  function load(): EnvironmentRecord[] {
    const raw = storage.getItem(LIST_KEY);
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const list: EnvironmentRecord[] = [];
      for (const entry of parsed) {
        if (!entry || typeof entry !== "object") continue;
        const value = entry as Record<string, unknown>;
        if (
          typeof value.id !== "string" ||
          typeof value.name !== "string" ||
          typeof value.url !== "string"
        ) {
          continue;
        }
        list.push({ id: value.id, name: value.name, url: value.url });
      }
      return list;
    } catch {
      return [];
    }
  }

  let environments = load();
  const listeners = new Set<() => void>();
  let snapshot: EnvironmentsSnapshot = { environments: environments.map((env) => ({ ...env })) };

  function save(): void {
    storage.setItem(LIST_KEY, JSON.stringify(environments));
  }

  function publish(): void {
    snapshot = { environments: environments.map((env) => ({ ...env })) };
    for (const listener of [...listeners]) listener();
  }

  function newId(): string {
    let id: string;
    do {
      const rand = Math.floor(random() * 0x100000000).toString(36);
      id = `env_${clock.now().toString(36)}_${rand}`;
    } while (environments.some((env) => env.id === id));
    return id;
  }

  function add(input: AddEnvironmentInput): EnvironmentRecord {
    const id = input.id ?? newId();
    const existing = environments.find((env) => env.id === id);
    if (existing) {
      const updated: EnvironmentRecord = { ...existing, url: input.url };
      environments = environments.map((env) => (env.id === id ? updated : env));
      save();
      secrets.setItem(tokenKey(id), input.token);
      publish();
      return { ...updated };
    }
    const record: EnvironmentRecord = { id, name: input.name, url: input.url };
    environments = [...environments, record];
    save();
    secrets.setItem(tokenKey(id), input.token);
    publish();
    return { ...record };
  }

  function rename(id: string, name: string): void {
    const index = environments.findIndex((env) => env.id === id);
    if (index < 0) return;
    environments = environments.map((env, i) => (i === index ? { ...env, name } : env));
    save();
    publish();
  }

  function remove(id: string): void {
    const before = environments.length;
    environments = environments.filter((env) => env.id !== id);
    if (environments.length === before) return;
    save();
    secrets.removeItem(tokenKey(id));
    publish();
  }

  function setToken(id: string, token: string): void {
    if (!environments.some((env) => env.id === id)) return;
    secrets.setItem(tokenKey(id), token);
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    list: () => environments.map((env) => ({ ...env })),
    get: (id) => {
      const found = environments.find((env) => env.id === id);
      return found ? { ...found } : null;
    },
    token: (id) => secrets.getItem(tokenKey(id)),
    add,
    rename,
    remove,
    setToken,
  };
}
