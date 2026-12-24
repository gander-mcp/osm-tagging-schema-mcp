#!/usr/bin/env node
import { randomUUID } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import http from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { prompts } from "./prompts/index.ts";
import { tools } from "./tools/index.ts";
import { logger } from "./utils/logger.ts";
import { schemaLoader } from "./utils/schema-loader.ts";
import { formatVersionInfo, getVersionInfo } from "./version.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(
  readFileSync(join(__dirname, "../package.json"), "utf-8"),
);

/**
 * Create and configure the MCP server
 */
export function createServer(): McpServer {
  const mcpServer = new McpServer(
    {
      name: "osm-tagging-schema",
      version: pkg.version,
      websiteUrl: "https://github.com/gander-mcp/osm-tagging-schema-mcp",
      title: "OpenStreetMap Tagging Schema",
    },
    {
      capabilities: {
        tools: {},
        prompts: {},
      },
    },
  );

  // Register all tools using McpServer.registerTool() in a loop
  for (const tool of tools) {
    mcpServer.registerTool(tool.name, tool.config(), tool.handler);
  }

  // Register all prompts using McpServer.registerPrompt() in a loop
  for (const prompt of prompts) {
    mcpServer.registerPrompt(prompt.name, prompt.config(), prompt.handler);
  }

  return mcpServer;
}

/**
 * Configuration for transport selection
 */
interface TransportConfig {
  type: "stdio" | "http";
  port: number;
  host: string;
  corsOrigins: string[];
  maxSessions: number;
  sessionIdleTimeoutMs: number;
}

/**
 * Parse transport configuration from environment variables
 */
function getTransportConfig(): TransportConfig {
  const transportEnv = process.env.TRANSPORT?.toLowerCase() || "stdio";
  const type = (transportEnv === "http" ? "http" : "stdio") as "stdio" | "http";
  const port = Number.parseInt(process.env.PORT || "3000", 10);
  const host = process.env.HOST || "0.0.0.0";

  // Parse CORS origins from environment variable
  // Default origins: MCP Inspector UI (localhost:6274) and web-based Inspector (mcp.ziziyi.com)
  const defaultOrigins = ["http://localhost:6274", "https://mcp.ziziyi.com"];
  const corsOriginsEnv = process.env.CORS_ORIGINS;
  const corsOrigins = corsOriginsEnv
    ? corsOriginsEnv.split(",").map((o) => o.trim())
    : defaultOrigins;

  const maxSessions = positiveInt(process.env.MAX_SESSIONS, 100);
  const sessionIdleTimeoutMs = positiveInt(
    process.env.SESSION_IDLE_TIMEOUT_MS,
    30 * 60 * 1000,
  );

  return { type, port, host, corsOrigins, maxSessions, sessionIdleTimeoutMs };
}

/** A typo must not silently disable a limit, so anything but a positive integer means default */
function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

const MAX_BODY_BYTES = 1024 * 1024;

/** Read the request body; resolves to undefined once it exceeds MAX_BODY_BYTES */
function readBody(req: http.IncomingMessage): Promise<string | undefined> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      // Keep draining without buffering, so the client can still read the response
      if (size > MAX_BODY_BYTES) resolve(undefined);
      else chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf-8")));
    req.on("error", reject);
  });
}

function sendError(
  res: http.ServerResponse,
  status: number,
  code: number,
  message: string,
): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(
    JSON.stringify({ jsonrpc: "2.0", error: { code, message }, id: null }),
  );
}

/**
 * Wraps a ServerResponse to add SSE keep-alive functionality
 * When the response becomes an SSE stream, automatically sends ping messages every 15 seconds
 * @param res - The HTTP server response to wrap
 * @param keepAliveIntervalMs - Keep-alive ping interval in milliseconds (default: 15000ms = 15s)
 * @internal - Exported for testing purposes
 */
