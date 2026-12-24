/**
 * Property tests for tag parsing and conversion. A failure prints the seed and path that
 * reproduce it.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as fc from "fast-check";
import { flatToJson } from "../../src/tools/flat-to-json.ts";
import { jsonToFlat } from "../../src/tools/json-to-flat.ts";
import { parseTagInput } from "../../src/utils/tag-parser.ts";

/** The parser throws plain errors; any other message or error class is a crash. */
const REFUSAL =
  /^(Invalid tag format|Invalid JSON format|JSON input must be|All values must be strings|Too many tags|Tag ".*" is too long)/s;

const text = fc.string({ unit: "binary", maxLength: 300 });
const line = fc.oneof(
  text,
  fc.tuple(text, text).map(([k, v]) => `${k}=${v}`),
);
const input = fc.oneof(
  text,
  fc.array(line, { maxLength: 30 }).map((lines) => lines.join("\n")),
  fc.json(),
  fc.dictionary(text, fc.oneof(text, fc.anything())),
);

/** What flat text can carry: see the round-trip requirement. */
const carried = (s: string) => s !== "" && s === s.trim() && !/[\r\n]/.test(s);
const key = fc.string({ unit: "grapheme", maxLength: 50 }).filter(
  // `__proto__` is left out: the parser assigns it to a plain object and drops it.
  (k) => carried(k) && !/^[#{[]|=/.test(k) && k !== "__proto__",
);
const value = fc.string({ unit: "grapheme", maxLength: 25 }).filter(carried);

describe("tag input properties", () => {
  it("is parsed within the limits or refused with a reason", async () => {
    await fc.assert(
      fc.property(input, (given) => {
        let tags: Record<string, string>;
        try {
          tags = parseTagInput(given);
        } catch (error) {
          assert.equal((error as Error).constructor, Error);
          assert.match((error as Error).message, REFUSAL);
          return;
        }
        const entries = Object.entries(tags);
        assert.ok(entries.length <= 1000);
        for (const s of entries.flat()) {
          assert.equal(typeof s, "string");
          assert.ok([...s].length <= 255);
        }
      }),
      { numRuns: 1000 },
    );
  });

  it("survives JSON to flat text and back", async () => {
    await fc.assert(
      fc.property(fc.dictionary(key, value, { maxKeys: 20 }), (tags) => {
        assert.deepStrictEqual(flatToJson(jsonToFlat(tags)), { ...tags });
      }),
      { numRuns: 1000 },
    );
  });
});
