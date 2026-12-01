# ADR-004: Versioned JSON Project Storage

- **Status:** Accepted
- **Decision:** Use a versioned, portable JSON project document with schema validation and explicit migrations; Rust performs native file operations.

## Context

Projects should be inspectable, portable, and independent of React component state. The initial data scale does not justify a database-only project format.

## Consequences

- Schema version and stable IDs are required.
- Rust and TypeScript validate against shared schema fixtures.
- Cross-reference rules are enforced by domain validation beyond JSON Schema.
- Writes use a safe temporary-file/replace strategy where supported.
- Migrations preserve the original until the migrated project has been saved successfully.
