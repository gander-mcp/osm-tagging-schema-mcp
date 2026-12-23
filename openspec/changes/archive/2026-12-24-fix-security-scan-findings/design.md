# Design

## Context

See proposal.md - Why. The HTTP server is plain `node:http` in `src/index.ts`; sessions live in a `Map` that is only cleared by `onsessionclosed`. All tag collection tools parse input through `parseTagInput`.

## Goals / Non-Goals

**Goals:** close F1-F8 with the least code and no new dependency.

**Non-Goals:**
- Authentication, per-client rate limiting, TLS (reverse proxy concerns).
- Changing the default `HOST=0.0.0.0` (Docker deployments need it).
- Faster deprecated/field lookups: with 1000 tags the linear scans are bounded.
- Places the scan noted but did not follow up (unverified).

## Decisions

- **Remove the `pr` build type** instead of isolating it in a read-only job. Nothing else then writes a `type=gha` cache from untrusted code (caches of `pull_request` workflows are scoped to the PR ref), so F4 and F5 need no extra change and release caching stays. Set `persist-credentials: false` on the `build-and-push` checkout.
- **Limits in `parseTagInput`**, not in each tool schema: one place covers string, JSON and object input.
- **Body limit in our handler**: for POST, read the body with a 1 MiB cap, parse it and pass it as the third argument of `transport.handleRequest`. Invalid JSON gets 400 with a JSON-RPC parse error. A `Content-Length` check alone misses chunked requests.
- **Keep stateful sessions** and add a cap plus idle sweep. Stateless mode would remove the problem but changes the protocol behaviour clients see. Track per session `lastSeen` and the number of open responses; an unref'ed interval closes idle ones. Delete the map entry in `transport.onclose`. Count initializations in flight towards the cap.
- **Reject with 503 when full** instead of evicting the oldest session, so a flood cannot drop working clients.
- **Origin check reuses `CORS_ORIGINS`**, applied to MCP requests only; health endpoints stay open. A rebound page always sends its own `Origin` on POST, so it cannot initialize a session; a `Host` allowlist is not needed.
- **Log `sessionId.slice(0, 8)`**; the remaining bits of the UUID stay secret.
- **Keep-alive cleanup on `res.once("close")`** instead of `req.on("close")`, and clear the timer in the callback if `res.destroyed`.

## Risks / Trade-offs

- [One client can fill all session slots] → accepted without authentication; memory stays bounded, idle slots free up after the timeout.
- [Browser app served from an unlisted origin, also behind the same reverse proxy, gets 403] → document in README that its origin must be in `CORS_ORIGINS`.
- [Dispatching the workflow from an old tag or branch still runs the old file with the `pr` option] → only write-access users can; do not do it; delete stale branches.
- [A cache entry poisoned by an earlier PR build may still exist] → purge the Actions caches once after merge.
- [`SDK` behaviour was not readable during the scan (`node_modules` absent)] → verify `handleRequest` and `onclose` against the installed version before coding.

## Migration Plan

Merge, purge Actions caches, release as usual. Rollback is a revert; no data is involved.
