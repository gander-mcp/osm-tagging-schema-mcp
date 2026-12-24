import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { expect } from "expect";

function check(licenses?: object[]) {
  const sbom = { components: [{ name: "dep", version: "1.0.0", licenses }] };
  return spawnSync(process.execPath, ["scripts/check-licenses.ts"], {
    input: JSON.stringify(sbom),
    encoding: "utf8",
  });
}

describe("check-licenses", () => {
  it("accepts an allowed license", () => {
    expect(check([{ license: { id: "MIT" } }]).status).toBe(0);
  });

  it("rejects a forbidden license", () => {
    const result = check([{ license: { id: "GPL-2.0-only" } }]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("dep@1.0.0: GPL-2.0-only");
  });

  it("rejects a missing license", () => {
    const result = check();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("no license");
  });
});
