# Design

## Context

See proposal.md - Why. The session map, the idle sweep and the parsed POST body all live in `src/index.ts`. Unknown session IDs already get 404, so an evicted client can start a new session. The MCP SDK already limits a batch to 100 messages.

Measured before this change: a batch of 100 `validate_tag_collection` calls with 1000 tags each takes about 0.3 s and returns about 29 MB.

## Goals / Non-Goals

**Goals:** a flood of abandoned sessions cannot lock out new clients; one request cannot multiply the work of a tool call.

**Non-Goals:**
- Authentication and per-client limits (reverse proxy concerns).
- Limiting concurrent requests or response size.
- Faster tag lookups (not needed at the measured cost).

## Decisions

- **Evict the least recently used idle session** (no open response, smallest `lastSeen`). Alternative: a per-address cap; rejected, because behind a reverse proxy every client has the same address unless `X-Forwarded-For` is trusted. Alternative: leave it to the proxy; rejected, the lockout needs only 100 small requests.
- **Delete the evicted entry from the map before closing its transport**, so concurrent initializations do not pick the same victim. In-flight initializations still count towards the limit.
- **Close the victim only when the new session is created**, while the incoming request is only checked for room beforehand. Closing it earlier would let a request the SDK rejects (for example a bad `Accept` header) cost another client its session.
- **Reject arrays right after parsing the body**, for every protocol version. Alternative: allow them for older versions; rejected, the version header is chosen by the client, so the check would be bypassable.

## Risks / Trade-offs

- [A flood now drops idle but legitimate sessions] → their clients get 404 and initialize again; open event streams are never evicted.
- [One client holding `MAX_SESSIONS` open streams still causes 503] → accepted without authentication.
- [A client of protocol 2025-03-26 that sends batches stops working] → marked breaking and documented.
- [Many parallel requests can still force large responses] → proxy rate limiting.
