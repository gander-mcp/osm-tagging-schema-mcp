import assert from "node:assert";
import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { wrapResponseWithKeepAlive } from "../../src/index.ts";

const IDLE_MS = 500;
let child: ChildProcess | undefined;
let logs = "";

async function freePort(): Promise<number> {
  const probe = http.createServer().listen(0);
  await once(probe, "listening");
  const { port } = probe.address() as AddressInfo;
  probe.close();
  return port;
}

async function startServer(env: Record<string, string> = {}): Promise<string> {
  const port = await freePort();
  logs = "";
  child = spawn(process.execPath, ["src/index.ts"], {
    env: {
      ...process.env,
      TRANSPORT: "http",
      HOST: "127.0.0.1",
      PORT: String(port),
      LOG_LEVEL: "debug",
      CORS_ORIGINS: "http://allowed.example",
      MAX_SESSIONS: "2",
      SESSION_IDLE_TIMEOUT_MS: String(IDLE_MS),
      ...env,
    },
  });
  await new Promise<void>((resolve, reject) => {
    const collect = (chunk: Buffer) => {
      logs += chunk;
      if (logs.includes("running on")) resolve();
    };
    child?.stdout?.on("data", collect);
    child?.stderr?.on("data", collect);
    child?.once("exit", () => reject(new Error(`server exited: ${logs}`)));
  });
  return `http://127.0.0.1:${port}/mcp`;
}

const HEADERS = {
  "Content-Type": "application/json",
  Accept: "application/json, text/event-stream",
};

function post(url: string, body: string, headers: Record<string, string> = {}) {
  return fetch(url, {
    method: "POST",
    headers: { ...HEADERS, ...headers },
    body,
  });
}

const INITIALIZE = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "test", version: "1" },
  },
});
const PING = JSON.stringify({ jsonrpc: "2.0", id: 2, method: "ping" });

async function initialize(url: string): Promise<string> {
  const response = await post(url, INITIALIZE);
  await response.text();
  assert.strictEqual(response.status, 200);
  return response.headers.get("mcp-session-id") as string;
}

async function ping(url: string, sessionId: string): Promise<number> {
  const response = await post(url, PING, { "mcp-session-id": sessionId });
  await response.text();
  return response.status;
}

