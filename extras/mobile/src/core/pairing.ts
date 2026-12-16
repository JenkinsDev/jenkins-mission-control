import type { EnvironmentInfo } from "./protocol.ts";

export interface PairLink {
  url: string;
  code: string;
  name: string | null;
}

export interface FetchInit {
  method: string;
  headers: Record<string, string>;
  body: string;
}

export interface FetchResponse {
  status: number;
  ok?: boolean;
  json(): Promise<unknown>;
}

export type FetchLike = (url: string, init: FetchInit) => Promise<FetchResponse>;

export interface PairInput {
  url: string;
  code: string;
  device: string;
  fetch: FetchLike;
}

export interface PairResult {
  token: string;
  environment: EnvironmentInfo;
}

export type PairErrorCode =
  | "invalid"
  | "wrong_code"
  | "code_expired"
  | "code_locked"
  | "unreachable"
  | "server";

export class PairError extends Error {
  code: PairErrorCode;

  constructor(code: PairErrorCode, message: string) {
    super(message);
    this.name = "PairError";
    this.code = code;
  }
}

function decodeParam(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, " "));
  } catch {
    throw new PairError("invalid", "The pairing link has bad escaping.");
  }
}

function checkHttpsUrl(url: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new PairError("invalid", "The machine URL is not valid.");
  }
  if (parsed.protocol !== "https:") {
    throw new PairError("invalid", "The machine URL must start with https://.");
  }
  if (!parsed.hostname) {
    throw new PairError("invalid", "The machine URL has no host.");
  }
  return parsed;
}

export function parsePairLink(text: string): PairLink {
  const raw = String(text ?? "").trim();
  const prefix = "missioncontrol://pair";
  if (raw.slice(0, prefix.length).toLowerCase() !== prefix) {
    throw new PairError("invalid", "That is not a Mission Control pairing link.");
  }
  let rest = raw.slice(prefix.length);
  if (rest.startsWith("/")) rest = rest.slice(1);
  if (!rest.startsWith("?")) {
    throw new PairError("invalid", "That is not a Mission Control pairing link.");
  }

  const params = new Map<string, string>();
  for (const part of rest.slice(1).split("&")) {
    if (!part) continue;
    const eq = part.indexOf("=");
    const key = decodeParam(eq < 0 ? part : part.slice(0, eq));
    const value = decodeParam(eq < 0 ? "" : part.slice(eq + 1));
    if (!params.has(key)) params.set(key, value);
  }

  const url = (params.get("url") ?? "").trim();
  if (!url) throw new PairError("invalid", "The pairing link has no machine URL.");
  checkHttpsUrl(url);

  const code = (params.get("code") ?? "").trim();
  if (!code) throw new PairError("invalid", "The pairing link has no pairing code.");

  const name = (params.get("name") ?? "").trim();
  return { url, code, name: name || null };
}

function errorDetails(body: unknown): { code: string; message: string } {
  if (!body || typeof body !== "object") return { code: "", message: "" };
  const error = (body as { error?: unknown }).error;
  if (!error || typeof error !== "object") return { code: "", message: "" };
  const value = error as { code?: unknown; message?: unknown };
  return {
    code: typeof value.code === "string" ? value.code : "",
    message: typeof value.message === "string" ? value.message : "",
  };
}

export async function pair(input: PairInput): Promise<PairResult> {
  const url = input.url.trim();
  const parsed = checkHttpsUrl(url);
  const endpoint = `${url.replace(/\/+$/, "")}/pair`;

  let response: FetchResponse;
  try {
    response = await input.fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: input.code.trim(), device: input.device }),
    });
  } catch {
    throw new PairError(
      "unreachable",
      `Cannot reach the machine at ${parsed.host}. Check Tailscale and the URL.`,
    );
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (response.status >= 200 && response.status < 300 && response.ok !== false) {
    const value = body as { token?: unknown; environment?: unknown } | null;
    const env = value?.environment as Record<string, unknown> | null | undefined;
    if (
      !value ||
      typeof value.token !== "string" ||
      !value.token ||
      !env ||
      typeof env !== "object" ||
      typeof env.id !== "string" ||
      typeof env.name !== "string"
    ) {
      throw new PairError("invalid", "The machine sent an unexpected pairing answer.");
    }
    const environment: EnvironmentInfo = {
      id: env.id,
      name: env.name,
      ...(typeof env.platform === "string" || env.platform === null
        ? { platform: env.platform as string | null }
        : {}),
      ...(typeof env.version === "string" || env.version === null
        ? { version: env.version as string | null }
        : {}),
    };
    return { token: value.token, environment };
  }

  const { message } = errorDetails(body);
  const lower = message.toLowerCase();
  if (lower.includes("expired")) {
    throw new PairError("code_expired", "The pairing code has expired. Make a new one on the machine.");
  }
  if (lower.includes("too many")) {
    throw new PairError(
      "code_locked",
      "The pairing code has too many attempts. Make a new one on the machine.",
    );
  }
  if (
    response.status === 401 ||
    response.status === 403 ||
    lower.includes("wrong") ||
    lower.includes("not active")
  ) {
    throw new PairError("wrong_code", "The pairing code is wrong.");
  }
  if (response.status === 400) {
    throw new PairError("invalid", message || "The machine refused the pairing request.");
  }
  if (response.status >= 500) {
    throw new PairError("server", message || "The machine had a problem while pairing.");
  }
  throw new PairError("server", message || `Pairing failed (${response.status}).`);
}
