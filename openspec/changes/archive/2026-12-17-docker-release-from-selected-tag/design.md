## Context

See proposal.md. `extract-version` currently reads only `inputs.*`; `github.ref` is never used. The workflow file executes from the selected ref, so tags created before this change keep the old logic.

## Goals / Non-Goals

**Goals:** build the version the user selected; avoid overwriting `latest` with older images.
**Non-Goals:** dynamic dropdown of versions (not supported by `workflow_dispatch` choice inputs); changes to `edge`, `pr`, `publish-npm.yml`, `prepare-release.yml`.

## Decisions

- **Resolution order: `inputs.version` > tag ref > error.** Keeps a manual override for old tags and for runs from a branch. Alternative: drop `version` entirely; rejected because old tags run the old workflow and need the override.
- **No silent fallback to latest release.** It caused the bug. Fail loudly instead.
- **Tag detection:** `github.ref_type == 'tag'`, version = `github.ref_name` without leading `v`, then the existing semver check.
- **`latest` rule:** compare the version with `gh release view --json tagName` (latest non-draft, non-prerelease release) in `extract-version`, expose a `is-latest` output, and use it in the `latest` tag rule of `docker/metadata-action`.
- **Injection hardening:** pass `inputs.version`, `inputs.build_type`, `inputs.pr_number` via `env:` and reference them as shell variables.

## Risks / Trade-offs

- [Old tags run the old workflow] -> document it; use `version` override from a branch/new tag.
- [`gh release view` latest differs from highest semver] -> acceptable; GitHub's "latest" is the project's release definition.

## Migration Plan

Merge to master; the next release tag carries the new workflow. Rollback by reverting the commit.
