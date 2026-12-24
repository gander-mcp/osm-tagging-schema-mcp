---
title: OSM Tagging Schema MCP
# The page title equals the site title; without this the tab shows it twice.
head:
  - tag: title
    content: OSM Tagging Schema MCP
---

Query and validate OpenStreetMap tags from your LLM client.

:::note
These docs describe version 4.0.0 and newer. If
`npm view @gander-mcp/osm-tagging-schema-mcp version` shows an older one, 4.0.0
is not released yet and the commands here do not work as described.
:::

## Install

Requires Node.js >= 26.

Add the server to Claude Code:

```sh
claude mcp add osm-tagging -- npx -y @gander-mcp/osm-tagging-schema-mcp
```

Check it with `claude mcp list`: `osm-tagging` should show as connected.

For Claude Desktop, open **Settings → Developer → Edit Config** from the system
menu bar, add the block below, then quit Claude Desktop completely and reopen it.
Other MCP clients that read an `mcpServers` block take the same entry.

```json
{
  "mcpServers": {
    "osm-tagging": {
      "command": "npx",
      "args": ["-y", "@gander-mcp/osm-tagging-schema-mcp"]
    }
  }
}
```

If the file already has `mcpServers`, add only the `osm-tagging` entry inside it.
[HTTP transport and other options](/osm-tagging-schema-mcp/usage.html).

## Ask, and the schema answers

Type, for example:

- Is `amenity=parking_lot` a valid tag?
- Which values does `cuisine` take?
- What is missing from `amenity=restaurant, name=Example`?

The model calls tools such as `validate_tag` or `suggest_improvements` and
explains the result.

## Why this server

- **Deterministic:** every answer comes from the schema data of
  [`@openstreetmap/id-tagging-schema`](https://github.com/openstreetmap/id-tagging-schema).
  No AI inside the server.
- **Offline:** the server does not contact OpenStreetMap.
- **Verifiable:** releases are staged on npm with provenance, attestations and
  an SBOM.
- **One command:** `npx`, over stdio or HTTP.

## Before you rely on it

- This project is a proof of concept with
  [known gaps](/osm-tagging-schema-mcp/usage.html#what-works-and-what-doesnt),
  mainly in deprecated tag detection and search.
- The HTTP transport has **no authentication**. Keep it on localhost, or put it
  behind your own TLS reverse proxy and access control.

## More

- [Usage and configuration](/osm-tagging-schema-mcp/usage.html)
- [Source on GitHub](https://github.com/gander-mcp/osm-tagging-schema-mcp)
