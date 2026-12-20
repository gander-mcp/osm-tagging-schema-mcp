# Project: OpenStreetMap Tagging Schema MCP Server

> **⚠️ IMPORTANT**: This document reflects the ACTUAL current state of the codebase.
> **Current Status**: 9 tools (optimized set) | All systems operational ✅ | Production-ready

## Project Overview

This is a Model Context Protocol (MCP) server built with TypeScript that provides tools for querying and validating OpenStreetMap (OSM) tags using the `@openstreetmap/id-tagging-schema` library.

**Development Status**: Production-ready with optimized tool set. Originally planned 14 tools, reduced to 7 after removing redundant functionality, expanded to 9 with addition of format conversion tools.

## Purpose

The MCP server exposes OpenStreetMap's tagging schema as a set of queryable tools, enabling AI assistants and applications to:
- Query available OSM tags and their possible values
- Discover tag parameters, constraints, and relationships
- Find compatible tags that work together
- Access preset configurations
- Identify deprecated keys/values and suggest replacements
- Validate tag collections for correctness

## Core Functionality

**Current Status**: 9 tools (optimized, complete set)

### Complete Tool Set (9 tools)

**Validation Tools** (3 tools):
- ✅ **validate_tag**: Validate a single tag key-value pair (includes deprecation checking)
- ✅ **validate_tag_collection**: Validate complete tag collections and report all issues
- ✅ **suggest_improvements**: Analyze tag collections and provide recommendations

**Tag Query Tools** (2 tools):
- ✅ **get_tag_values**: Retrieve all valid values for a tag key with descriptions
- ✅ **search_tags**: Search for tags by keyword

**Preset Tools** (2 tools):
- ✅ **search_presets**: Search for presets by name or tag filters
- ✅ **get_preset_details**: Get complete preset configuration including tags and fields

**Format Conversion Tools** (2 tools):
- ✅ **flat_to_json**: Convert flat text format (key=value per line) to JSON object - INPUT CONVERTER for AI workflows
- ✅ **json_to_flat**: Convert JSON object to flat text format (key=value per line) - OUTPUT CONVERTER for AI workflows

### Redundant Tools Removed

7 additional tools were considered but **intentionally not implemented** or **removed** due to redundancy:

**Not Implemented**:
- ~~get_tag_info~~ - Covered by `get_tag_values` and `search_tags`
- ~~get_related_tags~~ - Available via `search_presets` and `get_preset_details`
- ~~get_preset_tags~~ - Tag information in `get_preset_details` output
- ~~get_schema_stats~~ - Statistics derivable from existing tools
- ~~get_categories~~ - Category exploration via `search_presets`
- ~~get_category_tags~~ - Covered by `search_presets` filtering

**Merged into other tools**:
- ~~check_deprecated~~ - Merged into `validate_tag` (deprecation checking included in validation)

**Design Philosophy**: Maintain minimal, non-overlapping tool set rather than redundant convenience wrappers.

## Technical Stack

- **Runtime**: Node.js 24 or 26 (`engines`: `^24.0.0 || ^26.0.0`)
  - **CI/CD & Production**: Node.js 26 (every `setup-node` step sets `node-version: '26.15.1'` explicitly)
  - **Compatibility**: Node.js 24 verified by the `test` job matrix `[26.15.1, 24]`
  - **Development**: Node.js 24 or 26 (see `.nvmrc` for preferred)
  - **npm**: 10+ or 11+ (npm 11.6.4+ required for publishing workflow only)
- **Language**: TypeScript 5.x
- **Package**: @gander-mcp/osm-tagging-schema-mcp
- **MCP SDK**: @modelcontextprotocol/sdk ~1.x
- **Schema Library**: @openstreetmap/id-tagging-schema ~6.x
- **Testing**: Node.js native test runner with TDD methodology
- **Fuzzing**: fast-check (property-based testing) with CI integration
- **Code Quality**: BiomeJS (linting & formatting)
- **CI/CD**: GitHub Actions (automated testing, fuzzing, Docker builds)
- **Distribution**: npm registry (via npx), GitHub Container Registry (Docker images)

