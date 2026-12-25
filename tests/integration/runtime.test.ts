import assert from "node:assert";
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { createServer, request } from "node:http";
import { type AddressInfo, createConnection } from "node:net";
import { networkInterfaces } from "node:os";
import { after, afterEach, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import pkg from "../../package.json" with { type: "json" };
import { MAX_RESULT_CHARS } from "../../src/server.ts";

const ENTRY = "src/index.ts";
const URI = "osm-tagging-schema-mcp://version";

async function freePort(): Promise<number> {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  server.close();
  return port;
}

/** Start the HTTP server and wait until it says that the port is open. */
async function start(env: Record<string, string> = {}) {
  const port = await freePort();
  const child = spawn("node", [ENTRY, "--transport", "http"], {
    env: { ...process.env, OSM_TAGGING_MCP_PORT: String(port), ...env },
    stdio: ["ignore", "ignore", "pipe"],
  });
  let log = "";
  await new Promise<void>((resolve, reject) => {
    child.stderr?.on("data", (chunk) => {
      log += chunk;
      if (log.includes("serving over HTTP")) resolve();
    });
    child.once("exit", () => reject(new Error(log)));
  });
  return { child, port, url: `http://127.0.0.1:${port}` };
}

/** `fetch` does not let a caller set `Host`. */
function send(
  port: number,
  path: string,
  { method = "GET", headers = {}, body = "" } = {},
): Promise<{ status: number; headers: object; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request(
      { host: "127.0.0.1", port, path, method, headers },
      (res) => {
        let text = "";
        res.on("data", (chunk) => {
          text += chunk;
        });
        res.on("end", () =>
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: text,
          }),
        );
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

const MCP_HEADERS = {
  "content-type": "application/json",
  accept: "application/json, text/event-stream",
};
const LIST = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" });

async function connect(url: string) {
  const client = new Client({ name: "test", version: "0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${url}/mcp`)),
  );
  return client;
}

describe("HTTP transport", () => {
  let child: ChildProcess;
  let port: number;
  let url: string;

  before(async () => {
    ({ child, port, url } = await start());
  });
  after(() => child.kill());

  const post = (headers: Record<string, string> = {}, body = LIST) =>
    send(port, "/mcp", {
      method: "POST",
      headers: { ...MCP_HEADERS, ...headers },
      body,
    });

  it("serves tools and the version resource on /mcp", async () => {
    const client = await connect(url);
    const { tools } = await client.listTools();
    assert.ok(tools.some((t) => t.name === "validate_tag"));
    const { contents } = await client.readResource({ uri: URI });
    assert.deepStrictEqual(contents, [
      { uri: URI, mimeType: "text/plain", text: pkg.version },
    ]);
    await client.close();
  });

  it("answers /health and no longer /ready or /version", async () => {
    assert.strictEqual((await send(port, "/health")).status, 200);
    assert.strictEqual((await send(port, "/ready")).status, 404);
    assert.strictEqual((await send(port, "/version")).status, 404);
  });

  it("does not serve MCP on /", async () => {
    const res = await send(port, "/", {
      method: "POST",
      headers: MCP_HEADERS,
      body: LIST,
    });
    assert.strictEqual(res.status, 404);
  });

  it("shows how to connect on GET /", async () => {
    const res = await send(port, "/");
    assert.strictEqual(res.status, 200);
    assert.ok(res.body.includes(`http://127.0.0.1:${port}/mcp`));
  });

  it("rejects a foreign Host", async () => {
    assert.strictEqual((await post({ host: "evil.example" })).status, 403);
  });

  it("rejects a foreign Origin, sends no CORS grant", async () => {
    for (const origin of ["https://mcp.ziziyi.com", "http://evil.example"]) {
      assert.strictEqual((await post({ origin })).status, 403);
    }
    const res = await post();
    assert.strictEqual(res.status, 200);
    assert.ok(!("access-control-allow-credentials" in res.headers));
    assert.ok(!("access-control-allow-origin" in res.headers));
  });

  it("rejects a batch with 400 and executes nothing", async () => {
    const res = await post({}, `[${LIST},${LIST}]`);
    assert.strictEqual(res.status, 400);
    assert.strictEqual(JSON.parse(res.body).error.code, -32600);
    assert.ok(!res.body.includes("validate_tag"));
  });

  it("executes no batch sent with another content type", async () => {
    const res = await post({ "content-type": "text/plain" }, `[${LIST}]`);
    assert.ok(res.status >= 400);
    assert.ok(!res.body.includes("validate_tag"));
  });

  it("answers 413 to a body over 1 MiB", async () => {
    const res = await post({}, "x".repeat(1024 * 1024 + 1));
    assert.strictEqual(res.status, 413);
  });

  it("is not reachable on a network address by default", async (t) => {
    const address = Object.values(networkInterfaces())
      .flat()
      .find((i) => i && !i.internal && i.family === "IPv4")?.address;
    if (!address) return t.skip("no network interface");
    const socket = createConnection({ host: address, port });
    const outcome = await Promise.race([
      once(socket, "connect").then(
        () => "connected",
        () => "refused",
      ),
      sleep(1000, "refused"),
    ]);
    socket.destroy();
    assert.strictEqual(outcome, "refused");
  });
});

/** Open a connection; `closed` tells whether the server has ended it. */
function open(port: number, host = "127.0.0.1") {
  const socket = createConnection(port, host);
  socket.on("error", () => {});
  socket.resume();
  return socket;
}

const lanAddress = Object.values(networkInterfaces())
  .flat()
  .find((i) => i && !i.internal && i.family === "IPv4")?.address;

describe("connection and request limits", () => {
  const sockets: ReturnType<typeof open>[] = [];
  let child: ChildProcess | undefined;

  afterEach(() => {
    for (const socket of sockets.splice(0)) socket.destroy();
    child?.kill();
  });

  /** Open `count` connections, then one more, which the server must close. */
  async function assertCapped(port: number, count: number, host?: string) {
    sockets.push(...Array.from({ length: count }, () => open(port, host)));
    await Promise.all(sockets.map((s) => once(s, "connect")));
    const extra = open(port, host);
    sockets.push(extra);
    // Well before the request timeout would close it anyway.
    await once(extra, "close", { signal: AbortSignal.timeout(5000) });
    assert.ok(!sockets[0]?.destroyed);
  }

  it("closes a connection over the 256th", async () => {
    const server = await start();
    child = server.child;
    await assertCapped(server.port, 256);
  });

  it("closes the 33rd connection of one network address", async (t) => {
    if (!lanAddress) return t.skip("no network interface");
    const server = await start({ OSM_TAGGING_MCP_HOST: "0.0.0.0" });
    child = server.child;
    await assertCapped(server.port, 32, lanAddress);
  });

  const get = "GET /health HTTP/1.1\r\nHost: localhost\r\n\r\n";

  it("answers a second request on a kept-alive connection", async () => {
    const server = await start();
    child = server.child;
    const socket = open(server.port);
    sockets.push(socket);
    for (const _ of [1, 2]) {
      socket.write(get);
      const [chunk] = await once(socket, "data", {
        signal: AbortSignal.timeout(5000),
      });
      assert.match(String(chunk), /^HTTP\/1\.1 200/);
    }
  });

  it("closes a connection that pipelines requests", async () => {
    const server = await start();
    child = server.child;
    const socket = open(server.port);
    sockets.push(socket);
    let received = "";
    socket.on("data", (chunk) => {
      received += chunk;
    });
    socket.write(get + get);
    await once(socket, "close", { signal: AbortSignal.timeout(3000) });
    assert.ok((received.match(/HTTP\/1\.1 200/g) ?? []).length < 2);
  });

  it("guards the requests Node would answer itself", async () => {
    const server = await start();
    child = server.child;
    const noHost = open(server.port);
    sockets.push(noHost);
    noHost.write("GET /health HTTP/1.1\r\n\r\n");
    const [chunk] = await once(noHost, "data", {
      signal: AbortSignal.timeout(5000),
    });
    assert.match(String(chunk), /^HTTP\/1\.1 403/);

    const expecting = "GET / HTTP/1.1\r\nHost: localhost\r\nExpect: x\r\n\r\n";
    const pipelined = open(server.port);
    sockets.push(pipelined);
    pipelined.write(expecting + expecting);
    await once(pipelined, "close", { signal: AbortSignal.timeout(3000) });
  });

  it("closes a half-sent request after 30 s", async () => {
    const server = await start();
    child = server.child;
    const socket = open(server.port);
    sockets.push(socket);
    const started = Date.now();
    socket.write("POST /mcp HTTP/1.1\r\nHost: localhost\r\n");
    await once(socket, "close", { signal: AbortSignal.timeout(35_000) });
    assert.ok(Date.now() - started > 29_000);
  });
});

describe("client limits", () => {
  const call = JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "search_tags", arguments: { keyword: "a", limit: 200 } },
  });

  const post = `POST /mcp HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nAccept: application/json, text/event-stream\r\nContent-Length: ${call.length}\r\n`;

  it("runs no tool call of a pipelined burst", async () => {
    const { child, port, url } = await start({
      OSM_TAGGING_MCP_IP_INTERVAL_MS: "60000",
    });
    const socket = open(port);
    socket.write(`${post}\r\n${call}`.repeat(2));
    await once(socket, "close", { signal: AbortSignal.timeout(5000) });
    await sleep(200);
    // A call that had run would have started the interval of this address.
    const client = await connect(url);
    const next = await client.callTool({
      name: "search_tags",
      arguments: { keyword: "a" },
    });
    await client.close();
    child.kill();
    assert.ok(!next.isError, JSON.stringify(next.content).slice(0, 200));
  });

  const burst = "refuses calls of a burst sent on separate connections";
  it(burst, { timeout: 10_000 }, async () => {
    const { child, port } = await start({ OSM_TAGGING_MCP_MAX_QUEUE: "0" });
    // Connect first, let the server accept, then write at once: the calls must meet.
    const sockets = Array.from({ length: 30 }, () => createConnection(port));
    await Promise.all(sockets.map((s) => once(s, "connect")));
    await sleep(200);
    const request = `${post}Connection: close\r\n\r\n${call}`;
    const answers = await Promise.all(
      sockets.map(async (socket) => {
        let text = "";
        socket.write(request);
        // The last chunk of the response; the connection itself stays open.
        for await (const chunk of socket) {
          text += chunk;
          if (text.endsWith("0\r\n\r\n")) break;
        }
        return text;
      }),
    );
    child.kill();
    assert.ok(answers.some((a) => /server is busy|Too many calls/.test(a)));
  });

  it("applies the interval per client address", async () => {
    const { child, url } = await start({
      OSM_TAGGING_MCP_IP_INTERVAL_MS: "60000",
    });
    const client = await connect(url);
    const call = () =>
      client.callTool({
        name: "validate_tag",
        arguments: { key: "amenity", value: "parking" },
      });
    assert.ok(!(await call()).isError);
    const refused = await call();
    assert.strictEqual(refused.isError, true);
    assert.match(JSON.stringify(refused.content), /retry in \d+ s/);
    await client.close();
    child.kill();
  });
});

