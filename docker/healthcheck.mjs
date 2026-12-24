import { readFileSync } from "node:fs";
import { get } from "node:http";
import { isIPv6 } from "node:net";

const { OSM_TAGGING_MCP_ALLOWED_HOSTS = "", OSM_TAGGING_MCP_PORT } =
  process.env;
// Over stdio no port is open. PID 1 is the server, or an init that carries its arguments.
if (
  /--transport[\0=]stdio(\0|$)/.test(readFileSync("/proc/1/cmdline", "utf8"))
) {
  process.exit(0);
}

// The server answers 403 to a Host it does not allow, so send an allowed one.
const name =
  OSM_TAGGING_MCP_ALLOWED_HOSTS.split(",")
    .map((name) => name.trim())
    .find(Boolean) ?? "localhost";
const host = isIPv6(name) ? `[${name}]` : name;

get(
  {
    host: "127.0.0.1",
    // Blank counts as unset, as in the server.
    port: OSM_TAGGING_MCP_PORT?.trim() || 3000,
    headers: { host },
  },
  (res) => process.exit(res.statusCode === 200 ? 0 : 1),
).on("error", () => process.exit(1));