### Dependency Management

**Version Range Policy**: This project uses **tilde (`~`) version ranges** for all dependencies to ensure predictable updates.

- **Tilde (`~`)**: Restricts updates to patch-level only (e.g., `~4.20.6` allows `4.20.7` but not `4.21.0`)
- **Why not caret (`^`)**: Caret allows minor version updates which may introduce unexpected breaking changes
- **CRITICAL RULE**: When updating dependencies, **ALWAYS maintain the tilde (`~`) prefix**

**Examples:**
- ✅ Correct: `"tsx": "~4.20.6"` → `"tsx": "~4.21.0"` (tilde preserved)
- ❌ Incorrect: `"tsx": "~4.20.6"` → `"tsx": "^4.21.0"` (changed to caret)
- ❌ Incorrect: `"tsx": "~4.20.6"` → `"tsx": "4.21.0"` (removed tilde)

**Applies to:**
- All entries in `dependencies`
- All entries in `devDependencies`
- Automated dependency updates (Renovate, Dependabot, manual bumps)

## Development Methodology

### Test-Driven Development (TDD)
This project strictly follows TDD principles:
1. **Red**: Write a failing test first
2. **Green**: Write minimal code to make the test pass
3. **Refactor**: Improve code while keeping tests green
4. **Coverage**: Maintain >90% test coverage at all times

All features must have corresponding tests written BEFORE implementation.

### JSON Data Integrity Testing Standard

**CRITICAL**: All tools MUST be tested against the actual JSON data from `@openstreetmap/id-tagging-schema`.

#### Testing Requirements

1. **Unit Tests** (`tests/tools/*.test.ts`):
   - Import relevant JSON files: `presets.json`, `fields.json`, `preset_categories.json`
   - Use Node.js `with { type: "json" }` syntax for imports
   - Create "JSON Schema Validation" describe block
   - Verify tool outputs match JSON data exactly (counts, values, structure)

2. **Integration Tests** (`tests/integration/*.test.ts`):
   - Import same JSON files as unit tests
   - Create "JSON Schema Data Integrity" describe block
   - Verify MCP tool responses match JSON data through protocol layer

#### CRITICAL RULE: Individual Value Validation

**EVERY value MUST be validated individually** - this is a non-negotiable requirement for all tools.

**Requirements**:
1. **100% Coverage**: Tests MUST validate EVERY value from JSON data, not samples or subsets
2. **Individual Iteration**: Loop through each value and validate individually with `for...of` or similar
3. **NO Sampling**: Testing only subsets is NOT acceptable
4. **NO Hardcoded Values**: Tests MUST read ALL values dynamically from JSON files at runtime
5. **Bidirectional Validation**: Check ALL returned values exist in JSON AND all JSON values are returned

**Enforcement**: Any tool that does not validate EVERY individual value MUST be refactored to do so.

#### Elastic Testing Pattern (Dynamic Value Validation)

**ALL test assertions MUST use dynamic lookups from JSON files, NEVER hardcoded expected values.**

**WRONG** (Hardcoded values - breaks when schema updates):
```typescript
const name = loader.getPresetName("amenity/parking");
assert.strictEqual(name, "Parking Lot"); // ❌ Hardcoded expectation
```

**CORRECT** (Dynamic lookup - adapts to schema changes):
```typescript
import translations from "@openstreetmap/id-tagging-schema/dist/translations/en.json" with { type: "json" };

const name = loader.getPresetName("amenity/parking");
const expectedName = translations.en.presets.presets["amenity/parking"]?.name;
assert.ok(expectedName, "Translation should exist");
assert.strictEqual(name, expectedName, `Should match translation (${expectedName})`); // ✅ Dynamic
```

**Benefits**:
- Tests adapt automatically to schema updates
- No false test failures when upstream OSM data changes
- Tests validate actual behavior, not outdated expectations

#### Full Coverage Implementation Patterns

**Provider Pattern** - Testing ALL values from JSON data:
```typescript
// CORRECT: Test ALL presets
const allPresetIds = Object.keys(presets);
for (const presetId of allPresetIds) {
    const result = await getTool(presetId);
    const expected = presets[presetId];
    assert.deepStrictEqual(result, expected);
}
```

