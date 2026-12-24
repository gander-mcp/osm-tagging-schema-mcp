/**
 * Tool registry - exports all tools as OsmToolDefinition array
 */

import type { OsmToolDefinition } from "../types/index.ts";
import CompareTags from "./compare-tags.ts";
import FlatToJson from "./flat-to-json.ts";
import GetPresetDetails from "./get-preset-details.ts";
import GetTagValues from "./get-tag-values.ts";
import JsonToFlat from "./json-to-flat.ts";
import SearchPresets from "./search-presets.ts";
import SearchTags from "./search-tags.ts";
import SuggestImprovements from "./suggest-improvements.ts";
import ValidateTag from "./validate-tag.ts";
import ValidateTagCollection from "./validate-tag-collection.ts";

/**
 * All available tools using new OsmToolDefinition interface
 * Sorted alphabetically by name for consistent ordering
 */
// biome-ignore lint/suspicious/noExplicitAny: Heterogeneous array of tools with different input schemas
export const tools: OsmToolDefinition<any>[] = [
  CompareTags,
  FlatToJson,
  GetPresetDetails,
  GetTagValues,
  JsonToFlat,
  SearchPresets,
  SearchTags,
  SuggestImprovements,
  ValidateTag,
  ValidateTagCollection,
];
