import assert from "node:assert";
import { describe, it } from "node:test";
import { loadConfig } from "../../src/config.ts";

describe("loadConfig", () => {
  it("applies defaults", () => {
    assert.deepStrictEqual(loadConfig({}), {
      http: {
        host: "127.0.0.1",
        port: 3000,
        path: "/mcp",
        allowedHosts: undefined,
      },
      limits: {
        maxConcurrent: 2,
        maxQueue: 16,
        maxPerClient: 4,
        ipIntervalMs: 0,
        trustProxy: 0,
      },
    });
  });

  it("ignores the old variable names", () => {
    assert.deepStrictEqual(
      loadConfig({ HOST: "0.0.0.0", PORT: "8080", CORS_ORIGINS: "*" }),
      loadConfig({}),
    );
  });

  it("reads overrides and brackets IPv6 allowed hosts", () => {
    const { http, limits } = loadConfig({
      OSM_TAGGING_MCP_HOST: "0.0.0.0",
      OSM_TAGGING_MCP_PORT: "8080",
      OSM_TAGGING_MCP_ALLOWED_HOSTS: "a.example, ::1",
      OSM_TAGGING_MCP_MAX_CONCURRENT: "0",
      OSM_TAGGING_MCP_TRUST_PROXY: "true",
    });
    assert.strictEqual(http.host, "0.0.0.0");
    assert.strictEqual(http.port, 8080);
    assert.deepStrictEqual(http.allowedHosts, ["a.example", "[::1]"]);
    assert.strictEqual(limits.maxConcurrent, 0);
    assert.strictEqual(limits.trustProxy, 1);
  });

  it("rejects an allowed host with a scheme, port, path or wildcard", () => {
    for (const name of [
      "https://a.example",
      "a.example:443",
      "a.example/mcp",
      "[::1]:3000",
      "*",
      "a.example b.example",
      "a.example;b.example",
    ]) {
      assert.throws(
        () => loadConfig({ OSM_TAGGING_MCP_ALLOWED_HOSTS: name }),
        /OSM_TAGGING_MCP_ALLOWED_HOSTS/,
      );
    }
    const { http } = loadConfig({ OSM_TAGGING_MCP_ALLOWED_HOSTS: "[::1]" });
    assert.deepStrictEqual(http.allowedHosts, ["[::1]"]);
  });

  for (const name of [
    "PORT",
    "MAX_CONCURRENT",
    "MAX_QUEUE",
    "MAX_PER_CLIENT",
    "IP_INTERVAL_MS",
    "TRUST_PROXY",
  ]) {
    it(`rejects an invalid ${name}`, () => {
      const variable = `OSM_TAGGING_MCP_${name}`;
      assert.throws(
        () => loadConfig({ [variable]: "-1" }),
        new RegExp(variable),
      );
    });
  }
});
