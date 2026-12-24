/** Property test for tag search. A failure prints the seed and path that reproduce it. */

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fieldsJson from "@openstreetmap/id-tagging-schema/dist/fields.json" with {
  type: "json",
};
import * as fc from "fast-check";
import { searchTags } from "../../src/tools/search-tags.ts";
import type { Field } from "../../src/types/index.ts";

const keys = Object.values(fieldsJson as unknown as Record<string, Field>)
  .map((field) => field.key)
  .filter(Boolean);

describe("search_tags properties", () => {
  it("honors the limit and names the key of every match", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(fc.constantFrom(...keys), fc.string({ maxLength: 20 })),
        fc.integer({ min: 1, max: 200 }),
        async (keyword, limit) => {
          const { keyMatches, valueMatches } = await searchTags(keyword, limit);
          assert.ok(keyMatches.length + valueMatches.length <= limit);
          for (const match of [...keyMatches, ...valueMatches]) {
            assert.ok(match.key, `match without a key for "${keyword}"`);
          }
        },
      ),
      // `access` has no tag key of its own in the schema, so it always runs.
      { numRuns: 100, examples: [["access", 200]] },
    );
  });
});
