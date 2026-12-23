# docker-release-publishing Specification

## Purpose

Defines how the manual "Docker Build and Publish" workflow selects the release version to build and which image tags a release build receives.

## Requirements

### Requirement: Release version selection
A Docker release build SHALL build the version identified by the explicit `version` input when given, otherwise by the git tag selected in "Use workflow from". It MUST fail with an actionable error when neither identifies a version.

#### Scenario: Tag selected, version empty
- **WHEN** a release build runs with ref tag `v1.2.3` and an empty `version`
- **THEN** the image is built from tag `v1.2.3` and its `dist.tar.gz` release artifact

#### Scenario: Explicit version overrides ref
- **WHEN** a release build runs with `version` set to `1.2.0`
- **THEN** the image is built from tag `v1.2.0`, regardless of the selected ref

#### Scenario: Branch selected, version empty
- **WHEN** a release build runs from a branch with an empty `version`
- **THEN** the workflow fails with a message telling the user to select a tag or provide `version`
- **AND** nothing is built or pushed

#### Scenario: Unknown release
- **WHEN** the resolved version has no published GitHub release
- **THEN** the workflow fails before building

### Requirement: Latest tag only for the newest release
A release build SHALL tag the image `latest` only if the built version is the newest published release. It MUST always tag the image with its version.

#### Scenario: Newest release
- **WHEN** the built version equals the newest published release
- **THEN** the image is tagged `X.Y.Z` and `latest`

#### Scenario: Older release
- **WHEN** the built version is older than the newest published release
- **THEN** the image is tagged only `X.Y.Z`, and `latest` is unchanged

### Requirement: Untrusted input handling
Workflow inputs used by release version resolution MUST NOT be interpolated directly into shell scripts.

#### Scenario: Malicious version input
- **WHEN** `version` contains shell metacharacters
- **THEN** it is rejected by version format validation without executing any part of it

### Requirement: Images are built only from trusted refs
The publish workflow SHALL build images only from release tags and the default branch. It MUST NOT offer a way to build or run code from a pull request.

#### Scenario: Available build types
- **WHEN** a maintainer opens the manual workflow dispatch form
- **THEN** only `release` and `edge` can be selected, and there is no pull request number input

#### Scenario: Edge build source
- **WHEN** an `edge` build runs
- **THEN** the source is the head of the default branch

### Requirement: Registry credentials are not exposed to build scripts through git
The job that builds images MUST NOT leave the repository token in the checked out git configuration.

#### Scenario: Build scripts run after checkout
- **WHEN** dependency installation or the build runs
- **THEN** the git configuration of the checkout holds no token
