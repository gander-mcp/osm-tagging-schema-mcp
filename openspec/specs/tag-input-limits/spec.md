# tag-input-limits Specification

## Purpose

Bounds the work a single tool call can cause by limiting the size of the tag collections the server accepts.

## Requirements

### Requirement: Limited number of tags
Tools that accept a tag collection SHALL reject one with more than 1000 tags, in every input format.

#### Scenario: Too many tags
- **WHEN** a collection with 1001 tags is submitted
- **THEN** the tool returns an error naming the limit and validates nothing

#### Scenario: At the limit
- **WHEN** a collection with 1000 tags is submitted
- **THEN** it is processed

### Requirement: Limited key and value length
Tools that accept a tag collection SHALL reject a key or value longer than 255 characters after trimming, which is the OpenStreetMap API limit.

#### Scenario: Value too long
- **WHEN** a tag value has 256 characters
- **THEN** the tool returns an error naming the limit