export function wrapResponseWithKeepAlive(
  res: http.ServerResponse,
  keepAliveIntervalMs = 15000,
): http.ServerResponse {
  let keepAliveInterval: NodeJS.Timeout | undefined;

  // Store original methods
  const originalWriteHead = res.writeHead.bind(res);
  const originalEnd = res.end.bind(res);

  // Override writeHead to detect SSE streams
  res.writeHead = ((
    statusCode: number,
    statusMessage?: string | http.OutgoingHttpHeaders,
    headers?: http.OutgoingHttpHeaders,
  ): http.ServerResponse => {
    // Handle overloaded writeHead signature
    let finalHeaders: http.OutgoingHttpHeaders = {};

    if (typeof statusMessage === "object") {
      finalHeaders = statusMessage;
    } else if (headers) {
      finalHeaders = headers;
    }

    // Check if this is an SSE stream
    const contentType =
      finalHeaders["Content-Type"] || finalHeaders["content-type"];
    if (contentType === "text/event-stream" && !res.destroyed) {
      logger.debug("SSE stream detected, enabling keep-alive", "KeepAlive");

      // Start keep-alive ping interval
      keepAliveInterval = setInterval(() => {
        try {
          if (!res.writableEnded && !res.destroyed) {
            res.write(":ping\n\n");
            logger.debug("Keep-alive ping sent", "KeepAlive");
          } else {
            // Stream ended, clear interval
            if (keepAliveInterval) {
              clearInterval(keepAliveInterval);
              keepAliveInterval = undefined;
            }
          }
        } catch (error) {
          logger.error(
            "Error sending keep-alive ping",
            "KeepAlive",
            error instanceof Error ? error : new Error(String(error)),
          );
          if (keepAliveInterval) {
            clearInterval(keepAliveInterval);
            keepAliveInterval = undefined;
          }
        }
      }, keepAliveIntervalMs);

      logger.info(
        `Keep-alive interval started (${keepAliveIntervalMs}ms)`,
        "KeepAlive",
      );
    }

    // Call original writeHead
    if (typeof statusMessage === "string") {
      return originalWriteHead(statusCode, statusMessage, finalHeaders);
    }
    return originalWriteHead(statusCode, finalHeaders);
  }) as typeof res.writeHead;

  // Override end to clean up interval
  res.end = ((...args: Parameters<typeof originalEnd>): http.ServerResponse => {
    if (keepAliveInterval) {
      clearInterval(keepAliveInterval);
      keepAliveInterval = undefined;
      logger.info("Keep-alive interval stopped (response ended)", "KeepAlive");
    }
    return originalEnd(...args);
  }) as typeof res.end;

  // Clean up on connection close
  // (the request emits "close" as soon as its body is consumed, so it cannot be used here)
  res.once("close", () => {
    if (keepAliveInterval) {
      clearInterval(keepAliveInterval);
      keepAliveInterval = undefined;
      logger.info(
        "Keep-alive interval stopped (connection closed)",
        "KeepAlive",
      );
    }
  });

  return res;
}

/**
 * Set CORS headers on HTTP response
 * @param req - The incoming HTTP request
 * @param res - The HTTP server response
 * @param allowedOrigins - Array of allowed origins
 * @internal - Exported for testing purposes
 */
export function setCorsHeaders(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  allowedOrigins: string[],
): void {
  const origin = req.headers.origin;

  // Check if origin is allowed
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
  } else if (allowedOrigins.includes("*")) {
    res.setHeader("Access-Control-Allow-Origin", "*");
  }

  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS, DELETE");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, mcp-session-id",
  );
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Access-Control-Max-Age", "86400"); // 24 hours
}

interface Session {
  transport: StreamableHTTPServerTransport;
  lastSeen: number;
  openResponses: number;
}

/**
 * Create and start HTTP server with SSE transport
 */
