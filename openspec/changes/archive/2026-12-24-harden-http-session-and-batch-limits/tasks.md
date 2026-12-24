# Tasks

## 1. Session eviction

- [x] 1.1 In `tests/integration/http-security.test.ts`, replace the 503 test with: eviction of the least recently used idle session (evicted ID gets 404, newer one still works), and 503 when every session holds an open stream; verify the eviction test fails
- [x] 1.2 Evict in `src/index.ts`; verify the session tests pass

## 2. Batch rejection

- [x] 2.1 Write a failing test: an array body, with and without a session ID, gets 400 with code -32600 and creates no session; verify it fails
- [x] 2.2 Reject arrays in `src/index.ts`; verify the test passes

## 3. Documentation and check

- [x] 3.1 Update `README.md` (session limit behaviour, no batches), the `.env.example` comment and `CHANGELOG.md`; verify the text matches the code
- [x] 3.2 Run `npm test`, `npm run test:fuzz`, `npm run typecheck`, `npm run lint`, `npm run build`; verify all pass

## Workflow follow-up

- Archive the change.
