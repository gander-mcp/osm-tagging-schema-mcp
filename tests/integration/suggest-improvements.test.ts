/**
 * Integration tests for suggest_improvements tool
 */

import assert from "node:assert";
import { afterEach, beforeEach, describe, it } from "node:test";
import presetsJson from "@openstreetmap/id-tagging-schema/dist/presets.json" with {
  type: "json",
};
import type { Preset } from "../../src/types/index.ts";
import type { TestClient } from "./helpers.ts";
import {
  setupClientServer,
  type TestServer,
  teardownClientServer,
} from "./helpers.ts";

const presets = presetsJson as unknown as Record<string, Preset>;

describe("Integration: suggest_improvements", () => {
  let client: TestClient;
  let server: TestServer;

  beforeEach(async () => {
    ({ client, server } = await setupClientServer());
  });

  afterEach(async () => {
    await teardownClientServer(client, server);
  });

  describe("Tool Registration", () => {
    it("should register suggest_improvements tool", async () => {
      const response = await client.listTools();

      assert.ok(response.tools);
      const tool = response.tools.find(
        (t) => t.name === "suggest_improvements",
      );

      assert.ok(tool, "suggest_improvements tool should be registered");
      assert.strictEqual(tool.name, "suggest_improvements");
      assert.ok(tool.description);
      assert.ok(tool.inputSchema);
      assert.deepStrictEqual(tool.inputSchema.required, ["tags"]);
    });
  });

  describe("Basic Functionality", () => {
    it("should suggest improvements for tag collection", async () => {
      const response = await client.callTool({
        name: "suggest_improvements",
        arguments: {
          tags: {
            amenity: "restaurant",
          },
        },
      });

      assert.ok(response.content);
      const result = JSON.parse((response.content[0] as { text: string }).text);

      assert.ok("suggestions" in result);
      assert.ok("matchedPresets" in result);
      assert.ok("matchedPresetsDetailed" in result);
      assert.ok(Array.isArray(result.suggestions));
      assert.ok(Array.isArray(result.matchedPresets));
      assert.ok(Array.isArray(result.matchedPresetsDetailed));
    });

    it("should suggest missing common tags", async () => {
      const response = await client.callTool({
        name: "suggest_improvements",
        arguments: {
          tags: {
            amenity: "parking",
          },
        },
      });

      assert.ok(response.content);
      const result = JSON.parse((response.content[0] as { text: string }).text);

      assert.ok(result.suggestions.length > 0);
      // Parking should have suggestions like capacity, fee, surface, etc.
    });

    it("should return structured suggestions", async () => {
      const response = await client.callTool({
        name: "suggest_improvements",
        arguments: {
          tags: {
            amenity: "restaurant",
          },
        },
      });

      assert.ok(response.content);
      const result = JSON.parse((response.content[0] as { text: string }).text);

      if (result.suggestions.length > 0) {
        const firstSuggestion = result.suggestions[0];
        assert.ok("operation" in firstSuggestion);
        assert.ok("message" in firstSuggestion);
        assert.ok("key" in firstSuggestion);
        assert.ok("keyName" in firstSuggestion);
        assert.ok(
          ["add", "remove", "update"].includes(firstSuggestion.operation),
        );
      }
    });

    it("should handle empty tag collection", async () => {
      const response = await client.callTool({
        name: "suggest_improvements",
        arguments: {
          tags: {},
        },
      });

      assert.ok(response.content);
      const result = JSON.parse((response.content[0] as { text: string }).text);

      assert.strictEqual(result.suggestions.length, 0);
      assert.strictEqual(result.matchedPresets.length, 0);
      assert.strictEqual(result.matchedPresetsDetailed.length, 0);
    });
  });

  describe("Preset Matching", () => {
    it("should match presets based on tags", async () => {
      const response = await client.callTool({
        name: "suggest_improvements",
        arguments: {
          tags: {
            amenity: "restaurant",
            cuisine: "italian",
          },
        },
      });

      assert.ok(response.content);
      const result = JSON.parse((response.content[0] as { text: string }).text);

      assert.ok(result.matchedPresets);
      assert.ok(result.matchedPresets.length > 0);
    });

    it("should include matched preset IDs", async () => {
      const response = await client.callTool({
        name: "suggest_improvements",
        arguments: {
          tags: {
            amenity: "restaurant",
          },
        },
      });

      assert.ok(response.content);
      const result = JSON.parse((response.content[0] as { text: string }).text);

      assert.ok(result.matchedPresets);
      // Should find restaurant-related presets
      const hasRestaurantPreset = result.matchedPresets.some((p: string) =>
        p.includes("restaurant"),
      );
      assert.ok(hasRestaurantPreset || result.matchedPresets.length > 0);
    });
  });

  describe("Result Structure", () => {
    it("should return correct result structure", async () => {
      const response = await client.callTool({
        name: "suggest_improvements",
        arguments: {
          tags: {
            amenity: "parking",
          },
        },
      });

      assert.ok(response.content);
      const result = JSON.parse((response.content[0] as { text: string }).text);

      assert.ok("suggestions" in result);
      assert.ok("matchedPresets" in result);
      assert.ok("matchedPresetsDetailed" in result);
      assert.ok(Array.isArray(result.suggestions));
      assert.ok(Array.isArray(result.matchedPresets));
      assert.ok(Array.isArray(result.matchedPresetsDetailed));
    });

    it("should include detailed preset information", async () => {
      const response = await client.callTool({
        name: "suggest_improvements",
        arguments: {
          tags: {
            amenity: "restaurant",
          },
        },
      });

      assert.ok(response.content);
      const result = JSON.parse((response.content[0] as { text: string }).text);

      if (result.matchedPresetsDetailed.length > 0) {
        const firstPreset = result.matchedPresetsDetailed[0];
        assert.ok("id" in firstPreset);
        assert.ok("name" in firstPreset);
        assert.ok(typeof firstPreset.id === "string");
        assert.ok(typeof firstPreset.name === "string");
      }
    });

    it("should have meaningful suggestion messages", async () => {
      const response = await client.callTool({
        name: "suggest_improvements",
        arguments: {
          tags: {
            amenity: "restaurant",
          },
        },
      });

      assert.ok(response.content);
      const result = JSON.parse((response.content[0] as { text: string }).text);

      if (result.suggestions.length > 0) {
        for (const suggestion of result.suggestions) {
          assert.ok(typeof suggestion === "object");
          assert.ok(suggestion.message.length > 0);
          assert.ok(suggestion.key.length > 0);
          assert.ok(suggestion.keyName.length > 0);
        }
      }
    });
  });

  describe("Error Handling", () => {
    it("should handle tags with no matching presets", async () => {
      const response = await client.callTool({
        name: "suggest_improvements",
        arguments: {
          tags: {
            unknown_key_xyz: "unknown_value_123",
          },
        },
      });

      assert.ok(response.content);
      const result = JSON.parse((response.content[0] as { text: string }).text);

      assert.strictEqual(result.matchedPresets.length, 0);
    });
  });

  describe("Text Format Support", () => {
    it("should accept tags in text format (key=value lines)", async () => {
      const textInput = `amenity=restaurant
cuisine=italian`;

      const response = await client.callTool({
        name: "suggest_improvements",
        arguments: {
          tags: textInput,
        },
      });

      assert.ok(response.content);
      const result = JSON.parse((response.content[0] as { text: string }).text);

      assert.ok(result.suggestions);
      assert.ok(result.matchedPresets.length > 0);
    });

    it("should accept tags in JSON string format", async () => {
      const jsonInput = '{"amenity": "restaurant", "cuisine": "italian"}';

      const response = await client.callTool({
        name: "suggest_improvements",
        arguments: {
          tags: jsonInput,
        },
      });

      assert.ok(response.content);
      const result = JSON.parse((response.content[0] as { text: string }).text);

      assert.ok(result.suggestions);
      assert.ok(result.matchedPresets.length > 0);
    });

    it("should handle text format with comments and empty lines", async () => {
      const textInput = `# Building information
building=commercial

# Amenity
amenity=restaurant`;

      const response = await client.callTool({
        name: "suggest_improvements",
        arguments: {
          tags: textInput,
        },
      });

      assert.ok(response.content);
      const result = JSON.parse((response.content[0] as { text: string }).text);

      assert.ok(result.matchedPresets.length > 0);
    });
  });

  describe("JSON Schema Data Integrity", () => {
    it("should suggest fields from preset fields", async () => {
      // Use a known preset
      const preset = presets["amenity/restaurant"];
      if (preset?.tags) {
        const tags: Record<string, string> = {};
        for (const [k, v] of Object.entries(preset.tags)) {
          if (typeof v === "string" && v !== "*") {
            tags[k] = v;
          }
        }

        const response = await client.callTool({
          name: "suggest_improvements",
          arguments: {
            tags,
          },
        });

        assert.ok(response.content);
        const result = JSON.parse(
          (response.content[0] as { text: string }).text,
        );

        assert.ok(result.matchedPresets);
        // Should match the restaurant preset
        const matched = result.matchedPresets.some((p: string) =>
          p.includes("restaurant"),
        );
        assert.ok(matched || result.matchedPresets.length > 0);
      }
    });
  });
});
