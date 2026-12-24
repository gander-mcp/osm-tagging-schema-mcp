Claude wrote or updated this file from the sources that it names. Where it says that a thing is absent, closed or not set, it speaks of those sources alone.

## system

**Purpose.** An MCP server that answers questions about OpenStreetMap tags and presets and validates tag collections, from `@openstreetmap/id-tagging-schema` (`PRODUCT.md:16-24`).

**Parts.**
- Transports: stdio (default) and Streamable HTTP, chosen by `--transport` (`src/index.ts:23-48`).
- Tools, prompts and one version resource (`src/server.ts:44-81`).
- HTTP limits (`src/limits.ts`) and a landing page (`src/landing.ts`).
- Container image (`Dockerfile`) and health check (`docker/healthcheck.mjs`).
- Release pipeline (`.github/workflows/`) and a documentation site (`docs/`).

**Who can reach it.** The owner says: a local client over stdio, HTTP on loopback only, and public HTTP behind a proxy. The documentation says the server has no authentication, and anyone who can reach the public name can use it unless the proxy or tunnel restricts access (`docs/src/content/docs/usage.md:177-178`).

**Whom it trusts.** The owner names the reverse proxy or tunnel, the npm dependencies and schema data, and GitHub Actions with the maintainers.
- With `OSM_TAGGING_MCP_TRUST_PROXY` above 0, the client address comes from `X-Forwarded-For` (`src/limits.ts:33-45`).
- `X-Forwarded-Proto` picks the scheme of the URL on the landing page, whatever that setting is (`src/index.ts:117-118`).
- Runtime dependencies: `package.json:60-67`.

**How it is built.** TypeScript on Node.js 26 or newer, Hono and the MCP SDK (`package.json:60-80`). The image runs as user `node` and binds `0.0.0.0` (`Dockerfile:10,20`).

## adversaries

- **Anyone who can reach a public deployment.** Unauthenticated. Entry points: `/mcp`, `GET /health`, `GET /` (`src/index.ts:91,114,115`), the request headers `Host`, `Origin`, `X-Forwarded-For` and `X-Forwarded-Proto`, and the arguments of tools and prompts (`src/tools/`, `src/prompts/index.ts`).
- **A web page in the browser of a local user** (DNS rebinding against a loopback or LAN bind). `Host` and `Origin` are checked against a list (`src/index.ts:83-89`, `compose.yaml:13-14`).
- **A local MCP client over stdio**, which passes arguments that a model may have composed from untrusted text.
- **A supply chain attacker**: a runtime or build dependency, a GitHub Action, a base image, or a contributor's pull request (`package.json`, `Dockerfile:1,9`, `.github/workflows/`).

## assets

**Where code enforces the boundaries.**
- `Host` and `Origin` list, loopback names if unset (`src/index.ts:83-89`, `src/config.ts:61-68`).
- Request body 1 MiB, 256 connections, 30 s request timeout, 60 s response deadline (`src/index.ts:26-31,78,89,128,140,142`).
- JSON-RPC batches are refused (`src/index.ts:103-109`).
- Tool call slots, queue, per-address cap and interval (`src/limits.ts:124-314`, `src/server.ts:48-64`).
- 32 connections per non-loopback address, only when the proxy count is 0 (`src/limits.ts:47-79`).
- Pipelining closes the connection (`src/limits.ts:85-113`).
- Tag input: 1000 tags, 255 characters per key and value (`src/utils/tag-parser.ts:21-45`).
- Result size 2,000,000 characters, checked after the handler has run (`src/server.ts:13-30,58`).
- Prompt argument lengths (`src/prompts/index.ts:34,38,72,106,140,181`).
- Release: a version and ref name check (`.github/workflows/publish.yml:54-61`), a match between the merged commit and a successful Publish run (`tag-release.yml:67-76`), staged npm publishing approved with 2FA (`publish.yml:136-153`).

**What is worth protecting.**
- Availability of the HTTP server [owner's answer; `src/limits.ts`]
- Integrity of the published npm packages and ghcr.io images [owner's answer; `publish.yml`, `docker.yml`, `preview.yml`]
- Tag data that users send in requests [owner's answer; `src/landing.ts:131`]
- Publishing rights: OIDC identity for npm and the MCP Registry, `GITHUB_TOKEN` with `packages: write` and `contents: write` [`publish.yml:94-96`, `registry.yml:35-37`, `docker.yml:35-40,124`, `tag-release.yml:25-27`]

## out-of-scope

What follows reports the repository's own statements and exempts nothing from the audit.

- The HTTP transport has no authentication (`PRODUCT.md:37`, `docs/src/content/docs/usage.md:86,177`).
- A deployer restricts access at the proxy or tunnel if needed (`usage.md:177-178`).
- Behind a proxy, a deployer sets `OSM_TAGGING_MCP_TRUST_PROXY`, else all clients share one address, one cap and one interval (`usage.md:198-200,218-220`). Set it only when the server can be reached through the proxies alone (`usage.md:204`).
- With a trusted proxy there is no per-client connection cap; the deployer limits open requests at the proxy (`usage.md:221-222`). Many addresses can still fill all 256 connections (`usage.md:222-223`).
- Limit counters live in one process (`usage.md:208`).
- The Caddy and DockFlare examples do not limit requests per client (`usage.md:209-211`).
- Fixes are released for the latest version only (`SECURITY.md:21`).

## production

- `src/`: server source.
- `docker/`: the image's health check.
- `.github/`: release, preview, check and docs workflows.
- `docs/`: documentation site, published to GitHub Pages (`.github/workflows/docs.yml`).
- `scripts/`: license check and test case generator.
- `tests/`: tests.
- `openspec/`: `config.yaml` (not read).
- `dist/`, `node_modules/`: build output and installed packages (not audited here).
- `.ck/`, `.idea/`: local tool files.

## facts

- **Languages:** TypeScript, one `.mjs` health check, YAML workflows.
- **Escaping:** the landing page uses Hono's `html` template; the MCP URL comes from the request (`src/landing.ts:1,41-43`).
- **Serialization:** `JSON.parse` on tool input (`src/utils/tag-parser.ts:128`, `src/tools/json-to-flat.ts:21`) and on schema files from the package (`src/utils/schema-loader.ts:458`).
- **Sessions:** none (`usage.md:491`); subscriptions are off (`src/index.ts:80`).
- **Defaults that change exposure:** host `127.0.0.1`, port 3000, path `/mcp` (`src/config.ts:5`); host `0.0.0.0` in the image (`Dockerfile:10`); concurrency 2, queue 16, per address 4, interval 0, proxy count 0 (`src/config.ts:100-104`).
- **Unbounded in the tool's schema:** `key` and `value` of `validate_tag` are `z.string()` with no `.max()` (`src/tools/validate-tag.ts:276`).
- **Routes:** `src/index.ts:91-120`.
- **Permission checks:** `Host`/`Origin` list (`src/index.ts:83-89`). Workflow guards: repository name (`docker.yml:33`, `registry.yml:33`), default branch (`tag-release.yml:23`, `release.yml:24`).
- **Preview publishing:** started by hand on a chosen branch; pushes and signs an image and can stage an npm package (`.github/workflows/preview.yml:1-7,149-242`).

Not read: some files whose names mark secrets; `openspec/config.yaml`.
