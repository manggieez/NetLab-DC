# Simulation Event and Trace Schema

## Purpose

Events are the explanatory record of simulation behavior. They power step mode, the event list, packet inspection, and automated deterministic tests. A visual animation may consume events, but animation is not the event model.

## Required event envelope

Each event contains:

| Field | Meaning |
|---|---|
| `id` | Stable ID within a session; generated deterministically from the session sequence or explicit counter. |
| `sequence` | Monotonically increasing processing order. |
| `time` | Simulated time in integer ticks. |
| `type` | Namespaced event kind, e.g. `link.frame-received` or `arp.request`. |
| `deviceId` | Device processing or originating the event, if applicable. |
| `interfaceId` | Interface involved, if applicable. |
| `connectionId` | Physical connection involved, if applicable. |
| `packetId` | Trace-level packet/frame identity, if applicable. |
| `causedBy` | Optional parent event ID for request/response and forwarding causality. |
| `summary` | Short human-readable explanation; not a substitute for structured fields. |
| `details` | Type-specific structured data validated by its event type. |
| `outcome` | `processed`, `forwarded`, `dropped`, `rejected`, or another documented result. |

IDs reference canonical project entity IDs wherever possible. Events must remain inspectable after they have left the worker; the UI should not depend on mutable engine object references.

## Initial event types

- `simulation.ping-requested`
- `link.frame-transmitted`
- `link.frame-received`
- `switch.mac-learned`
- `switch.frame-forwarded`
- `switch.frame-flooded`
- `arp.request`
- `arp.reply`
- `ipv4.packet-forwarded`
- `icmp.echo-request`
- `icmp.echo-reply`
- `packet.dropped`
- `configuration.applied`
- `validation.failed`

The initial implementation should not emit protocol events for behavior it does not model. Event names can evolve only through a documented versioning policy.

## Packet trace structure

A packet/frame trace has a stable trace ID and typed snapshots of the relevant protocol layers. At minimum the first scenario should expose Ethernet source/destination/type, source interface identity, optional resolved destination interface identity, ingress and egress interfaces, ARP operation/address fields, IPv4 source/destination/protocol, and ICMP echo identifier/sequence/result. Ethernet source MAC must equal the configured MAC of the transmitting interface. For resolved unicast, destination MAC must equal the referenced receiving interface's configured MAC; broadcast ARP uses `FF:FF:FF:FF:FF:FF` and has no single destination interface.

The trace records forwarding decisions and reasons, such as learned unicast egress, unknown-unicast flood, ARP resolution required, or drop due to link/interface state. Switch learning events identify both learned source MAC and actual ingress interface ID. Address formatting belongs in presentation code; the persisted canonical representation is uppercase colon-separated hexadecimal.

## Ordering and determinism

Events are appended only when processed by the scheduler. Sequence order is authoritative when multiple events share a simulated timestamp. The expected scenario in `06-first-network-scenario.md` uses causal relationships and stable phase ordering; exact implementation tie-break rules must be frozen with the engine tests.

## UI presentation

The event list displays time, event type, device/interface, outcome, and summary. Selecting an event reveals structured details and related packet trace. Filters must be additive and reversible; hidden events remain in the trace and do not alter simulation behavior.
