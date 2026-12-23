# Spec Delta

## ADDED Requirements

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
