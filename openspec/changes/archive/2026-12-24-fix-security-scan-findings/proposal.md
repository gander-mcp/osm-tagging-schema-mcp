# Proposal

## Why

A security scan of commit `7e8663b` confirmed eight flaws: three in the Docker publish workflow (one HIGH, two MEDIUM: fork code runs with publish and signing rights), and five in the HTTP transport and tag input handling (unauthenticated denial of service, DNS rebinding, session ID logging, timer leak).

| Id | Severity | Flaw |
|----|----------|------|
| F1 | HIGH | PR image build runs fork npm scripts with package/OIDC/attestation write rights |
| F2 | MEDIUM | Unlimited, never expiring MCP sessions |
| F3 | MEDIUM | No limit on tag input; one request blocks the event loop |
| F4 | MEDIUM | Release builds import a BuildKit cache that fork builds can write |
| F5 | MEDIUM | PR build checks out the mutable PR head |
| F6 | LOW | No Origin validation (DNS rebinding) |
| F7 | LOW | Full session IDs in logs |
| F8 | LOW | Keep-alive timer can outlive an aborted response |

## What Changes

- **BREAKING** (maintainers): remove the `pr` build type and the `pr_number` input from the Docker publish workflow (F1, F4, F5).
- Stop persisting git credentials in the job that builds images.
- **BREAKING**: tag input is rejected above 1000 tags, or with a key or value longer than 255 characters (F3).
- **BREAKING** (HTTP mode): request bodies above 1 MiB are rejected (F3).
- **BREAKING** (HTTP mode): MCP requests with an `Origin` header that is not in `CORS_ORIGINS` are rejected (F6).
- HTTP mode limits live sessions and closes idle ones; new variables `MAX_SESSIONS` and `SESSION_IDLE_TIMEOUT_MS` (F2).
- Logs show only a session ID prefix (F7).
- The SSE keep-alive timer stops when the connection closes (F8).

## Capabilities

### New Capabilities
- `http-transport-security`: resource limits, origin checking and log hygiene of the HTTP transport.
- `tag-input-limits`: size limits on tag collections accepted by the tools.

### Modified Capabilities
- `docker-release-publishing`: images are built only from trusted refs.

## Impact

- `.github/workflows/publish-docker.yml`
- `src/index.ts`, `src/utils/tag-parser.ts` (used by `validate_tag_collection`, `suggest_improvements`, `compare_tags`, `flat_to_json`)
- `tests/`, `README.md`, `.env.example`, `CHANGELOG.md`
- No new dependencies.
