import assert from "node:assert";
import { describe, it } from "node:test";
import pkg from "../package.json" with { type: "json" };
import server from "../server.json" with { type: "json" };

describe("server.json (MCP Registry manifest)", () => {
  it("uses the name the published package declares", () => {
    assert.strictEqual(server.name, pkg.mcpName);
  });

  it("points at this version of the scoped npm package over stdio", () => {
    assert.strictEqual(server.version, pkg.version);
    assert.deepStrictEqual(server.packages, [
      {
        registryType: "npm",
        identifier: pkg.name,
        version: pkg.version,
        transport: { type: "stdio" },
      },
    ]);
  });
});
