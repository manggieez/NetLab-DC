# ADR-003: Canonical Network and Project Model

- **Status:** Accepted
- **Decision:** Maintain one versioned canonical project/domain model for the GUI, CLI, React Flow topology, Three.js placement, storage, and simulation.

## Context

Separate models for topology, configuration, physical placement, and simulation would drift and produce visually plausible but incorrect behavior.

## Consequences

- Stable IDs identify devices, interfaces, ports, links, racks, and events.
- React Flow and Three.js are projections, not sources of truth.
- GUI and CLI commands share validation and state-application logic.
- Runtime-learned state is distinct from durable project configuration.
- Cross-reference and physical compatibility validation is mandatory.
