import { isIPv6 } from "node:net";

const MAX_TIMER_MS = 2_147_483_647;
const MAX_LIMIT = 1_000_000;
const DEFAULT_HTTP = { host: "127.0.0.1", port: 3000, path: "/mcp" } as const;

export interface Config {
  http: {
    host: string;
    port: number;
    path: string;
    /** Accepted `Host`/`Origin` hostnames; unset means the loopback names only. */
    allowedHosts?: string[];
  };
  /** HTTP client limits; 0 means off. */
  limits: {
    /** Tool calls running at once, across all clients. */
    maxConcurrent: number;
    /** Calls allowed to wait for a free slot. */
    maxQueue: number;
    /** Calls of one client address running or waiting at once. */
    maxPerClient: number;
    /** Minimum time between accepted calls of one client address. */
    ipIntervalMs: number;
    /** Proxies in front of the server; the client is that many entries from the right of `X-Forwarded-For`. */
    trustProxy: number;
  };
}

type Env = Record<string, string | undefined>;

/** A comma-separated list; `undefined` when it names nothing. */
function listFromEnv(raw = ""): string[] | undefined {
  const items = raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return items.length ? items : undefined;
}

function intFromEnv(
  env: Env,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = env[name];
  // `Number(" ")` is 0, so a blank value counts as unset.
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(
      `${name} must be an integer from ${min} to ${max}, got ${JSON.stringify(raw)}`,
    );
  }
  return n;
}

/** `Host` is matched by name only, so any other form would refuse every request. */
function hostName(name: string): string {
  // `Host` and `Origin` carry an IPv6 address in brackets.
  if (isIPv6(name)) return `[${name}]`;
  if (/^([\w.-]+|\[[\da-f:.]+\])$/i.test(name)) return name;
  throw new Error(
    `OSM_TAGGING_MCP_ALLOWED_HOSTS takes host names without scheme, port, path or wildcard, got ${JSON.stringify(name)}`,
  );
}

/** A proxy count; `true` and `false` are kept as 1 and 0. */
function proxiesFromEnv(env: Env, name: string): number {
  const raw = env[name]?.trim().toLowerCase();
  if (raw === "true") return 1;
  if (raw === "false") return 0;
  return intFromEnv(env, name, 0, 0, 10);
}

/** Resolve runtime configuration from environment variables, applying documented defaults. */
export function loadConfig(env: Env = process.env): Config {
  const limit = (name: string, fallback: number, max = MAX_LIMIT) =>
    intFromEnv(env, `OSM_TAGGING_MCP_${name}`, fallback, 0, max);
  return {
    http: {
      // Namespaced to avoid the common `HOST`/`PORT` env vars (many systems set `HOST`
      // to the machine hostname, which would silently move the bind off loopback).
      host: env.OSM_TAGGING_MCP_HOST || DEFAULT_HTTP.host,
      port: intFromEnv(
        env,
        "OSM_TAGGING_MCP_PORT",
        DEFAULT_HTTP.port,
        1,
        65_535,
      ),
      path: DEFAULT_HTTP.path,
      allowedHosts: listFromEnv(env.OSM_TAGGING_MCP_ALLOWED_HOSTS)?.map(
        hostName,
      ),
    },
    limits: {
      maxConcurrent: limit("MAX_CONCURRENT", 2),
      maxQueue: limit("MAX_QUEUE", 16),
      maxPerClient: limit("MAX_PER_CLIENT", 4),
      ipIntervalMs: limit("IP_INTERVAL_MS", 0, MAX_TIMER_MS),
      trustProxy: proxiesFromEnv(env, "OSM_TAGGING_MCP_TRUST_PROXY"),
    },
  };
}
