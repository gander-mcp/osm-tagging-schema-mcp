import { setImmediate } from "node:timers/promises";
import {
  type CallToolResult,
  McpServer,
  type ServerContext,
} from "@modelcontextprotocol/server";
import { clientAddress, LimitedError, type Limiter } from "./limits.ts";
import { prompts } from "./prompts/index.ts";
import { tools } from "./tools/index.ts";
import { version } from "./version.ts";

// Above the largest result within the tag limits seen so far (1.86 million characters).
export const MAX_RESULT_CHARS = 2_000_000;

// Above the largest valid call: compare_tags with two sets of 1000 tags (2005 elements).
// The SDK checks it before the schema, which runs ahead of the limiter and visits every entry.
const MAX_TOOL_INPUT_ELEMENTS = 5_000;

const toolError = (text: string): CallToolResult => ({
  content: [{ type: "text", text }],
  isError: true,
});

function capped(result: CallToolResult): CallToolResult {
  const length = result.content.reduce(
    (sum, item) => sum + (item.type === "text" ? item.text.length : 0),
    0,
  );
  return length > MAX_RESULT_CHARS
    ? toolError(
        `Result too large (${length} characters, limit ${MAX_RESULT_CHARS}). Narrow the input, e.g. fewer tags or a lower limit.`,
      )
    : result;
}

/** Create and configure the MCP server; `limiter` is set for the HTTP transport only. */
export function createServer(limiter?: Limiter, queueTimeoutMs = 0): McpServer {
  const server = new McpServer(
    {
      name: "osm-tagging-schema",
      version,
      websiteUrl: "https://github.com/gander-mcp/osm-tagging-schema-mcp",
      title: "OpenStreetMap Tagging Schema",
    },
    {
      capabilities: { tools: {}, prompts: {}, resources: {} },
      maxToolInputElements: MAX_TOOL_INPUT_ELEMENTS,
    },
  );

  for (const tool of tools) {
    server.registerTool(
      tool.name,
      tool.config(),
      async (args: Record<string, unknown>, ctx: ServerContext) => {
        let release: (() => void) | undefined;
        try {
          release = await limiter?.acquire(
            clientAddress.getStore(),
            queueTimeoutMs,
            ctx.mcpReq.signal,
          );
          // Handlers never wait for I/O: yield, so that other requests meet a taken slot.
          if (limiter) await setImmediate();
          return capped(await tool.handler(args, ctx));
        } catch (err) {
          if (err instanceof LimitedError) return toolError(err.message);
          throw err;
        } finally {
          release?.();
        }
      },
    );
  }

  for (const prompt of prompts) {
    server.registerPrompt(prompt.name, prompt.config(), prompt.handler);
  }

  const versionUri = "osm-tagging-schema-mcp://version";
  server.registerResource(
    "version",
    versionUri,
    { title: "Server version", mimeType: "text/plain" },
    async () => ({
      contents: [{ uri: versionUri, mimeType: "text/plain", text: version }],
    }),
  );

  return server;
}
