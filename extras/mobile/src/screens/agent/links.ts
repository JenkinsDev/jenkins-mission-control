export type LinkTarget =
  | { kind: "web-local"; port: number; path: string }
  | { kind: "web"; url: string }
  | { kind: "mail"; url: string }
  | { kind: "file"; path: string; line: number | null }
  | { kind: "none" };

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "0.0.0.0"]);
const OTHER_SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:(?!\d)/;
const DOT_EXTENSION = /\.[A-Za-z0-9][A-Za-z0-9_-]*$/;

interface ParsedHttp {
  scheme: "http" | "https";
  host: string;
  port: number;
  path: string;
}

function parseHttp(url: string): ParsedHttp | null {
  const match = /^(https?):\/\/(.*)$/i.exec(url);
  if (!match) return null;
  const scheme = match[1].toLowerCase() as "http" | "https";
  const rest = match[2];
  if (!rest || /\s/.test(url)) return null;

  const authorityEnd = rest.search(/[/?#]/);
  const authority = authorityEnd < 0 ? rest : rest.slice(0, authorityEnd);
  const remainder = authorityEnd < 0 ? "" : rest.slice(authorityEnd);
  if (!authority) return null;

  const at = authority.lastIndexOf("@");
  const hostPort = at >= 0 ? authority.slice(at + 1) : authority;
  if (!hostPort) return null;

  let host: string;
  let portText: string | null = null;
  if (hostPort.startsWith("[")) {
    const close = hostPort.indexOf("]");
    if (close < 0) return null;
    host = hostPort.slice(0, close + 1).toLowerCase();
    const after = hostPort.slice(close + 1);
    if (after.startsWith(":")) portText = after.slice(1);
    else if (after.length > 0) return null;
  } else {
    const colon = hostPort.lastIndexOf(":");
    if (colon >= 0 && hostPort.indexOf(":") === colon) {
      host = hostPort.slice(0, colon).toLowerCase();
      portText = hostPort.slice(colon + 1);
    } else {
      host = hostPort.toLowerCase();
    }
  }
  if (!host) return null;

  let port: number;
  if (portText !== null) {
    if (!/^\d{1,5}$/.test(portText)) return null;
    port = Number(portText);
    if (port < 1 || port > 65535) return null;
  } else {
    port = scheme === "https" ? 443 : 80;
  }

  const path =
    remainder === "" ? "/" : remainder.startsWith("/") ? remainder : `/${remainder}`;
  return { scheme, host, port, path };
}

function splitLineSuffix(value: string): { path: string; line: number | null } {
  const hash = /#L(\d+)$/i.exec(value);
  if (hash) {
    return { path: value.slice(0, hash.index), line: Number(hash[1]) };
  }
  const colon = /:(\d+)(?::\d+)?$/.exec(value);
  if (colon) {
    return { path: value.slice(0, colon.index), line: Number(colon[1]) };
  }
  return { path: value, line: null };
}

function classifyFile(value: string): LinkTarget {
  let candidate = value;
  if (/^file:\/\//i.test(candidate)) {
    candidate = candidate.replace(/^file:\/\//i, "");
    if (/^localhost\//i.test(candidate)) candidate = candidate.slice("localhost".length);
    try {
      candidate = decodeURIComponent(candidate);
    } catch {
      // Keep the raw path when it isn't valid percent-encoding.
    }
    if (!candidate) return { kind: "none" };
    const { path, line } = splitLineSuffix(candidate);
    return path ? { kind: "file", path, line } : { kind: "none" };
  }

  if (/\s/.test(candidate) || candidate.includes("://")) return { kind: "none" };
  if (OTHER_SCHEME.test(candidate)) return { kind: "none" };

  const { path, line } = splitLineSuffix(candidate);
  if (!path || /\s/.test(path)) return { kind: "none" };
  const absolute = path.startsWith("/") || path.startsWith("~/");
  const relative = path.includes("/") || DOT_EXTENSION.test(path);
  if (!absolute && !relative) return { kind: "none" };
  return { kind: "file", path, line };
}

export function classifyLink(raw: string): LinkTarget {
  const url = raw.trim();
  if (!url) return { kind: "none" };

  if (/^mailto:/i.test(url)) return { kind: "mail", url };

  if (/^https?:\/\//i.test(url)) {
    const parsed = parseHttp(url);
    if (!parsed) return { kind: "none" };
    if (LOCAL_HOSTS.has(parsed.host)) {
      return { kind: "web-local", port: parsed.port, path: parsed.path };
    }
    return { kind: "web", url };
  }

  return classifyFile(url);
}