**WRONG Patterns to Avoid**:
```typescript
// ❌ Sampling - only tests subset
const sampleIds = allPresetIds.filter((_, idx) => idx % 10 === 0);
const sampleIds = allPresetIds.slice(0, 50);

// ❌ Hardcoded test cases - doesn't scale
const testCases = ["amenity/parking", "amenity/restaurant"];
```

**Generator Pattern** - Memory-efficient full coverage:
```typescript
function* presetProvider() {
    for (const [id, preset] of Object.entries(presets)) {
        yield { id, preset };
    }
}

for (const { id, preset } of presetProvider()) {
    // Test each preset
}
```

### Feature Implementation Requirements
Every feature implementation MUST follow this workflow:

1. **TDD Approach**: Write tests first, then implement code
2. **Test Coverage**: Include both unit and integration tests
3. **Pre-Push Validation**: Before pushing to remote repository, ensure:
   - ✅ All unit tests pass (`npm run test:unit`)
   - ✅ All integration tests pass (`npm run test:integration`)
   - ✅ Type checking passes (`npm run typecheck`)
   - ✅ Linting passes (`npm run lint`)
   - ✅ Build succeeds (`npm run build`)

**Do NOT push to remote if any test fails.** Fix issues locally first.

### CI/CD Pipeline
- **Automated Testing**: GitHub Actions runs Node.js tests on every push/PR
- **Fuzzing**: Property-based testing with fast-check runs on every push/PR and weekly
- **Code Quality**: BiomeJS checks for linting and formatting issues
- **Auto-PR Creation**: Automatic Pull Request creation for Conventional Commits branches (`feat/*`, `fix/*`, `ci/*`, ...)
- **Automatic Labeling**: srvaroa/labeler automatically manages PR/issue labels based on:
  - File changes (documentation, tests, core, docker, workflows, etc.)
  - PR size (small/medium/large/xlarge)
  - PR state (draft = work-in-progress)
  - Branch patterns (renovate/* = "renovate" label)
- **Renovate**: Automated dependency updates and security patches
- **Release**: Automated npm releases with semantic versioning
- **Distribution**: Package available via `npx` command
- **Docker Builds**:
  - Manual builds via workflow_dispatch after NPM publish (release builds): the version is the tag selected in "Use workflow from"; the optional `version` input overrides it, and a branch without `version` fails
  - Only the newest published release gets the `latest` image tag; older versions get only `X.Y.Z`
  - Tags created before this behavior keep the old workflow file, so rebuild old versions from a branch with the `version` input
  - Edge builds on master push for development testing

#### GitHub Actions Workflow Requirements

**CRITICAL**: All GitHub Actions workflows MUST follow these strict requirements:

1. **Version Pinning**: Pin ALL action versions with commit SHA (no floating versions)
2. **Package Manager**: Always use `npm` and `npx` (not yarn/pnpm)
3. **Node.js Version**: Always set `node-version: '26.15.1'` explicitly and use the bundled npm (no `npm install -g npm`); the only exception is the `test` job matrix `[26.15.1, 24]`
   - Note: npm 11.6.4+ is required for `npm publish --provenance` (SLSA attestations)
   - End users can use Node.js 24 or 26 with npm 10+ (engines allows both)
4. **No npm cache**: Forbidden to use `cache: npm` in setup-node (causes PR issues)

### Security Testing

**Status**: ✅ IMPLEMENTED - Property-based testing with fast-check

**Fuzz Targets** (3 components):
1. **Tag Parser** - Random string inputs, JSON parsing edge cases
2. **Tag Validation** - Random key-value pairs, deprecated tag handling
3. **Schema Loader** - Translation lookups, preset/field resolution

**Fuzzing Schedule**:
- **Pull Requests**: Fast fuzzing run
- **Push to Master**: Extended fuzzing with increased iterations
- **Weekly**: Scheduled extended fuzzing (Monday 2 AM UTC)

### Known Vulnerabilities

> **⚠️ TEMPORARY SECTION**: Delete when MCP SDK is patched and project upgrades to safe version.

**MCP TypeScript SDK - UriTemplate ReDoS (Issue #965)**

**Status**: ✅ **NOT VULNERABLE** - Project is safe

**Summary**:
- **Vulnerability**: ReDoS in `@modelcontextprotocol/sdk` affecting resource handlers with exploded URI templates (`{/path*}`, `{?query*}`)
- **This project**: Does NOT use resource handlers (only Tools and Prompts)
- **Affected code path**: Never executed in this codebase
- **Documentation**: See `SECURITY.md`

**Developer Guidelines**:
- **Current work**: No action needed - continue development normally
- **Future resources**: If implementing MCP resources, avoid exploded array patterns until SDK is patched
- **Monitoring**: Track https://github.com/modelcontextprotocol/typescript-sdk/issues/965

**Safe patterns** (when implementing resources in future):
- ✅ Simple variables: `{id}`, `{path}`
- ✅ Regular paths: `/users/{id}`
- ❌ Exploded arrays: `{/path*}`, `{?tags*}` (vulnerable)

**minimatch - ReDoS Vulnerabilities (CVE-2026-26996, CVE-2026-27903, CVE-2026-27904)**

**Status**: ✅ **NOT VULNERABLE** - Project uses minimatch 10.2.4 which contains all fixes

**Summary**:

| CVE | Description | Fixed in | Current |
|-----|-------------|---------|---------|
| CVE-2026-26996 | O(4^N) catastrophic backtracking from consecutive `*` wildcards | 10.2.1 | 10.2.4 ✅ |
| CVE-2026-27903 | Unbounded recursion from multiple non-adjacent `**` segments | 10.2.3 | 10.2.4 ✅ |
| CVE-2026-27904 | Catastrophic backtracking from nested extglobs | 10.2.3 | 10.2.4 ✅ |

- **This project**: minimatch 10.2.4 is a transitive dev dependency (`c8` → `glob` → `minimatch`)
- **Affected code path**: Only used during test coverage runs (dev-only); not in production runtime
- **Verification**: `npm audit` reports 0 vulnerabilities

**Developer Guidelines**:
- **Current work**: No action needed — already safe
- **Monitoring**: Renovate will automatically update minimatch when new versions are released

**node-tar - Path Traversal Vulnerabilities (CVE-2026-26960, CVE-2026-29786, CVE-2026-31802)**

**Status**: ✅ **NOT AFFECTED** - node-tar (`tar` npm package) is not in the dependency tree

**Summary**:

| CVE | Description | Fixed in |
|-----|-------------|---------|
| CVE-2026-26960 | Symlink chain allows hardlinks to escape extraction root | tar 7.5.8 |
| CVE-2026-29786 | Drive-relative hardlink targets bypass path validation | tar 7.5.10 |
| CVE-2026-31802 | Drive-relative symlink targets escape extraction directory | tar 7.5.11 |

- **This project**: Does NOT depend on the `tar` npm package (`grep '"tar"' package-lock.json` → no match)
- **Affected code path**: Never executed — tar extraction is never performed by this codebase

**Developer Guidelines**:
- **Current work**: No action needed
- **Future dependencies**: If adding a package that pulls in `tar`, ensure it resolves ≥ 7.5.11

**picomatch - ReDoS via Crafted Extglob Patterns (CVE-2026-33671)**

**Status**: ✅ **NOT AFFECTED** - picomatch is not in the dependency tree

**Summary**:
- **Vulnerability**: ReDoS in picomatch (versions < 4.0.4) when processing crafted extglob patterns using `+()` and `*()` quantifiers, causing catastrophic backtracking
- **Severity**: HIGH
- **This project**: Does NOT depend on picomatch (`grep "picomatch" package-lock.json` → no match)
- **Affected code path**: Never executed — picomatch is never installed or called

**Developer Guidelines**:
- **Current work**: No action needed
- **Future dependencies**: If adding a package that pulls in picomatch, ensure it resolves ≥ 4.0.4

**picomatch - Method Injection via POSIX Bracket Expressions (CVE-2026-33672)**

**Status**: ✅ **NOT AFFECTED** - picomatch is not in the dependency tree

**Summary**:
- **Vulnerability**: Method injection in picomatch (versions < 4.0.4) via POSIX bracket expressions (e.g., `[[:constructor:]]`) that reference inherited `Object.prototype` methods, causing incorrect glob matching
- **Severity**: MEDIUM
- **This project**: Does NOT depend on picomatch (`grep "picomatch" package-lock.json` → no match)
- **Affected code path**: Never executed — picomatch is never installed or called

**Developer Guidelines**:
- **Current work**: No action needed
- **Future dependencies**: If adding a package that pulls in picomatch, ensure it resolves ≥ 4.0.4

**brace-expansion - Infinite Loop from Zero Step Value (CVE-2026-33750)**

**Status**: ✅ **NOT VULNERABLE** - Project uses brace-expansion 5.0.5 which contains the fix

**Summary**:
- **Vulnerability**: A brace pattern with zero step value (e.g., `{1..2..0}`) causes infinite loop in brace-expansion (versions < 5.0.5)
- **Severity**: MEDIUM
- **Fixed in**: 5.0.5 (also 3.0.2, 2.0.3, 1.1.13)
- **This project**: brace-expansion 5.0.5 is a transitive dev dependency (`c8` → `test-exclude` → `minimatch` → `brace-expansion`)
- **Affected code path**: Only used during test coverage runs (dev-only); not in production runtime
- **Verification**: `npm audit` reports 0 vulnerabilities

**Developer Guidelines**:
- **Current work**: No action needed — already safe
- **Monitoring**: Renovate will automatically update brace-expansion when new versions are released

**zlib - Buffer Overflow in untgz Utility (CVE-2026-22184)**

**Status**: ✅ **NOT AFFECTED** - zlib is not in the npm dependency tree

**Summary**:
- **Vulnerability**: Global buffer overflow in zlib's `untgz` command-line utility (versions ≤ 1.3.1.2) via unbounded `strcpy()` in `TGZfname()`
- **This project**: Does NOT depend on zlib as an npm package (`grep "zlib" package-lock.json` → no match)
- **Affected code path**: Never executed — the vulnerable utility is never installed or called
- **Additional note**: Even if zlib were present, the vulnerability is in a standalone CLI tool (`untgz`), not the zlib library API consumed by Node.js

**Developer Guidelines**:
- **Current work**: No action needed
- **Future dependencies**: If adding a package that pulls in zlib, verify it ships ≥ 1.3.1.3

### E2E Package Testing

**Status**: ✅ IMPLEMENTED - End-to-end package build and runtime tests

**Test Coverage**:
1. **Package Build Verification** - Creates and verifies package tarball
2. **Package Installation Testing** - Installs in isolated environment
3. **STDIO Transport Testing** - Tests default transport mode
4. **HTTP Transport Testing** - Tests production deployment scenario with health checks

## Architecture

### File Organization

**One Tool, One File**: Each MCP tool is implemented in a separate file with corresponding test files. This ensures clarity, maintainability, scalability, and testability.

```
src/
├── index.ts                         # MCP server entry point
├── metadata.ts                      # ✅ Centralized metadata for tools/prompts/resources
├── tools/                           # Tool implementations (one file per tool)
│   ├── index.ts                     # Tool registry exports
│   ├── types.ts                     # Shared type definitions
│   ├── get-preset-details.ts        # ✅ Preset tool
│   ├── get-tag-values.ts            # ✅ Tag query tool
│   ├── json-to-flat.ts              # ✅ Format conversion tool
│   ├── search-presets.ts            # ✅ Preset tool
│   ├── search-tags.ts               # ✅ Tag query tool
│   ├── suggest-improvements.ts      # ✅ Validation tool
│   ├── validate-tag.ts              # ✅ Validation tool
│   └── validate-tag-collection.ts   # ✅ Validation tool
├── prompts/                         # Prompt implementations
│   └── index.ts                     # All prompts defined here
├── utils/                           # Helper functions
│   ├── schema-loader.ts             # Schema loader with caching
│   ├── logger.ts                    # Configurable logging
│   └── tag-parser.ts                # Text/JSON tag parser
└── types/                           # TypeScript type definitions
    ├── index.ts                     # Core type definitions
    └── tool-definition.ts           # OsmToolDefinition interface
tests/
├── tools/                           # Unit tests (one file per tool)
├── integration/                     # Integration tests (one file per tool)
├── prompts/                         # Prompt tests
├── utils/                           # Utility tests
├── e2e/                             # End-to-end tests
└── fuzz/                            # Fuzz tests
```

### Centralized Metadata System

**Status**: ✅ IMPLEMENTED - All tool and prompt descriptions centralized

All user-facing text (descriptions, parameter labels, instructions) is centralized in `src/metadata.ts`:

**Benefits**:
- **Easier Maintenance**: Update descriptions in one place
- **Consistency**: Ensures all tools use the same terminology
- **Translation Ready**: Metadata file is separate from code logic
- **MCP SDK 1.25 Ready**: Includes structure for resources, elicitation, sampling, and roots

**Metadata Structure**:
```typescript
// Tools metadata - descriptions and parameter info for all 10 tools
export const toolsMetadata: Record<string, ToolMetadata> = { ... }

// Prompts metadata - descriptions and parameter info for all 5 prompts
export const promptsMetadata: Record<string, PromptMetadata> = { ... }

// Resources metadata - empty structure ready for implementation
export const resourcesMetadata: Record<string, ResourceMetadata> = { ... }

// MCP SDK 1.25 capabilities - empty structures for future features
export const samplingMetadata: Record<string, SamplingMetadata> = { ... }
export const elicitationMetadata: Record<string, ElicitationMetadata> = { ... }
export const rootsMetadata: Record<string, RootsMetadata> = { ... }
```

**Usage Pattern**:
```typescript
// Tools and prompts use metadata instead of hardcoded descriptions
config: () => {
    const metadata = getToolMetadata("tool_name");
    return {
        description: metadata.description,
        inputSchema: {
            param: z.string().describe(metadata.parameters.param.description)
        }
    };
}
```

### Architectural Layers

The server follows a modular architecture with distinct layers:
1. **Metadata Layer**: Centralized descriptions and labels (`src/metadata.ts`)
2. **Schema Layer**: Loads and indexes the tagging schema
3. **Tool Layer**: Implements MCP tools that query the schema (one file per tool)
4. **Prompt Layer**: Implements MCP prompts for guided workflows
5. **Validation Layer**: Provides tag validation logic
6. **Server Layer**: MCP server setup and tool/prompt registration

### Naming Conventions

- **Tool files**: `kebab-case` matching tool name
- **Test files**: Tool name + `.test.ts` suffix
- **Shared types**: Grouped in `tools/types.ts` to avoid duplication
- **Tool ordering**: Tools returned in **alphabetical order** by name for API predictability

## MCP SDK Tool Structure

**Status**: ✅ IMPLEMENTED - Using modern MCP SDK tool registration API

All tools implement the `OsmToolDefinition` interface with:

1. **name**: Tool identifier (e.g., "get_tag_info")
2. **config()**: Returns tool configuration with inputSchema (Zod validation)
3. **handler**: Async function with parameter destructuring

### Tool Registration Pattern

```typescript
// Current implementation in src/index.ts
for (const tool of tools) {
    mcpServer.registerTool(tool.name, tool.config(), tool.handler);
}
```

### Adding New Tools

1. **Add metadata**: Add tool metadata to `src/metadata.ts` in `toolsMetadata` object
2. **Create tool file**: `src/tools/tool-name.ts`
3. **Implement OsmToolDefinition interface** using `getToolMetadata()` in config()
4. **Export tool**: Add to `src/tools/index.ts`
5. **Write tests**: Unit and integration tests

## Data Sources and Usage

### Schema Data Files

| File | Purpose | Usage in Project |
|------|---------|------------------|
| `presets.json` | Feature presets with tags, geometry, fields | ✅ Core data - ALL tools |
| `fields.json` | Tag field definitions (types, options, validation) | ✅ Core data - ALL tools |
| `translations/en.json` | UI strings: names, labels, descriptions | ⚠️ LIMITED - 2 tools only |
| `deprecated.json` | Deprecated tag mappings | ✅ Validation tools |
| `preset_categories.json` | Category membership | ✅ Category tools |

**IMPORTANT**: Files are **complementary** - each contains unique data that cannot be replaced by others.

### Validation Tools - MCP Server Context

**Purpose**: This is an **MCP server for AI assistants**, not a form-building UI like iD editor.

**Key difference**:
- **Form-based editors**: Validation = "what to show, when to show, how to show"
- **MCP server**: Validation = "data quality analysis, education, error detection"

#### Use Cases for AI Assistants

1. **Educational/Explaining**: "Can I use amenity=parking_lot?" → AI uses validate_tag → "Doesn't exist, did you mean amenity=parking?"
2. **Data Quality Analysis**: Analyze OSM exports for deprecated tags and issues
3. **Code Review/Import Validation**: Detect typos in import scripts
4. **Data Completeness Check**: Suggest missing common tags

## Development Status

**Current Phase: Phase 8 - COMPLETE ✅**

**Status**: Production-ready MCP server with 9 optimized tools providing complete OSM tagging schema functionality with full localization support and format conversion.

### Phase Summary

**Phase 1: Project Setup ✅ COMPLETE**
- TypeScript project structure, dependencies, BiomeJS, CI/CD pipeline, MCP server implementation

**Phase 2: Schema Integration ✅ COMPLETE**
- Type definitions, schema loader, caching, indexing system, query operations

**Phase 3: Core Tool Implementation ✅ COMPLETE (7 tools)**
- All 7 tools implemented with full test coverage
- 7 additional tools deemed redundant and not implemented
- Design favors composition over convenience wrappers

**Phase 4: Testing ✅ COMPLETE**
- Comprehensive test suite for all tools
- Unit, integration, and e2e package tests
- All tests passing with real OpenStreetMap data

**Phase 5: Documentation ✅ COMPLETE**
- Comprehensive user and developer documentation
- API documentation framework
- Installation, configuration, usage, troubleshooting guides

**Phase 6: Optimization & Polish ✅ COMPLETE**
- Schema loading optimization, logging support, package size optimization

**Phase 7: Distribution & Deployment ✅ COMPLETE**
- ✅ **NPM Publishing**: Package published with SLSA Level 3 provenance and SBOM
- ✅ **Docker Support**: Dual Dockerfile strategy (release vs development builds)
  - Release builds use shared `dist/` artifact from NPM publish
  - Development builds use multi-stage TypeScript compilation
  - Single-arch image (amd64), image signing (Cosign)
- ✅ **Shared Build Artifact**: NPM and Docker use identical compiled code
  - `dist.tar.gz` attached to GitHub Releases
  - Complete provenance chain: Docker → dist.tar.gz → NPM (SLSA Level 3)
- ✅ **Container Registry**: Images published to GitHub Container Registry (ghcr.io)
- ✅ **Security Scanning**: Trivy vulnerability scanning, security reports
- ✅ **Transport Protocols**: stdio (default), HTTP for web clients
- ✅ **Docker Deployment**: Container-based deployment with health checks
- ✅ **Health Checks**: `/health` (liveness), `/ready` (readiness), and `/version` (version info) endpoints
- ✅ **Release Management**: Manual release workflows triggered via GitHub Actions

**Phase 8: Schema Builder API Refactor ✅ COMPLETE**
- Full localization support across all tools
- Structured responses with human-readable names
- Complete API documentation for all tools

### Current Status

**All Systems Operational** ✅:
- Build: Passing
- Tests: All passing
- Type checking: No errors
- Linting: Clean

**Architecture Status**:
- ✅ **Modern MCP SDK**: Using `McpServer` class
- ✅ **Modular Architecture**: One file per tool
- ✅ **Alphabetical Tool Ordering**: Predictable API
- ✅ **Optimized Tool Set**: 7 non-redundant tools providing complete functionality

## Distribution & Deployment

### NPM Publishing ✅ IMPLEMENTED

**Status**: Full implementation with SLSA Level 3 attestations

- **GitHub Actions Workflow**: Manual publishing via `publish-npm.yml` (workflow_dispatch, version read from package.json)
- **NPM Provenance**: Build provenance attestations linking to GitHub Actions builds
- **SLSA Level 3 Attestations**: Comprehensive build provenance with SBOM
- **Security Documentation**: Complete user and maintainer guides
- **Release Workflows**: `prepare-release.yml`, `publish-npm.yml`, `publish-docker.yml` (all triggered manually via workflow_dispatch)

### Container Images ✅ IMPLEMENTED

**Status**: Full implementation with security scanning and image signing

- **GitHub Container Registry (ghcr.io)**: Single-arch image (amd64)
- **Image Scanning**: Automated vulnerability scanning with Trivy
- **Image Signing**: Cosign keyless signatures for verification
- **Versioning Strategy**: Semantic versions, latest stable, development edge

### Transport Protocols ✅ IMPLEMENTED

**Supported Transports**:

1. **stdio (Standard Input/Output)** ✅
   - Default transport for MCP clients
   - Use case: CLI tools, Claude Desktop integration

2. **HTTP Streamable** ✅
   - HTTP-based streaming with Server-Sent Events
   - Stateful session management with UUID session IDs
   - Keep-alive ping messages to prevent timeouts
   - Use case: Web applications, API gateways, scalable deployments

### Public Service Deployment ✅ IMPLEMENTED

**Health Check Endpoints**:
- **Liveness probe**: `/health` endpoint returns server status
- **Readiness probe**: `/ready` endpoint validates schema loaded
- **Version info**: `/version` endpoint returns application version and build timestamp

**Docker Deployment Options**:
- **Production**: Latest stable image, resource limits, security hardening
- **Development**: Edge builds with debug logging
- **Testing**: Local image builds for validation

## Future Enhancements

Based on analysis of [schema-builder](https://github.com/ideditor/schema-builder), the following enhancements are planned:

1. **Enhanced Tag Validation**: Geometry constraints, prerequisite tag validation, field type constraints
2. **Field Inheritance Resolution**: Complete field lists including inherited fields from parent presets
3. **Conditional Field Analysis**: Dynamic field visibility based on tag values
4. **Advanced Deprecation Transformations**: Complex tag splitting and recombination
5. **Tag Quality Scoring**: Score tag completeness and quality for features

**Implementation Priority**:
- Phase 3.3: Enhanced validation, basic deprecation improvements
- Phase 5+: Field inheritance, conditional analysis, quality scoring

**Compatibility**: All enhancements are additive - existing tools remain unchanged, no breaking changes.

## Development Workflow

This project follows an **intent-based workflow** organized around features, not individual commands.

### Workflow Principles

1. **Clean State Before New Work**: When instructed to "refresh" or "clean", switch to master, pull latest, read CLAUDE.md
2. **Feature Branch Creation**: Create branch ONLY when instructed to push changes. Branch naming: `<type>/<short-description>`, where `<type>` is a Conventional Commits type (e.g. `ci/release-workflow-inputs`); `claude/*` branches are forbidden
3. **Feature Branch Lifecycle**: Continue using same branch for all related changes until explicitly told "new feature"
4. **Testing Requirements**: Run tests for code changes, skip for documentation-only changes

### Intent-Based Actions

- **Refresh/Clean Environment**: Delete local branches, checkout master, pull latest, read CLAUDE.md
- **Push/Send Changes**: Create/update feature branch, commit and push changes
- **Start New Feature**: Perform refresh workflow, begin new feature work locally

## License

GNU General Public License v3.0 (GPL-3.0)

## Key Resources

- MCP Documentation: https://modelcontextprotocol.io
- OpenStreetMap Tagging Schema: https://github.com/openstreetmap/id-tagging-schema
- OSM Wiki Tags: https://wiki.openstreetmap.org/wiki/Tags

