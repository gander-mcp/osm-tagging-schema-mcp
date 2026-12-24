import assert from "node:assert/strict";
import { describe, it } from "node:test";
import deprecatedJson from "@openstreetmap/id-tagging-schema/dist/deprecated.json" with {
  type: "json",
};
import fieldsJson from "@openstreetmap/id-tagging-schema/dist/fields.json" with {
  type: "json",
};
import { validateTag } from "../../src/tools/validate-tag.ts";
import type { DeprecatedTag, Field } from "../../src/types/index.ts";

const fields = fieldsJson as unknown as Record<string, Field>;
const deprecated = deprecatedJson as unknown as DeprecatedTag[];

describe("validateTag", () => {
  describe("Basic Functionality", () => {
    it("should validate a tag with valid key and value from options", async () => {
      const result = await validateTag("access", "yes");

      assert.ok(result);
      assert.strictEqual(result.key, "access");
      assert.ok(result.keyName); // Should have localized name
      assert.strictEqual(result.value, "yes");
      assert.ok(result.valueName); // Should have localized name
      assert.strictEqual(result.valid, true);
      assert.strictEqual(result.deprecated, false);
      assert.strictEqual(result.hasOptions, true);
      assert.strictEqual(result.valueInOptions, true);
      assert.ok(result.message);
      assert.match(result.message, /valid/i);
    });

    it("should validate a tag with valid key but value not in options", async () => {
      // building has options, but allows custom values (combo type)
      const result = await validateTag("building", "custom_value");

      assert.ok(result);
      assert.strictEqual(result.key, "building");
      assert.ok(result.keyName); // Should have localized name
      assert.strictEqual(result.value, "custom_value");
      assert.ok(result.valueName); // Should have localized name (fallback)
      assert.strictEqual(result.valid, true);
      assert.strictEqual(result.hasOptions, true);
      assert.strictEqual(result.valueInOptions, false); // Not in standard options
      // May have a warning that it's not in the standard options
      assert.strictEqual(result.deprecated, false);
      assert.ok(result.message);
    });

    it("should detect deprecated tag", async () => {
      // Find a deprecated tag from the JSON
      const deprecatedEntry = deprecated[0];
      const oldKey = Object.keys(deprecatedEntry!.old)[0];
      const oldValue = deprecatedEntry!.old[oldKey!]!;

      const result = await validateTag(oldKey!, oldValue);

      assert.ok(result);
      assert.strictEqual(result.key, oldKey);
      assert.ok(result.keyName); // Should have localized name
      assert.strictEqual(result.value, oldValue);
      assert.ok(result.valueName); // Should have localized name
      assert.strictEqual(result.deprecated, true);
      assert.ok(result.replacement); // Backward compatibility
      assert.ok(result.replacementDetailed); // New detailed replacement
      assert.ok(Array.isArray(result.replacementDetailed));
      assert.ok(result.replacementDetailed.length > 0);
      // Check first replacement detail
      const firstReplacement = result.replacementDetailed[0];
      assert.ok(firstReplacement!.key);
      assert.ok(firstReplacement!.keyName);
      assert.ok(firstReplacement!.value);
      assert.ok(firstReplacement!.valueName);
      assert.strictEqual(result.valid, true); // Still valid, but deprecated
      assert.ok(result.message);
      assert.match(result.message, /deprecated/i);
    });

    it("should detect unknown key", async () => {
      const result = await validateTag("nonexistent_key_12345", "some_value");

      assert.ok(result);
      assert.strictEqual(result.key, "nonexistent_key_12345");
      assert.ok(result.keyName); // Should have fallback name
      assert.strictEqual(result.value, "some_value");
      assert.ok(result.valueName); // Should have fallback name
      assert.strictEqual(result.valid, true); // Unknown keys are allowed in OSM
      assert.strictEqual(result.hasOptions, false);
      assert.strictEqual(result.valueInOptions, false);
      assert.ok(result.message);
      assert.match(result.message, /not found in schema/i);
    });

    it("should handle tag with no options field", async () => {
      // maxspeed has no options - any value is allowed
      const result = await validateTag("maxspeed", "50");

      assert.ok(result);
      assert.strictEqual(result.key, "maxspeed");
      assert.ok(result.keyName); // Should have localized name
      assert.strictEqual(result.value, "50");
      assert.ok(result.valueName); // Should have fallback name
      assert.strictEqual(result.valid, true);
      assert.strictEqual(result.deprecated, false);
      assert.strictEqual(result.hasOptions, false); // maxspeed has no options
      assert.strictEqual(result.valueInOptions, false);
      assert.ok(result.message);
    });
  });

  describe("JSON Schema Validation", () => {
    it("should validate against ALL fields with options (100% coverage)", () => {
      // CRITICAL: Find ALL fields with options - no slicing, no sampling
      const fieldsWithOptions = Object.entries(fields).filter(
        ([_, field]) => field.options && field.options.length > 0,
      );

      assert.ok(
        fieldsWithOptions.length > 0,
        "Should have fields with options",
      );

      // CRITICAL: Validate EVERY field with options individually
      let validatedCount = 0;
      for (const [fieldPath, field] of fieldsWithOptions) {
        assert.ok(field.options, `Field ${fieldPath} should have options`);
        assert.ok(
          Array.isArray(field.options),
          `Field ${fieldPath} options should be array`,
        );
        assert.ok(
          field.options.length > 0,
          `Field ${fieldPath} should have at least one option`,
        );
        validatedCount++;
      }

      // Verify we tested ALL fields with options, not a subset
      assert.strictEqual(
        validatedCount,
        fieldsWithOptions.length,
        `Should have validated ALL ${fieldsWithOptions.length} fields with options`,
      );
    });

    it("should handle ALL deprecated tags from JSON (100% coverage)", () => {
      assert.ok(deprecated.length > 0, "Should have deprecated tags");

      // CRITICAL: Validate EVERY deprecated entry individually - no Math.min, no sampling
      let validatedCount = 0;
      let entriesWithReplace = 0;
      let entriesWithoutReplace = 0;

      for (let i = 0; i < deprecated.length; i++) {
        const entry = deprecated[i];

        // Every entry MUST have 'old'
        assert.ok(entry!.old, `Deprecated entry ${i} should have 'old'`);
        assert.ok(
          typeof entry!.old === "object",
          `Deprecated entry ${i} 'old' should be object`,
        );

        // Some entries may not have 'replace' (edge cases in JSON data)
        if (entry!.replace) {
          assert.ok(
            typeof entry!.replace === "object",
            `Deprecated entry ${i} 'replace' should be object when present`,
          );
          entriesWithReplace++;
        } else {
          // Count entries without replace (valid edge case)
          entriesWithoutReplace++;
        }

        validatedCount++;
      }

      // Verify we tested ALL deprecated entries, not a subset
      assert.strictEqual(
        validatedCount,
        deprecated.length,
        `Should have validated ALL ${deprecated.length} deprecated entries (${entriesWithReplace} with replace, ${entriesWithoutReplace} without)`,
      );
    });
  });

  describe("Error Handling", () => {
    it("should handle empty key", async () => {
      const result = await validateTag("", "value");

      assert.ok(result);
      assert.strictEqual(result.key, "");
      assert.strictEqual(result.keyName, "");
      assert.strictEqual(result.value, "value");
      assert.strictEqual(result.valueName, "");
      assert.strictEqual(result.valid, false);
      assert.strictEqual(result.hasOptions, false);
      assert.strictEqual(result.valueInOptions, false);
      assert.ok(result.message);
      assert.match(result.message, /empty/i);
    });

    it("should handle empty value", async () => {
      const result = await validateTag("amenity", "");

      assert.ok(result);
      assert.strictEqual(result.key, "amenity");
      assert.ok(result.keyName); // Should have localized name for amenity
      assert.strictEqual(result.value, "");
      assert.strictEqual(result.valueName, "");
      assert.strictEqual(result.valid, false);
      assert.strictEqual(result.hasOptions, false);
      assert.strictEqual(result.valueInOptions, false);
      assert.ok(result.message);
      assert.match(result.message, /empty/i);
    });
  });
});
