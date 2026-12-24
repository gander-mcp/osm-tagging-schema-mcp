# Spec Delta

## MODIFIED Requirements

### Requirement: Limited number of sessions
The server SHALL keep at most `MAX_SESSIONS` (default 100) live sessions. At the limit it SHALL make room for a new session by closing the least recently used session that has no open request or stream.

#### Scenario: Limit reached
- **WHEN** the limit is reached and a client sends an initialize request
- **THEN** the least recently used idle session is closed and the new session is created
- **AND** a later request with the closed session ID gets 404

#### Scenario: Limit reached with all sessions busy
- **WHEN** the limit is reached, every session has an open request or stream and a client sends an initialize request
- **THEN** the server answers 503 and creates no session
- **AND** existing sessions keep working

## ADDED Requirements

### Requirement: No JSON-RPC batches
The server SHALL reject a request body that is a JSON array, without processing any message in it.

#### Scenario: Batch request
- **WHEN** a client posts an array of JSON-RPC messages
- **THEN** the server answers 400 with JSON-RPC error code -32600
- **AND** no message of the array is executed and no session is created
