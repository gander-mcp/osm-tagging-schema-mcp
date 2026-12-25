---
title: Usage
---

An [MCP](https://modelcontextprotocol.io) server that lets an LLM client query and
validate OpenStreetMap tags against the official tagging schema.
[Source on GitHub](https://github.com/gander-mcp/osm-tagging-schema-mcp).

:::note
These docs describe version 4.0.0 and newer. If
`npm view @gander-mcp/osm-tagging-schema-mcp version` shows an older one, 4.0.0
is not released yet and the commands here do not work as described.
:::

## Project status

This project is a **Proof of Concept**. It gives real value in some areas and has known gaps in others, both described honestly below.

- It works with the latest tagging schema, `@openstreetmap/id-tagging-schema` **v7**.
- A better replacement tool is being worked on. It will arrive later than originally planned, and no date is promised.

Bug reports and ideas: open an [issue](https://github.com/gander-mcp/osm-tagging-schema-mcp/issues) or start a [discussion](https://github.com/gander-mcp/osm-tagging-schema-mcp/discussions).

## Install

Requires **Node.js >= 26**. Nothing to install up front, `npx` downloads the package
(also published as `osm-tagging-schema-mcp`):

`stdio`:

```sh
npx -y @gander-mcp/osm-tagging-schema-mcp
```

HTTP, at `http://127.0.0.1:3000/mcp`:

```sh
npx -y @gander-mcp/osm-tagging-schema-mcp --transport http
```

## Connect to Claude

### stdio

Claude Code starts the server itself:

```sh
claude mcp add osm-tagging -- npx -y @gander-mcp/osm-tagging-schema-mcp
```

Or with Docker:

```sh
claude mcp add osm-tagging -- docker run -i --rm --no-healthcheck ghcr.io/gander-mcp/osm-tagging-schema-mcp:latest --transport stdio
```

Claude Desktop, in `claude_desktop_config.json`:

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

### HTTP

Start the server and keep it running, then add it to Claude Code:

```sh
npx -y @gander-mcp/osm-tagging-schema-mcp --transport http
```

```sh
claude mcp add --transport http osm-tagging http://127.0.0.1:3000/mcp
```

Open `http://127.0.0.1:3000/` in a browser to see a hello page with the
`claude mcp add` command for the address you used. `GET /health` answers once the
server is ready.

**The HTTP transport has no authentication.** To expose it beyond localhost, see
[Behind a reverse proxy](#behind-a-reverse-proxy).

## Tools

Arguments marked with `?` are optional. `tags` arguments take a JSON object, a
JSON string or `key=value` lines; `json_to_flat` takes only the first two.

| Tool | Arguments | What it does |
| --- | --- | --- |
| `compare_tags` | `oldTags`, `newTags`, `options?` (`diffFormat`, `showUnchanged`) | Added, removed and changed tags between two sets |
| `flat_to_json` | `tags` (`key=value` lines) | Converts text to a JSON object |
| `get_preset_details` | `presetId` | Tags, geometry and fields of one preset |
| `get_tag_values` | `tagKey`, `options?` (`limit`) | Values of a key, with names |
| `json_to_flat` | `tags` | Converts tags to `key=value` lines |
| `search_presets` | `keyword`, `geometry?`, `limit?` | Finds presets |
| `search_tags` | `keyword`, `limit?` | Finds keys and values, at most 200 |
| `suggest_improvements` | `tags`, `options?` (`summary`, `limit`) | Suggests missing tags |
| `validate_tag` | `key`, `value` | Checks one tag, deprecation included |
| `validate_tag_collection` | `tags`, `options?` (`summary`, `verbose`) | Checks a set of tags |

## Prompts

| Prompt | Arguments |
| --- | --- |
| `explore-category` | `category`, `geometryType?` |
| `find-preset` | `featureDescription` |
| `improve-tags` | `currentTags` |
| `learn-tag` | `tagKey` |
| `validate-osm-feature` | `featureType`, `tags` |

A prompt argument is at most 255 characters long (`featureType`, `tagKey`,
`category`), 1000 (`featureDescription`) or 20,000 (`tags`, `currentTags`). A
`search_tags` keyword is at most 255 characters.

## What works and what doesn't

The tool has limitations. Know what to expect before relying on it: it answers from the schema data only, and a part of the tags that exist in the wild or on the OSM wiki is not covered.

| Tool                      | Works                                                                                   | Limitations                                                                                                          |
|---------------------------|-----------------------------------------------------------------------------------------|----------------------------------------------------------------------------------------------------------------------|
| `validate_tag`            | Popular tags accepted (100%), almost no false `deprecated` alarms (99.2%)               | Detects only ~20% of wiki-deprecated tags; typos and foreign values are accepted as valid (custom tags are allowed); `railway=platform` and `railway=station` are wrongly flagged as deprecated |
| `validate_tag_collection` | Consistent with `validate_tag` (100%)                                                   | Same gaps as `validate_tag`; control characters are not reported                                                      |
| `suggest_improvements`    | Preset matched for 92% of popular tags                                                  | Typos and foreign values usually yield suggestions, not a problem report                                              |
| `get_tag_values`          | 97% of taginfo values present; bad keys and limits rejected                             | A few taginfo values are missing from the lists                                                                       |
| `search_tags`             | Finds 60% of keys by name                                                               | No typo tolerance despite the fuzzy-matching description; keys with a colon (`addr:street`) are often missed; `limit` of 0 or negative not always rejected; `access` returns a `keyMatches` item without `key` |
| `search_presets`          | Preset found for 69% of popular tags (56% in top 3)                                     | Multi-word queries (`bicycle parking`) can return nothing; weak ranking; `limit` of 0 or negative not always rejected |
| `get_preset_details`      | Preset exists for 93% of popular tags; unknown ids always rejected                      | Some popular tags (e.g. `historic=*`, `craft=grinding_mill`, `railway=stop`) have no preset                           |
| `compare_tags`            | Matches local computation (100%); text and JSON input give identical output             | Compares any tag sets, so it never says a tag is wrong; only malformed input is rejected                              |
| `flat_to_json`            | Lossless, including `;`, spaces, `=`, Unicode, `:` and `/`                              | Duplicate keys and control characters are accepted silently                                                           |
| `json_to_flat`            | Lossless round-trip (100%); bad input rejected                                          | Keys are not sorted alphabetically, input order is kept                                                               |

Tag collections are limited to 1000 tags, and each key and value to 255 characters.

Across all tools, invalid input never crashed the server: errors are readable or the result is an empty list.

## Server version

Read the resource `osm-tagging-schema-mcp://version` to get the version of the
running server, as plain text. How to read a resource depends on your client.

## Configuration

Environment variables of the HTTP transport. A limit of `0` is off, except
`OSM_TAGGING_MCP_MAX_QUEUE`, where `0` means no queue. An invalid value stops the
start.

| Variable | Default | Description |
| --- | --- | --- |
| `OSM_TAGGING_MCP_HOST` | `127.0.0.1` | Bind address (`0.0.0.0` in the image) |
| `OSM_TAGGING_MCP_PORT` | `3000` | Port |
| `OSM_TAGGING_MCP_ALLOWED_HOSTS` | loopback names | Comma-separated hostnames accepted in `Host` and `Origin` |
| `OSM_TAGGING_MCP_MAX_CONCURRENT` | `2` | Tool calls running at once, all clients together |
| `OSM_TAGGING_MCP_MAX_QUEUE` | `16` | Calls that may wait for a free slot; more are refused as busy |
| `OSM_TAGGING_MCP_MAX_PER_CLIENT` | `4` | Tool calls of one client address running or waiting at once |
| `OSM_TAGGING_MCP_IP_INTERVAL_MS` | `0` (off) | Minimum time between tool calls of one client address |
| `OSM_TAGGING_MCP_TRUST_PROXY` | `0` (off) | Number of proxies in front of the server; the client is that many entries from the right of `X-Forwarded-For` (`true` means 1) |

## Behind a reverse proxy

The HTTP transport listens on `127.0.0.1:3000` and accepts only loopback names
(`localhost`, `127.0.0.1`, `[::1]`). In a container, set two variables:

- `OSM_TAGGING_MCP_HOST=0.0.0.0`, so the proxy can reach the server.
- `OSM_TAGGING_MCP_ALLOWED_HOSTS`, the public names clients use.

The list applies to both `Host` and `Origin`, on every bind address. Ports are
ignored. It replaces the loopback names, so add `localhost` to it if a local
health check needs it (the [Docker image](#docker-image) does not). A browser-based client on another domain needs that
domain in the list too. Other names get `403`.

**The server has no authentication.** Anyone who can reach the public name can
use it, unless the proxy or tunnel restricts access.

The server can limit its clients itself; the limits count only tool calls (the
handshake and listing are never limited). The concurrency limit and the cap per
address are on by default, the interval per address is off:

- `OSM_TAGGING_MCP_MAX_CONCURRENT` (default 2) caps the calls that run at once.
  Extra calls wait in a queue of `OSM_TAGGING_MCP_MAX_QUEUE` (default 16), for at
  most 55 seconds. Addresses take turns: the second waiting call of one address
  starts after the first of every other. A full queue makes room for an address
  that holds fewer running and waiting calls than another: the latest waiting call
  of the address holding the most gets the "busy" error. Otherwise the new call
  gets it at once.
- One address runs at most one call less than `OSM_TAGGING_MCP_MAX_CONCURRENT`, and
  at least one; its other calls wait without holding back other addresses. With
  the default 2, the calls of one client run one after another.
- `OSM_TAGGING_MCP_MAX_PER_CLIENT` (default 4) refuses a call from an address that
  already has this many running or waiting.
- `OSM_TAGGING_MCP_IP_INTERVAL_MS` refuses a call that comes sooner than this after
  the last accepted call of the same address, with the seconds to wait.
- Behind a proxy every client has the proxy's address, so they would all share
  one cap and one interval. Users behind one public address share them too. Set `OSM_TAGGING_MCP_TRUST_PROXY` to the number of proxies in front
  of the server. Each proxy appends the address it saw to `X-Forwarded-For`, so
  the client is the entry that many places from the right; entries to its left
  can be forged and are never used. One proxy gives `1`; Cloudflare in front of
  Traefik gives `2`. A header with fewer entries falls back to the connection
  address. Set it only when the server can be reached through the proxies alone.
  To find the number, put a `traefik/whoami` container behind the same route and
  read its `X-Forwarded-For`: your address is the entry to count.

An IPv6 client counts as its whole /64 network. The counters live in one process, so several replicas each count on their own.
You can also limit requests per client at the proxy, as the Traefik and nginx
examples do, both their rate and how many are open at once. The Caddy and
DockFlare examples limit neither.

The server also has fixed limits, for every request:

- A request body over 1 MiB gets `413`. A JSON-RPC batch gets `400`.
- `subscriptions/listen` is refused: the server publishes no change events.
- At most 256 connections are open at once; more are closed.
- With `OSM_TAGGING_MCP_TRUST_PROXY` at 0, one client address (an IPv6 /64) holds at
  most 32 of them; loopback addresses are exempt. Behind a proxy, set the
  variable: otherwise all clients share the proxy's 32. Docker's userland proxy
  can also show every client as one bridge address. With a trusted proxy there is
  no such cap, so limit open requests per client at the proxy. Many addresses can
  still fill all 256.
- A request not fully received within 30 seconds closes its connection. A tool
  call may take longer than that.
- A response still open after 60 seconds closes its connection, keep-alive data
  or not. This holds for every path.
- HTTP pipelining is not supported: a request sent before the previous response
  has ended closes the connection. Keep-alive is fine.

The examples serve `https://mcp.example.com/mcp`; replace the name with yours.

### Docker image

Each release publishes `ghcr.io/gander-mcp/osm-tagging-schema-mcp` for `linux/amd64`,
tagged with the version; `latest` is the newest release. The Traefik and nginx
examples pin a version: to update, change it and run `docker compose up -d`.

To check that an image was built by this repository's release workflow, on
`main` or a release tag:

```sh
gh attestation verify oci://ghcr.io/gander-mcp/osm-tagging-schema-mcp:4.0.0 \
  --repo gander-mcp/osm-tagging-schema-mcp \
  --cert-identity-regex '^https://github\.com/gander-mcp/osm-tagging-schema-mcp/\.github/workflows/docker\.yml@refs/(heads/main|tags/v[0-9]+\.[0-9]+\.[0-9]+)$'
```

Images are also signed with keyless [Sigstore cosign](https://docs.sigstore.dev/).
To verify the signature without the GitHub CLI:

```sh
cosign verify ghcr.io/gander-mcp/osm-tagging-schema-mcp:4.0.0 \
  --certificate-identity-regexp '^https://github\.com/gander-mcp/osm-tagging-schema-mcp/\.github/workflows/docker\.yml@refs/(heads/main|tags/v[0-9]+\.[0-9]+\.[0-9]+)$' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  --certificate-github-workflow-repository gander-mcp/osm-tagging-schema-mcp
```

Keep the last flag: without it, an image that another repository signed through
this workflow passes too.

To run unreleased code, build the image yourself from a clone:
`docker build -t osm-tagging-schema-mcp .`

The image serves HTTP on port 3000 and already sets `OSM_TAGGING_MCP_HOST=0.0.0.0`.
Its health check requests `/health` on `127.0.0.1`, so:

- If you set `OSM_TAGGING_MCP_HOST` to one specific address, the container shows as
  unhealthy. Keep `0.0.0.0` or `::`.
- For stdio there is no HTTP server to check:
  `docker run -i --no-healthcheck ghcr.io/gander-mcp/osm-tagging-schema-mcp --transport stdio`.

### Traefik

For a Traefik instance that already runs with the Docker provider. The entry
point and certificate resolver names must match yours, and Traefik must share a
network with the service. Traefik sends no traffic to the container until it
is healthy. It needs Traefik 3.2 or newer: an older one does not know
`ipv6subnet`. Docker Engine 29 also needs Traefik 3.6.1 or newer for the Docker
provider.

```yaml
services:
  osm-tagging-schema-mcp:
    image: ghcr.io/gander-mcp/osm-tagging-schema-mcp:4.0.0
    restart: unless-stopped
    environment:
      OSM_TAGGING_MCP_ALLOWED_HOSTS: mcp.example.com
      # One proxy in front, so the last X-Forwarded-For entry is the client.
      OSM_TAGGING_MCP_TRUST_PROXY: "1"
    labels:
      traefik.enable: "true"
      traefik.http.routers.osm-tagging-schema-mcp.rule: Host(`mcp.example.com`)
      traefik.http.routers.osm-tagging-schema-mcp.entrypoints: websecure
      traefik.http.routers.osm-tagging-schema-mcp.tls.certresolver: letsencrypt
      traefik.http.services.osm-tagging-schema-mcp.loadbalancer.server.port: "3000"
      # Per client IP, or per /64 for IPv6. One tool call takes a few HTTP requests.
      traefik.http.routers.osm-tagging-schema-mcp.middlewares: osm-tagging-schema-mcp-limit,osm-tagging-schema-mcp-inflight
      traefik.http.middlewares.osm-tagging-schema-mcp-limit.ratelimit.average: "30"
      traefik.http.middlewares.osm-tagging-schema-mcp-limit.ratelimit.period: 1m
      traefik.http.middlewares.osm-tagging-schema-mcp-limit.ratelimit.burst: "20"
      traefik.http.middlewares.osm-tagging-schema-mcp-limit.ratelimit.sourcecriterion.ipstrategy.depth: "0"
      traefik.http.middlewares.osm-tagging-schema-mcp-limit.ratelimit.sourcecriterion.ipstrategy.ipv6subnet: "64"
      # Requests open at once per client IP; without ipstrategy it would count per host name.
      traefik.http.middlewares.osm-tagging-schema-mcp-inflight.inflightreq.amount: "10"
      traefik.http.middlewares.osm-tagging-schema-mcp-inflight.inflightreq.sourcecriterion.ipstrategy.depth: "0"
      traefik.http.middlewares.osm-tagging-schema-mcp-inflight.inflightreq.sourcecriterion.ipstrategy.ipv6subnet: "64"
```

### DockFlare

For a running [DockFlare](https://github.com/chrispybacon-dev/dockflare), which
publishes the service through a Cloudflare Tunnel. The network is the one its
`cloudflared` agent is on.

```yaml
services:
  osm-tagging-schema-mcp:
    image: node:26-slim
    restart: unless-stopped
    user: node
    working_dir: /home/node
    command: ["npx", "-y", "@gander-mcp/osm-tagging-schema-mcp@4.0.0", "--transport", "http"]
    environment:
      NPM_CONFIG_CACHE: /tmp/.npm
      OSM_TAGGING_MCP_HOST: 0.0.0.0
      OSM_TAGGING_MCP_ALLOWED_HOSTS: mcp.example.com
      # One proxy in front, so the last X-Forwarded-For entry is the client.
      OSM_TAGGING_MCP_TRUST_PROXY: "1"
    networks:
      - cloudflare-net
    labels:
      dockflare.enable: "true"
      dockflare.hostname: mcp.example.com
      dockflare.service: http://osm-tagging-schema-mcp:3000

networks:
  cloudflare-net:
    external: true
```

This example does not limit concurrent requests per client. Add a Cloudflare
[rate limiting rule](https://developers.cloudflare.com/waf/rate-limiting-rules/)
for the host name. It slows a client that sends many requests, but does not cap
how many it holds open.

This is public. A [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/)
policy can restrict it, but not every MCP client can complete an interactive
login.

### Caddy

A complete stack. Point the DNS name at the host and open ports 80 and 443;
Caddy gets the certificate itself. It reads a request body before it connects to
the server and gives the client 10 seconds to send it, so a stalled upload holds
no server connection. This example does not limit requests per client, concurrent
ones included.

The stack turns IPv6 on for its network, which needs Docker Engine 27 or newer.
Without it, Docker can hand Caddy one bridge address for every IPv6 client, and
they all share one client's limits. For a stack that already runs, run
`docker compose down` before `up`. On a host with IPv6 disabled, remove the
`networks` block.

```yaml
services:
  osm-tagging-schema-mcp:
    image: node:26-slim
    restart: unless-stopped
    user: node
    working_dir: /home/node
    command: ["npx", "-y", "@gander-mcp/osm-tagging-schema-mcp@4.0.0", "--transport", "http"]
    environment:
      NPM_CONFIG_CACHE: /tmp/.npm
      OSM_TAGGING_MCP_HOST: 0.0.0.0
      OSM_TAGGING_MCP_ALLOWED_HOSTS: mcp.example.com
      # One proxy in front, so the last X-Forwarded-For entry is the client.
      OSM_TAGGING_MCP_TRUST_PROXY: "1"

  caddy:
    image: caddy:2
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    configs:
      - source: caddyfile
        target: /etc/caddy/Caddyfile
    volumes:
      - caddy-data:/data

networks:
  default:
    enable_ipv6: true

configs:
  caddyfile:
    content: |
      {
        servers {
          timeouts {
            read_body 10s
          }
        }
      }

      mcp.example.com {
        reverse_proxy osm-tagging-schema-mcp:3000 {
          # Above the server's 1 MiB body limit, so it still answers 413.
          request_buffers 2MiB
        }
      }

volumes:
  caddy-data:
```

### nginx

A complete stack. Point the DNS name at the host, open port 443 and put the
certificate and key for that name in `certs/fullchain.pem` and
`certs/privkey.pem`; this stack does not obtain or renew them. In the inline
config `$$` is Compose syntax for `$`.

As in the Caddy stack, IPv6 is on for the network (Docker Engine 27 or newer), so
that nginx sees each IPv6 client's own address; the `map` limits it by its /64, as
the server does. For a stack that already runs, run `docker compose down` before
`up`. On a host with IPv6 disabled, remove the `networks` block and the
`listen [::]:443` line.

```yaml
services:
  osm-tagging-schema-mcp:
    image: ghcr.io/gander-mcp/osm-tagging-schema-mcp:4.0.0
    restart: unless-stopped
    environment:
      OSM_TAGGING_MCP_ALLOWED_HOSTS: mcp.example.com
      # One proxy in front, so the last X-Forwarded-For entry is the client.
      OSM_TAGGING_MCP_TRUST_PROXY: "1"

  nginx:
    image: nginx:1
    restart: unless-stopped
    depends_on:
      osm-tagging-schema-mcp:
        condition: service_healthy
    ports:
      - "443:443"
    configs:
      - source: nginx-conf
        target: /etc/nginx/conf.d/default.conf
    volumes:
      - ./certs:/etc/nginx/certs:ro

networks:
  default:
    enable_ipv6: true

configs:
  nginx-conf:
    content: |
      # A client is an IPv4 address or an IPv6 /64: its first four groups, wherever
      # "::" stands for some of them.
      map $$remote_addr $$client {
        default $$binary_remote_addr;
        "~^(?<p>(?:[0-9a-f]+:){4})" $$p;
        "~^::(?<c>[0-9a-f]+):(?<d>[0-9a-f]+)(?::[0-9a-f]+){4}$$" 0:0:$$c:$$d:;
        "~^::(?<d>[0-9a-f]+)(?::[0-9a-f]+){4}$$" 0:0:0:$$d:;
        "~^(?<a>[0-9a-f]+)::(?<d>[0-9a-f]+)(?::[0-9a-f]+){4}$$" $$a:0:0:$$d:;
        "~^::" 0:0:0:0:;
        "~^(?<a>[0-9a-f]+)::" $$a:0:0:0:;
        "~^(?<a>[0-9a-f]+):(?<b>[0-9a-f]+)::" $$a:$$b:0:0:;
        "~^(?<a>[0-9a-f]+):(?<b>[0-9a-f]+):(?<c>[0-9a-f]+)::" $$a:$$b:$$c:0:;
      }

      # Per client. One tool call takes a few HTTP requests.
      limit_req_zone $$client zone=mcp:10m rate=30r/m;
      limit_conn_zone $$client zone=mcp-conn:10m;

      server {
        listen 443 ssl;
        listen [::]:443 ssl;
        server_name mcp.example.com;
        ssl_certificate /etc/nginx/certs/fullchain.pem;
        ssl_certificate_key /etc/nginx/certs/privkey.pem;

        # Docker DNS: finds the server again after its container is recreated.
        # The server listens on IPv4 only.
        resolver 127.0.0.11 valid=10s ipv6=off;

        location / {
          limit_req zone=mcp burst=20 nodelay;
          limit_req_status 429;
          # Requests open at once per client.
          limit_conn mcp-conn 10;
          limit_conn_status 429;

          set $$upstream http://osm-tagging-schema-mcp:3000;
          proxy_pass $$upstream;
          proxy_http_version 1.1;
          proxy_set_header Host $$host;
          # nginx does not add it by itself; a client's own value must not pass as the address.
          proxy_set_header X-Forwarded-For $$proxy_add_x_forwarded_for;
          proxy_set_header X-Forwarded-Proto $$scheme;
          # Pass streamed responses through at once.
          proxy_buffering off;
          # Longer than the 60s a response may take.
          proxy_read_timeout 75s;
        }
      }
```

## Limits and errors

- A tool result above 2,000,000 characters is returned as an error.
- Tag input is limited to 1000 tags, and each key and value to 255 characters.

## Migrating to 4.0.0

Breaking changes since 3.13.0:

| Before | Now |
|---|---|
| `TRANSPORT=http` | `--transport http` |
| `HOST`, default `0.0.0.0` | `OSM_TAGGING_MCP_HOST`, default `127.0.0.1` |
| `PORT` | `OSM_TAGGING_MCP_PORT` |
| `CORS_ORIGINS` (origins) | `OSM_TAGGING_MCP_ALLOWED_HOSTS` (host names, no scheme) |
| `MAX_SESSIONS`, `SESSION_IDLE_TIMEOUT_MS` | removed, there are no sessions |
| `LOG_LEVEL` | removed |
| MCP on any path | `/mcp` only |
| `GET /ready`, `GET /version` | `GET /health`, resource `osm-tagging-schema-mcp://version` |
| Docker image runs stdio | runs HTTP; add `--transport stdio` |
| Node.js 24 or 26 | Node.js 26 or newer |
| package can be imported | command line only |

Also:

- CORS headers are no longer sent.
- Tag input with more than 1000 tags, or with a key or value over 255 characters, is rejected.
- HTTP: request bodies above 1 MiB get 413, JSON-RPC batches get 400.
- Maintainers: releases start with the `Release` workflow and finish when its pull request is merged with a merge commit; `Preview` builds a pre-release: the Docker image by default, the npm package or both with its `target` input. Images are built from the source, so there is no `dist.tar.gz` and no `edge` tag.