async function startHttpServer(config: TransportConfig): Promise<void> {
  return new Promise((resolve, reject) => {
    // Session management: track transports by session ID
    const sessions = new Map<string, Session>();
    // Initializations in flight, which count towards the session limit
    let pendingSessions = 0;

    // A session stays open while any of its requests or streams does
    const track = (session: Session, res: http.ServerResponse): void => {
      session.lastSeen = Date.now();
      if (res.closed) return;
      session.openResponses++;
      res.once("close", () => {
        session.openResponses--;
        session.lastSeen = Date.now();
      });
    };

    const sweep = setInterval(
      () => {
        const expired = Date.now() - config.sessionIdleTimeoutMs;
        for (const [id, session] of sessions) {
          if (session.openResponses === 0 && session.lastSeen <= expired) {
            logger.info(`Session expired: ${id.slice(0, 8)}`, "HttpServer");
            void session.transport.close();
          }
        }
      },
      Math.min(config.sessionIdleTimeoutMs, 60_000),
    );
    sweep.unref();

    // Makes room at the session limit, so abandoned sessions cannot lock out new clients
    const idleSessions = () =>
      [...sessions].filter(([, session]) => session.openResponses === 0);
    const evictIdleSession = (): boolean => {
      const [oldest] = idleSessions().sort(
        ([, a], [, b]) => a.lastSeen - b.lastSeen,
      );
      if (!oldest) return false;
      const [id, session] = oldest;
      // Delete before the asynchronous close, so nothing picks the same session again
      sessions.delete(id);
      logger.info(`Session evicted: ${id.slice(0, 8)}`, "HttpServer");
      void session.transport.close();
      return true;
    };

    const httpServer = http.createServer(async (req, res) => {
      try {
        // Set CORS headers for all requests
        setCorsHeaders(req, res, config.corsOrigins);

        // Handle OPTIONS preflight requests
        if (req.method === "OPTIONS") {
          res.writeHead(204);
          res.end();
          return;
        }

        // Health check endpoints
        if (req.url === "/health" && req.method === "GET") {
          // Liveness probe - is the server running?
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              status: "ok",
              service: "osm-tagging-schema-mcp",
              timestamp: new Date().toISOString(),
            }),
          );
          return;
        }

        if (req.url === "/ready" && req.method === "GET") {
          // Readiness probe - is the server ready to handle requests?
          try {
            // Check if schema is loaded by attempting a quick operation
            const schema = await schemaLoader.loadSchema();
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(
              JSON.stringify({
                status: "ready",
                service: "osm-tagging-schema-mcp",
                schema: {
                  presets: Object.keys(schema.presets).length,
                  fields: Object.keys(schema.fields).length,
                  categories: Object.keys(schema.categories).length,
                  version: schema.metadata?.version,
                },
                timestamp: new Date().toISOString(),
              }),
            );
          } catch (_error) {
            res.writeHead(503, { "Content-Type": "application/json" });
            res.end(
              JSON.stringify({
                status: "not_ready",
                error: "Schema not loaded",
                timestamp: new Date().toISOString(),
              }),
            );
          }
          return;
        }

        if (req.url === "/version" && req.method === "GET") {
          // Version endpoint - returns application version information
          const versionInfo = getVersionInfo();
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              version: versionInfo.version,
              buildTimestamp: versionInfo.buildTimestamp,
              service: "osm-tagging-schema-mcp",
            }),
          );
          return;
        }

        const origin = req.headers.origin;
        if (
          origin &&
          !config.corsOrigins.includes(origin) &&
          !config.corsOrigins.includes("*")
        ) {
          sendError(res, 403, -32000, "Forbidden: origin not allowed");
          return;
        }

        let body: unknown;
        if (req.method === "POST") {
          const text = await readBody(req);
          if (text === undefined) {
            sendError(res, 413, -32000, "Payload too large");
            return;
          }
          try {
            body = JSON.parse(text);
          } catch {
            sendError(res, 400, -32700, "Parse error: Invalid JSON");
            return;
          }
          // A batch would multiply the work of one request
          if (Array.isArray(body)) {
            sendError(
              res,
              400,
              -32600,
              "Invalid Request: batches are not supported",
            );
            return;
          }
        }

        // Wrap response with keep-alive functionality for SSE streams
        const wrappedRes = wrapResponseWithKeepAlive(res);

        // Get session ID from header if present
        const sessionId =
          typeof req.headers["mcp-session-id"] === "string"
            ? req.headers["mcp-session-id"]
            : undefined;

        // Check if this is an existing session
        const session = sessionId ? sessions.get(sessionId) : undefined;
        if (session) {
          track(session, res);
          await session.transport.handleRequest(req, wrappedRes, body);
          return;
        }

        let reserved = isInitializeRequest(body);
        // The spec's signal for the client to start a new session
        if (sessionId && !reserved) {
          sendError(res, 404, -32001, "Session not found");
          return;
        }

        if (reserved) {
          // Every pending initialization needs a free slot or an idle session of its own
          if (
            sessions.size + pendingSessions - idleSessions().length >=
            config.maxSessions
          ) {
            sendError(res, 503, -32000, "Too many sessions, try again later");
            return;
          }
          pendingSessions++;
        }
        const release = (): void => {
          if (reserved) pendingSessions--;
          reserved = false;
        };

        try {
          // Create a new MCP server instance per session.
          // A single McpServer instance can only be connected to one transport at a
          // time — reusing it across connections causes "Already connected to a
          // transport" errors when a second client connects.
          const sessionServer = createServer();

          // Create new transport for new session (stateful mode)
          const transport = new StreamableHTTPServerTransport({
            sessionIdGenerator: () => randomUUID(),
            onsessioninitialized: (newSessionId: string) => {
              logger.info(
                `Session initialized: ${newSessionId.slice(0, 8)}`,
                "HttpServer",
              );
              // Only now: a request the SDK rejects must not cost anyone their session
              while (sessions.size >= config.maxSessions && evictIdleSession());
              const created = {
                transport,
                lastSeen: Date.now(),
                openResponses: 0,
              };
              sessions.set(newSessionId, created);
              release();
              track(created, res);
            },
          });
          // Set before connect(), which chains onto an existing handler
          transport.onclose = () => {
            const id = transport.sessionId;
            if (id && sessions.delete(id)) {
              logger.info(`Session closed: ${id.slice(0, 8)}`, "HttpServer");
            }
          };

          // Connect this session's dedicated server to its transport
          await sessionServer.connect(transport);

          // Handle the HTTP request with wrapped response
          await transport.handleRequest(req, wrappedRes, body);
        } finally {
          release();
        }
      } catch (error) {
        logger.error(
          "Error handling HTTP request",
          "HttpServer",
          error instanceof Error ? error : new Error(String(error)),
        );
        if (!res.headersSent) {
          res.writeHead(500);
          res.end(JSON.stringify({ error: "Internal server error" }));
        }
      }
    });

    httpServer.on("error", (error) => {
      logger.error("HTTP server error", "HttpServer", error);
      reject(error);
    });

    httpServer.listen(config.port, config.host, () => {
      const versionInfo = getVersionInfo();
      logger.info(
        `OSM Tagging Schema MCP Server ${formatVersionInfo(versionInfo)} running on http://${config.host}:${config.port}`,
        "main",
      );
      logger.info(
        `CORS enabled for origins: ${config.corsOrigins.join(", ")}`,
        "main",
      );
      console.error(
        `OSM Tagging Schema MCP Server ${formatVersionInfo(versionInfo)} running on http://${config.host}:${config.port}`,
      );
      console.error(
        `CORS enabled for origins: ${config.corsOrigins.join(", ")}`,
      );
      resolve();
    });
  });
}