describe("result size", () => {
  it("refuses a result over the cap, also on stdio", async () => {
    const client = new Client({ name: "test", version: "0" });
    await client.connect(
      new StdioClientTransport({
        command: "node",
        args: [ENTRY],
        stderr: "pipe",
      }),
    );
    const tags = Array.from(
      { length: 1000 },
      (_, i) =>
        `${String(i).padStart(255, "\u0001k")}=${"\u0001v".repeat(127)}`,
    ).join("\n");
    const res = await client.callTool({
      name: "validate_tag_collection",
      arguments: { tags },
    });
    assert.strictEqual(res.isError, true);
    assert.match(
      JSON.stringify(res.content),
      new RegExp(`${MAX_RESULT_CHARS}`),
    );
    await client.close();
  });
});

describe("command line", () => {
  for (const args of [["--transport", "tcp"], ["--port", "1"], ["http"]]) {
    it(`exits non-zero for ${args.join(" ")}`, () => {
      const res = spawnSync("node", [ENTRY, ...args], { encoding: "utf8" });
      assert.notStrictEqual(res.status, 0);
      assert.match(res.stderr, /valid transports: stdio, http/);
    });
  }

  it("stops on an invalid variable", () => {
    const res = spawnSync("node", [ENTRY, "--transport", "http"], {
      encoding: "utf8",
      env: { ...process.env, OSM_TAGGING_MCP_PORT: "abc" },
    });
    assert.notStrictEqual(res.status, 0);
    assert.match(res.stderr, /OSM_TAGGING_MCP_PORT/);
  });

  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    it(`exits on ${signal}`, async () => {
      const { child } = await start();
      child.kill(signal);
      const [code] = await once(child, "exit");
      assert.strictEqual(code, 0);
    });
  }
});

// The script reads /proc/1/cmdline, so it runs on Linux only, as in the image.
describe("container health check", {
  skip: process.platform !== "linux",
}, () => {
  const check = (env: Record<string, string>) =>
    spawnSync("node", ["docker/healthcheck.mjs"], {
      env: { ...process.env, ...env },
      encoding: "utf8",
      timeout: 5_000,
    });

  it("takes a blank port as unset, as the server does", () => {
    // Whatever answers on 3000, or nothing: the value must not make the script throw.
    const res = check({ OSM_TAGGING_MCP_PORT: " " });
    assert.notStrictEqual(res.status, null, "the check did not finish");
    assert.strictEqual(res.stderr, "");
  });

  it("passes with an unbracketed IPv6 address as the allowed name", async () => {
    const env = { OSM_TAGGING_MCP_ALLOWED_HOSTS: "::1" };
    const { child, port } = await start(env);
    try {
      const res = check({ ...env, OSM_TAGGING_MCP_PORT: String(port) });
      assert.strictEqual(res.status, 0, res.stderr);
    } finally {
      child.kill();
    }
  });
});
