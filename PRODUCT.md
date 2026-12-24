# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

People and AI agents who work with OpenStreetMap tags (mappers, analysts, import
authors) and want to look them up or check them through an LLM client.

## Product Purpose

An MCP server that answers questions about OpenStreetMap tags and presets and
validates tag collections. The visual surfaces are the documentation site in
`docs/`, served by GitHub Pages, and the HTTP hello page.

## Positioning

- Deterministic: answers come from `@openstreetmap/id-tagging-schema`, with no AI
  inside the server.
- Offline: no requests to OpenStreetMap.
- Verifiable supply chain: npm provenance, attestations, SBOM, staged publishing.
- One-command start with `npx`, over stdio or HTTP.

## Operating Context

Used from MCP clients such as Claude Code and Claude Desktop. The HTTP transport
is configured through environment variables.

## Capabilities and Constraints

- Requires Node.js >= 26.
- A proof of concept: known gaps are listed in the usage docs.
- The HTTP transport has no authentication.
- Results over 2,000,000 characters are refused.
- Published as `@gander-mcp/osm-tagging-schema-mcp` and `osm-tagging-schema-mcp`.
- License: GPL-3.0.

## Evidence on Hand

- `README.md`, `CHANGELOG.md`, and `index.md` and `usage.md` in `docs/src/content/docs/`.
- No screenshots, logo, testimonials or usage figures. Do not invent them.

## Product Principles

1. Answer from the schema data only.
2. Keep the first run to one command.
3. State limits and gaps plainly.
4. Claim only what a user can verify.
