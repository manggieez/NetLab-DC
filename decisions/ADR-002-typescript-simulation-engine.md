# ADR-002: TypeScript Simulation Engine

- **Status:** Accepted
- **Decision:** Implement the initial deterministic simulation engine as a standalone TypeScript package executed in a Web Worker.

## Context

The initial engine scope is a bounded educational simulator. TypeScript matches the frontend and allows rapid, shared scenario development. React responsiveness must be protected, and future Rust migration must remain possible.

## Consequences

- Core engine imports no React, Zustand, Tauri, DOM, or file APIs.
- Simulated time, event ordering, and randomness are deterministic and tested.
- A worker adapter prevents simulation work from monopolizing the UI thread.
- Performance is measured before any language migration.
- Rust replacement requires API compatibility and parity against golden scenario traces.
