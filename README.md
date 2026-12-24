# OSM Tagging Schema MCP

An [MCP](https://modelcontextprotocol.io) server that lets an LLM client query and
validate [OpenStreetMap](https://www.openstreetmap.org) tags against the official
[tagging schema](https://github.com/openstreetmap/id-tagging-schema). It is a
proof of concept with
[known gaps](https://gander-mcp.github.io/osm-tagging-schema-mcp/usage.html#what-works-and-what-doesnt).

This describes version 4.0.0 and newer.

Add it to Claude Code (requires Node.js >= 26):

```sh
claude mcp add osm-tagging -- npx -y @gander-mcp/osm-tagging-schema-mcp
```

To run it over HTTP in Docker, see
[Behind a reverse proxy](https://gander-mcp.github.io/osm-tagging-schema-mcp/usage.html#behind-a-reverse-proxy).
The HTTP transport has no authentication.

**[Documentation](https://gander-mcp.github.io/osm-tagging-schema-mcp/)** ·
[Migrating to 4.0.0](https://gander-mcp.github.io/osm-tagging-schema-mcp/usage.html#migrating-to-400) ·
[Development](https://github.com/gander-mcp/osm-tagging-schema-mcp/blob/main/DEVELOPMENT.md) ·
[GPL-3.0](https://github.com/gander-mcp/osm-tagging-schema-mcp/blob/main/LICENSE)
