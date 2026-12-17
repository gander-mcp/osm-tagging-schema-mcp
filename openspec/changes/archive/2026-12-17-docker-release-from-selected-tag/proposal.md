## Why

The "3. Docker Build and Publish" workflow ignores the tag chosen in the GitHub UI "Use workflow from" dropdown. A release build with an empty `version` input silently builds the latest release, so the image does not match the selected version.

## What Changes

- Release builds resolve the version in this order: `version` input (explicit override), then the tag selected in "Use workflow from", otherwise fail with a clear error.
- Remove the silent "empty version = latest release" fallback.
- Tag the image `latest` only when the built version is the newest published release.
- Pass `inputs.version` to the script through `env:` instead of inline `${{ }}` interpolation (script injection hardening).
- Update the `version` input description.
- `edge` and `pr` builds are unchanged.

## Capabilities

### New Capabilities

- `docker-release-publishing`: how the manual Docker workflow selects the release version and which image tags a release build receives.

### Modified Capabilities

None (no specs exist yet).

## Impact

- `.github/workflows/publish-docker.yml` (`extract-version` job, `docker/metadata-action` tag rules).
- `CLAUDE.md` / docs mentioning Docker release builds, and `CHANGELOG.md` `[Unreleased]`.
- Tags created before this change keep the old workflow file, so the tag-based selection works only for tags created after it lands. Older versions need an explicit `version`.
