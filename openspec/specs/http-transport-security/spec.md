# http-transport-security Specification

## Purpose

Protects the HTTP transport, which has no authentication, against resource exhaustion, cross-site requests and leaking of session identifiers.

## Requirements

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

### Requirement: Idle sessions expire
The server SHALL close a session that has no open request or stream and received nothing for `SESSION_IDLE_TIMEOUT_MS` (default 30 minutes).

#### Scenario: Abandoned session
- **WHEN** a client disconnects without DELETE and the timeout passes
- **THEN** the session is removed and its slot can be used again

#### Scenario: Unknown session
- **WHEN** a request that is not an initialize request carries a session ID the server does not have
- **THEN** the server answers 404, so the client starts a new session

#### Scenario: Open stream
- **WHEN** a session holds an open event stream longer than the timeout
- **THEN** the session is not closed

### Requirement: Limited request body
The server SHALL reject request bodies larger than 1 MiB without processing them.

#### Scenario: Oversized body
- **WHEN** a client posts more than 1 MiB
- **THEN** the server answers 413

### Requirement: Origin validation
The server SHALL reject MCP requests whose `Origin` header is not listed in `CORS_ORIGINS`, unless the list contains `*`.

#### Scenario: Foreign origin
- **WHEN** a request carries an `Origin` that is not listed
- **THEN** the server answers 403 and creates no session

#### Scenario: No origin
- **WHEN** a non-browser client sends a request without `Origin`
- **THEN** the request is processed

### Requirement: Session identifiers are not logged
Log output MUST NOT contain a full session ID.

#### Scenario: Session lifecycle
- **WHEN** a session is opened and closed with the most verbose log level
- **THEN** the logs identify it only by a prefix of at most 8 characters

### Requirement: Keep-alive ends with the connection
The server SHALL stop the keep-alive timer of an event stream when its connection closes.

#### Scenario: Client aborts a POST stream
- **WHEN** a client drops the connection after the request body was consumed and before the response ended
- **THEN** no further ping is scheduled for that response

### Requirement: No JSON-RPC batches
The server SHALL reject a request body that is a JSON array, without processing any message in it.

#### Scenario: Batch request
- **WHEN** a client posts an array of JSON-RPC messages
- **THEN** the server answers 400 with JSON-RPC error code -32600
- **AND** no message of the array is executed and no session is created
