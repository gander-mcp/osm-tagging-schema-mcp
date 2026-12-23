# Tasks

## 1. Docker publish workflow (F1, F4, F5)

- [x] 1.1 Remove the `pr` build type, the `pr_number` input, the `pr` case, the `pr-` tag rule and the PR label in the summary from `.github/workflows/publish-docker.yml`; verify `actionlint` passes and `grep -nE "pr_number|PR_NUMBER|refs/pull|pr-" .github/workflows/publish-docker.yml` finds nothing
- [x] 1.2 Add `persist-credentials: false` to the `build-and-push` checkout; verify no later step runs an authenticated git command
- [x] 1.3 Add the change to `CHANGELOG.md` [Unreleased]; verify the entry names the removed input

## 2. Tag input limits (F3)

- [x] 2.1 Write failing tests in `tests/utils/tag-parser.test.ts` for 1000/1001 tags and 255/256 characters in text, JSON and object input; verify they fail
- [x] 2.2 Enforce the limits in `src/utils/tag-parser.ts`; verify the new tests, the fuzz tests and the tool tests pass
- [x] 2.3 Document the limits in `README.md` and `CHANGELOG.md`; verify the numbers match the code

## 3. HTTP transport (F2, F3, F6, F7, F8)

- [x] 3.1 Install dependencies and check `handleRequest(req, res, parsedBody)` and `onclose` in the installed MCP SDK; verify the design still holds
- [x] 3.2 Write failing tests against the real server (spawned with `TRANSPORT=http`, small `MAX_SESSIONS` and `SESSION_IDLE_TIMEOUT_MS`): 503 at the limit, expiry, open stream kept, 413, 403 foreign origin, request without origin accepted, no full session ID in logs; verify they fail
- [x] 3.3 Write a failing test that aborts a POST event stream and asserts the keep-alive timer is cleared; verify it fails
- [x] 3.4 Move keep-alive cleanup to the response in `src/index.ts`; verify the 3.3 test passes
- [x] 3.5 Add the origin check and the 1 MiB body limit; verify their tests pass
- [x] 3.6 Add the session cap, idle sweep, `onclose` cleanup and ID prefix logging; verify their tests pass
- [x] 3.7 Document `MAX_SESSIONS`, `SESSION_IDLE_TIMEOUT_MS`, the origin rule and the body limit in `README.md`, `.env.example` and `CHANGELOG.md`; verify defaults match the code

## 4. Integration check

- [x] 4.1 Run `npm run test:unit`, `npm run test:integration`, `npm run typecheck`, `npm run lint`, `npm run build`; verify all pass

## Workflow follow-up

- After merge, purge the GitHub Actions caches (`gh cache delete --all`), with the maintainer's approval.
- Run a new security scan of the changed files.
- Archive the change.
