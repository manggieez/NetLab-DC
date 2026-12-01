# TypeScript Simulation Engine Contract

## Current Phase 2 implementation

The first working engine is implemented in `src/domain/simulation/simulationEngine.ts` and consumes the canonical schema-v6 `ProjectDocument` plus the Phase 1 `PhysicalNetworkSnapshot`. It is independent of React, Zustand, Tauri, and filesystem modules. The frontend currently advances it synchronously, one scheduled event at a time; the UI timer controls display pace only.

Implemented behavior is limited to Ethernet frame transport across physically operational Ethernet links, including direct PC-to-PC links over Copper Straight-Through using modeled Auto-MDI/MDI-X; untagged Layer 2 switching/MAC learning on models declaring Layer 2 switching; ARP request/reply and aging; and same-subnet IPv4 ICMP echo for PCs, servers, and router interfaces. Legacy projects that reference Copper Cross-Over remain loadable and use the equivalent straight-through profile. The modeled Ethernet MTU is 1500 bytes because MTU is not yet a project property. Link transit is a deterministic 50 ms of simulated time per cable. The engine includes bounded event/frame history, per-interface counters, deterministic start/pause/resume/step/reset controls, ping results, and read-only event/frame inspection.

The engine does not implement router forwarding, VLANs/STP, IPv6, TCP/UDP, DHCP, DNS, NAT, non-Ethernet protocol operation, or real PHY negotiation. L2 switches use one untagged broadcast domain. Simulation queues, counters, learned MAC/ARP state, and packet traces are transient and are reconstructed empty after reopening a project; configured IPv4 values remain persisted in the existing project schema.

The topology status projection consumes completed ICMP outcomes and the frame-to-connection trace. A successful echo marks only traversed links as reachability-verified; pending attempts, unsupported routes, and attempts without a traversable ICMP frame do not produce a healthy status. The existing physical, administrative, and configuration checks remain authoritative alongside this runtime telemetry.

## Module and execution boundary

The simulation core currently lives under `src/domain/simulation` and has no imports from React, Zustand, Tauri, browser UI components, or filesystem modules. It runs synchronously in tests and in the frontend. A Web Worker adapter is not implemented; add one only if profiling demonstrates a need. Versioned wire schemas, command IDs, cancellation, and disposal semantics are therefore deferred until a worker boundary is introduced.

The UI timer is an execution scheduler only. It does not determine protocol event ordering or simulated time.

## Determinism

- Simulated time is an integer tick or integer microsecond count; it is never `Date.now()`.
- Events are ordered by `(scheduledTime, monotonicSequenceNumber)`.
- Random behavior, if later added, uses a seeded, engine-owned PRNG.
- A run is reproducible from project configuration, initial state, seed, and ordered command sequence.
- Interface MAC addresses are read from canonical project configuration. The engine does not regenerate them from device names or derive an alternate runtime identity.
- Realtime mode controls how quickly the UI asks the engine to advance; it does not change protocol time or event ordering.
- No engine operation depends on browser scheduling order, locale, system clock, or network access.

## Engine API (conceptual TypeScript)

```ts
type EngineCommand =
  | { type: "initialize"; project: NetworkProject; seed: number }
  | { type: "start" }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "step"; eventCount?: number }
  | { type: "advance"; durationTicks: number }
  | { type: "send-ping"; sourceDeviceId: EntityId; destinationIPv4: IPv4Address }
  | { type: "apply-config"; command: ConfigurationCommand }
  | { type: "inspect"; target: InspectionTarget }
  | { type: "dispose" };

type EngineResponse =
  | { type: "ready"; sessionId: EntityId; now: SimTime }
  | { type: "state"; sessionId: EntityId; status: SessionStatus; now: SimTime }
  | { type: "events"; sessionId: EntityId; events: SimulationEvent[]; cursor: string }
  | { type: "inspection"; sessionId: EntityId; result: InspectionResult }
  | { type: "command-result"; commandId: EntityId; result: CommandResult }
  | { type: "error"; commandId?: EntityId; code: string; message: string; details?: unknown };
```

The union above specifies future worker-adapter semantics, not the current engine API. Define versioned wire schemas, command IDs, cancellation/disposal behavior, and error codes before introducing a worker boundary.

## State and command semantics

- Engine construction validates its assumptions against the canonical project snapshot supplied by application state and builds isolated runtime indexes.
- The current `step` operation processes exactly the next deterministic queued event and then pauses.
- `advanceTime` processes all events scheduled through a bounded simulated-time horizon; it cannot advance a paused engine.
- `pause` prevents further event processing but does not erase queued work.
- `sendPing` injects typed ARP/ICMP work; success is reported only after an echo reply is received.
- Ethernet frame construction reads source MAC from the sending interface. ARP sender/target hardware addresses and unicast Ethernet destinations use the canonical interface MAC values.
- Project configuration remains canonical and is edited through validated project commands. Network-relevant project changes rebuild the transient simulation runtime.
- Inspection queries must not mutate simulation state.

## Runtime state

Runtime-only state includes the scheduled event queue, simulated time, interface counters, switch MAC learning tables, ARP neighbor state, active cable transmissions, and packet/event trace references. Physical and operational link state is not duplicated: the simulator consumes the Phase 1 `PhysicalNetworkSnapshot`. A switch MAC table maps a learned source `MacAddress` to the actual ingress `InterfaceId`, not just to a device. Durable project settings include topology and configured values, including each interface's MAC and IPv4 configuration; learned MAC entries and transient event queues are not saved.

## Error behavior

Validation errors, unsupported features, invalid state transitions, and internal failures have distinct codes. No broad catch should convert failures into empty success responses. Worker failures are surfaced to the host and UI; they must not silently leave a stale "running" indicator.

## Rust migration gate

Profile realistic scenarios and define measurable limits (topology size, event throughput, memory, UI responsiveness) before considering a Rust engine. If a port is justified, preserve this contract and run identical serialized scenario fixtures through TypeScript and Rust, comparing state snapshots and event traces. Do not migrate merely because Rust is available.
