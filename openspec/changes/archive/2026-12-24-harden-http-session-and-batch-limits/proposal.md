# Proposal

## Why

The security review of the merged HTTP hardening found two remaining denial of service paths: 100 bare initialize requests lock out new clients until the idle timeout, and one request can carry up to 100 tool calls that each pass the per-call tag limit.

## What Changes

- When the session limit is reached, the least recently used session with no open request or stream is closed to make room; 503 only when every session is busy.
- **BREAKING** (HTTP mode): JSON-RPC batches are rejected with 400. Protocol version 2025-06-18 removed batching.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `http-transport-security`: behaviour at the session limit; batches are rejected.

## Impact

- `src/index.ts`
- `tests/integration/http-security.test.ts`, `README.md`, `.env.example`, `CHANGELOG.md`
- No new dependencies or variables. stdio mode is unchanged.
