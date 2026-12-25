import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { expect } from "expect";
import { resolveClient } from "../../src/limits.ts";

const usage = readFileSync(
  new URL("../../docs/src/content/docs/usage.md", import.meta.url),
  "utf8",
);

// The `map` of the nginx example, without Compose's `$$` escape.
const rules = [...usage.matchAll(/^\s+"~(.+)" (\S+);$/gm)].map(
  ([, pattern = "", value = ""]) => ({
    pattern: new RegExp(pattern.replaceAll("$$", "$")),
    value: value.replaceAll("$$", "$"),
  }),
);

function key(address: string): string | undefined {
  for (const { pattern, value } of rules) {
    const match = pattern.exec(address);
    if (match) {
      return value.replace(/\$(\w)/g, (_, n) => match.groups?.[n] ?? "");
    }
  }
  return undefined;
}

describe("nginx example", () => {
  it("limits an IPv6 client by the same /64 as the server", () => {
    // Every placement of zero groups, so every place "::" can take.
    for (let zeros = 0; zeros < 256; zeros++) {
      const groups = Array.from({ length: 8 }, (_, i) =>
        zeros & (1 << i) ? "0" : `a${i}`,
      );
      // The compressed form, as nginx writes `$remote_addr`.
      const address = new URL(`http://[${groups.join(":")}]`).hostname.slice(
        1,
        -1,
      );
      expect(`${key(address)}:/64`).toBe(resolveClient(address, undefined, 0));
    }
  });
});