/**
 * Main entry point
 */
async function main() {
  const config = getTransportConfig();

  const versionInfo = getVersionInfo();
  logger.info(
    `Starting OSM Tagging Schema MCP Server ${formatVersionInfo(versionInfo)}`,
    "main",
  );
  logger.info(`Transport: ${config.type}`, "main");

  // Warmup: Preload schema and build indexes before accepting requests
  // This eliminates initial latency on first tool call
  logger.info("Preloading schema and building indexes...", "main");
  await schemaLoader.warmup();
  logger.info("Schema preloaded successfully", "main");

  // Start appropriate transport
  if (config.type === "http") {
    await startHttpServer(config);
  } else {
    // Create server for stdio — one connection, one server instance
    const server = createServer();
    const transport = new StdioServerTransport();
    await server.connect(transport);
    logger.info(
      `OSM Tagging Schema MCP Server ${formatVersionInfo(versionInfo)} running on stdio`,
      "main",
    );
    console.error(
      `OSM Tagging Schema MCP Server ${formatVersionInfo(versionInfo)} running on stdio`,
    );
  }
}

// Run if this is the main module
// Check if the file is being run directly (not imported as a module)
// Resolve symlinks to handle npm bin wrappers (e.g., node_modules/.bin/osm-tagging-mcp)
const isMainModule = (() => {
  if (!process.argv[1]) return false;

  // Resolve the symlink if argv[1] is a symlink (common for npm bin scripts)
  let resolvedArgv: string;
  try {
    resolvedArgv = realpathSync(process.argv[1]);
  } catch {
    // If realpath fails, use original path
    resolvedArgv = process.argv[1];
  }

  return (
    import.meta.url === `file://${resolvedArgv}` ||
    import.meta.url.endsWith(resolvedArgv) ||
    resolvedArgv.endsWith("index.js")
  );
})();

if (isMainModule) {
  main().catch((error) => {
    logger.error(
      "Fatal server error",
      "main",
      error instanceof Error ? error : new Error(String(error)),
    );
    console.error("Server error:", error);
    process.exit(1);
  });
}
