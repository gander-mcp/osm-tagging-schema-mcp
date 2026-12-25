#!/usr/bin/env node
import { parseArgs } from "node:util";
import { type HttpBindings, serve } from "@hono/node-server";
import { getConnInfo } from "@hono/node-server/conninfo";
import { createMcpHonoApp } from "@modelcontextprotocol/hono";
import {
  createMcpHandler,
  localhostAllowedHostnames,
} from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { loadConfig } from "./config.ts";
import { landingPage } from "./landing.ts";
import {
  capConnections,
  clientAddress,
  guardResponses,
  Limiter,
  resolveClient,
} from "./limits.ts";
import { createServer } from "./server.ts";
import { schemaLoader } from "./utils/schema-loader.ts";

const TRANSPORTS = ["stdio", "http"] as const;
type Transport = (typeof TRANSPORTS)[number];

const MAX_REQUEST_BODY_BYTES = 1024 * 1024;
const MAX_CONNECTIONS = 256;
const REQUEST_TIMEOUT_MS = 30_000;
/** How long a call may wait for a free slot. */
const QUEUE_TIMEOUT_MS = 55_000;
const RESPONSE_DEADLINE_MS = 60_000;

function parseTransport(args: string[]): Transport {
  let problem: string;
  try {
    // Strict: unknown flags and stray arguments throw.
    const { transport } = parseArgs({
      args,
      options: { transport: { type: "string", default: "stdio" } },
    }).values;
    if (transport === "stdio" || transport === "http") return transport;
    problem = `Unknown --transport ${JSON.stringify(transport)}`;
  } catch (err) {
    problem = (err as Error).message;
  }
  console.error(`${problem}; valid transports: ${TRANSPORTS.join(", ")}`);
  process.exit(1);
}

async function main() {
  // As PID 1 in a container, Node ignores SIGTERM and SIGINT unless they are handled.
  for (const signal of ["SIGTERM", "SIGINT"]) {
    process.once(signal, () => process.exit());
  }

  const transport = parseTransport(process.argv.slice(2));
  const config = loadConfig();
  // Before the transport opens: no first call pays for it, and /health means ready.
  await schemaLoader.warmup();

  if (transport === "stdio") {
    serveStdio(() => createServer());
    console.error("osm-tagging-schema-mcp: serving over stdio");
    return;
  }

  const { host, port, path, allowedHosts } = config.http;
  const { limits } = config;
  const limiter =
    limits.maxConcurrent > 0 ||
    limits.maxPerClient > 0 ||
    limits.ipIntervalMs > 0
      ? new Limiter(limits)
      : undefined;
  const handler = createMcpHandler(
    () => createServer(limiter, QUEUE_TIMEOUT_MS),
    {
      maxRequestBodySize: MAX_REQUEST_BODY_BYTES,
      // The server publishes no change events, so a stream would only be held open.
      maxSubscriptions: 0,
    },
  );
  // Always pass a list: the SDK validates nothing on a non-loopback bind otherwise.
  const allowed = allowedHosts ?? localhostAllowedHostnames();
  const app = createMcpHonoApp({
    host,
    allowedHosts: allowed,
    allowedOrigins: allowed,
    maxRequestBodySize: MAX_REQUEST_BODY_BYTES,
  });
  app.all(path, (c) => {
    const { incoming } = c.env as HttpBindings;
    // Closed for pipelining: its requests still arrive, but nobody can read an answer.
    if (incoming.socket.destroyed) return c.body(null, 503);
    const client = resolveClient(
      getConnInfo(c).remote.address,
      c.req.header("x-forwarded-for"),
      limits.trustProxy,
    );
    // Set by the app for JSON bodies; the handler refuses other media types itself.
    const parsedBody: unknown = c.get("parsedBody" as never);
    // The SDK still serves batches, which multiply the work of one request.
    if (Array.isArray(parsedBody)) {
      const error = {
        code: -32600,
        message: "Invalid Request: batches are not supported",
      };
      return c.json({ jsonrpc: "2.0", error, id: null }, 400);
    }
    return clientAddress.run(client, () =>
      handler.fetch(c.req.raw, { parsedBody }),
    );
  });
  app.get("/health", (c) => c.json({ status: "ok" }));
  app.get("/", (c) => {
    // A TLS proxy forwards plain HTTP, so only this header tells the public scheme.
    const https = c.req.header("x-forwarded-proto") === "https";
    const url = `${https ? "https" : "http"}://${new URL(c.req.url).host}${path}`;
    return c.html(landingPage(url));
  });
  // Logs only once the port is open: a taken port must not report success.
  const server = serve(
    {
      fetch: app.fetch,
      hostname: host,
      port,
      serverOptions: {
        requestTimeout: REQUEST_TIMEOUT_MS,
        // The default 30 s check would let a stalled request live twice as long.
        connectionsCheckingInterval: 1_000,
        // Node's own 400 would skip the response guard; the Host check refuses these.
        requireHostHeader: false,
      },
    },
    () => {
      const name = host.includes(":") ? `[${host}]` : host;
      console.error(
        `osm-tagging-schema-mcp: serving over HTTP at http://${name}:${port}${path}`,
      );
    },
  );
  server.maxConnections = MAX_CONNECTIONS;
  capConnections(server, limits.trustProxy);
  guardResponses(server, RESPONSE_DEADLINE_MS);
}

main().catch((error) => {
  console.error("osm-tagging-schema-mcp:", error.message ?? error);
  process.exit(1);
});
