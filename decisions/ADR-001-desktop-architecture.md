# ADR-001: Windows Desktop Architecture

- **Status:** Accepted
- **Decision:** Use Tauri 2 with Rust for native Windows integration and file operations, and React/TypeScript/Vite/Tailwind for the frontend.

## Context

NETLAB DC is a Windows desktop engineering application with a large interactive UI and a local deterministic simulation engine. It needs native file dialogs, project file safety, and desktop distribution without binding network behavior to platform-specific code.

## Consequences

- Tauri commands remain thin adapters; business rules live in testable modules.
- Rust handles native filesystem and OS integration, not the initial protocol engine.
- WebView2 deployment assumptions must be validated on clean Windows installations.
- Frontend tests and Rust tests are separate, with contract/integration tests across their boundary.
- Packaging, signing, updates, and project backups require release planning.