describe("HTTP transport security", () => {
  afterEach(async () => {
    if (child && child.exitCode === null) {
      child.kill();
      await once(child, "exit");
    }
  });

  it("should evict the least recently used idle session at the limit", async () => {
    const url = await startServer({ SESSION_IDLE_TIMEOUT_MS: "60000" });
    const first = await initialize(url);
    await sleep(20);
    const second = await initialize(url);
    await sleep(20);
    assert.strictEqual(await ping(url, first), 200); // now `second` is the oldest
    await sleep(20);
    const third = await initialize(url);
    assert.strictEqual(await ping(url, second), 404);
    assert.strictEqual(await ping(url, first), 200);
    assert.strictEqual(await ping(url, third), 200);
  });

  it("should evict nothing for an initialize request that creates no session", async () => {
    const url = await startServer({
      MAX_SESSIONS: "1",
      SESSION_IDLE_TIMEOUT_MS: "60000",
    });
    const sessionId = await initialize(url);
    const bad = await post(url, INITIALIZE, { Accept: "application/json" });
    assert.strictEqual(bad.status, 406);
    assert.strictEqual(await ping(url, sessionId), 200);
  });

  it("should keep the limit when initializations race for one idle session", async () => {
    const url = await startServer({
      MAX_SESSIONS: "1",
      SESSION_IDLE_TIMEOUT_MS: "60000",
    });
    const ids = [await initialize(url)];
    const results = await Promise.all(
      [1, 2, 3].map(() => post(url, INITIALIZE)),
    );
    await Promise.all(results.map((r) => r.text()));
    for (const r of results)
      if (r.ok) ids.push(r.headers.get("mcp-session-id") as string);
    const alive = [];
    for (const id of ids) if ((await ping(url, id)) === 200) alive.push(id);
    assert.strictEqual(alive.length, 1);
  });

  it("should answer 503 when every session holds an open stream", async () => {
    const url = await startServer({ SESSION_IDLE_TIMEOUT_MS: "60000" });
    const abort = new AbortController();
    const busy = [await initialize(url), await initialize(url)];
    for (const sessionId of busy) {
      const stream = await fetch(url, {
        headers: { Accept: "text/event-stream", "mcp-session-id": sessionId },
        signal: abort.signal,
      });
      assert.strictEqual(stream.status, 200);
    }
    const rejected = await post(url, INITIALIZE);
    assert.strictEqual(rejected.status, 503);
    assert.strictEqual(rejected.headers.get("mcp-session-id"), null);
    for (const sessionId of busy)
      assert.strictEqual(await ping(url, sessionId), 200);
    abort.abort();
  });

  it("should reject JSON-RPC batches without creating a session", async () => {
    const url = await startServer();
    const sessionId = await initialize(url);
    for (const response of [
      await post(url, `[${INITIALIZE}]`),
      await post(url, `[${PING}]`, { "mcp-session-id": sessionId }),
    ]) {
      assert.strictEqual(response.status, 400);
      assert.strictEqual(response.headers.get("mcp-session-id"), null);
      const { error } = (await response.json()) as { error: { code: number } };
      assert.strictEqual(error.code, -32600);
    }
  });

  it("should free the slot on DELETE", async () => {
    const url = await startServer({
      MAX_SESSIONS: "1",
      SESSION_IDLE_TIMEOUT_MS: "60000",
    });
    const sessionId = await initialize(url);
    await fetch(url, {
      method: "DELETE",
      headers: { "mcp-session-id": sessionId },
    });
    await initialize(url);
  });

  it("should expire an idle session", async () => {
    const url = await startServer();
    const sessionId = await initialize(url);
    await sleep(IDLE_MS * 3);
    assert.strictEqual(await ping(url, sessionId), 404);
  });

  it("should keep a session with an open stream", async () => {
    const url = await startServer();
    const sessionId = await initialize(url);
    const abort = new AbortController();
    const stream = await fetch(url, {
      headers: { Accept: "text/event-stream", "mcp-session-id": sessionId },
      signal: abort.signal,
    });
    assert.strictEqual(stream.status, 200);
    await sleep(IDLE_MS * 3);
    assert.strictEqual(await ping(url, sessionId), 200);
    abort.abort();
  });

  it("should answer 413 to a body over 1 MiB, also when chunked", async () => {
    const url = await startServer();
    const big = "x".repeat(1024 * 1024 + 1);
    assert.strictEqual((await post(url, big)).status, 413);
    const chunked = await fetch(url, {
      method: "POST",
      headers: HEADERS,
      body: new Blob([big]).stream(),
      duplex: "half",
    } as RequestInit);
    assert.strictEqual(chunked.status, 413);
  });

  it("should answer 400 to invalid JSON", async () => {
    const url = await startServer();
    const response = await post(url, "{");
    assert.strictEqual(response.status, 400);
    assert.strictEqual(
      ((await response.json()) as { error: { code: number } }).error.code,
      -32700,
    );
  });

  it("should check the Origin of MCP requests only", async () => {
    const url = await startServer();
    const foreign = await post(url, INITIALIZE, {
      Origin: "http://evil.example",
    });
    assert.strictEqual(foreign.status, 403);
    assert.strictEqual(foreign.headers.get("mcp-session-id"), null);
    const listed = await post(url, INITIALIZE, {
      Origin: "http://allowed.example",
    });
    assert.strictEqual(listed.status, 200);
    await initialize(url); // no Origin; also proves the rejected request took no slot
    const health = await fetch(new URL("/health", url), {
      headers: { Origin: "http://evil.example" },
    });
    assert.strictEqual(health.status, 200);
  });

  it("should never log a full session ID", async () => {
    const url = await startServer();
    const sessionId = await initialize(url);
    await ping(url, sessionId);
    await fetch(url, {
      method: "DELETE",
      headers: { "mcp-session-id": sessionId },
    });
    await sleep(100);
    assert.ok(logs.includes(sessionId.slice(0, 8)), "prefix should be logged");
    assert.ok(
      !logs.includes(sessionId.slice(0, 9)),
      "no more than 8 characters",
    );
  });
});

describe("Keep-alive cleanup", () => {
  it("should stop the timer when a client aborts a POST stream", async (t) => {
    const set = t.mock.method(globalThis, "setInterval");
    const clear = t.mock.method(globalThis, "clearInterval");
    // Same order as a slow tool call: wrap, consume the body, start streaming later
    const server = http.createServer((req, res) => {
      const wrapped = wrapResponseWithKeepAlive(res, 10);
      req.resume().once("close", () => {
        wrapped.writeHead(200, { "Content-Type": "text/event-stream" });
        res.flushHeaders();
      });
    });
    t.after(() => {
      server.closeAllConnections();
      server.close();
    });
    server.listen(0);
    await once(server, "listening");
    const abort = new AbortController();
    await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, {
      method: "POST",
      body: "{}",
      signal: abort.signal,
    });
    const timer = set.mock.calls.find(
      (call) => call.arguments[1] === 10,
    )?.result;
    assert.ok(timer, "keep-alive timer should start");
    const isCleared = () =>
      clear.mock.calls.some((call) => call.arguments[0] === timer);
    assert.ok(!isCleared(), "timer should run while the client is connected");
    abort.abort();
    await sleep(100);
    const cleared = isCleared();
    clearInterval(timer);
    assert.ok(cleared, "keep-alive timer should be cleared");
  });
});
