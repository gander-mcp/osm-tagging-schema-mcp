## 1. Version resolution

- [x] 1.1 In `publish-docker.yml` pass `inputs.*` via `env:` and implement `version` > tag ref > error resolution; verify with `actionlint` and a dry-run of the shell logic for tag, branch and override cases
- [x] 1.2 Remove the "latest release" fallback and update the `version` input description; verify the branch + empty version case exits with the new error

## 2. Latest tag

- [x] 2.1 Add an `is-latest` output to `extract-version` and gate the `latest` tag on it; verify the rendered tag list for newest and older versions

## 3. Docs and integration

- [x] 3.1 Update CLAUDE.md/docs Docker section and CHANGELOG `[Unreleased]`; verify wording matches the workflow
- [ ] 3.2 Run the workflow manually: release from a tag created after merge, and an older version via `version`; verify image tags and `latest` behavior

## Workflow follow-up

- Archive the change after the workflow is verified.
