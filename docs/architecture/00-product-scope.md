# NETLAB DC Product Scope

## Vision

NETLAB DC is a local-first Windows desktop application for designing, configuring, and learning from network and data-center topologies. It combines a port-aware 2D topology editor, device-specific configuration experiences, an inspectable deterministic network simulator, and physical/rack/3D views that all represent the same project.

The product is inspired by the workflow of professional network engineering tools and educational network simulators. It is not a Cisco product, does not emulate Cisco IOS, and must not imply vendor equivalence or production network behavior where that behavior has not been implemented and tested.

## Product-wide quality and signature experiences

Every major module receives professional design and engineering attention: project management, device library, topology, physical/device views, GUI configuration, CLI, simulation, packet/event inspection, monitoring/NOC, data-center management, rack elevation, 3D data center, and settings. The 3D environment and rack elevation are signature experiences and receive additional fidelity, interaction, and navigation work; they do not justify prototype-quality treatment of other modules.

Major features ship with a coherent visual design, keyboard/accessibility behavior, error and empty states, functional acceptance criteria, and tests at the same milestone as their core behavior. A polished mock screen or 3D scene does not count as a finished feature.

## Intended users

- Networking students and instructors who need observable, repeatable scenarios.
- Network engineers who want a visual way to reason about topology and selected protocol behaviors.
- Data-center planners who want logical and physical views of a modeled environment.

Initial releases prioritize education and design exploration. They are not intended to configure, connect to, or control production equipment.

## Primary workflows

1. Create or open a project.
2. Add devices to the logical workspace and connect specific ports.
3. Configure devices using GUI controls or a scoped device CLI.
4. Run, pause, or step a deterministic simulation.
5. Inspect events and packet fields to understand forwarding decisions.
6. Save and reopen a project without losing topology or configuration.
7. As later milestones land, place the same modeled devices in racks and explore data-center layouts.

## Functionality classification

### Initial implementation scope

- Windows desktop shell and versioned project file lifecycle.
- PCs and a basic Ethernet switch in the initial scenario.
- Stable device/interface/port/link IDs and port-specific links.
- GUI and scoped CLI configuration through shared typed operations.
- TypeScript deterministic simulation in a Web Worker, independent of React and Tauri.
- Ethernet switching with MAC learning, ARP, IPv4, and ICMP ping.
- Realtime and step-by-step simulation, event list, and packet inspection.
- Save/reopen of the complete first scenario.
- Consistent professional design quality across the menu, project management, device experiences, topology, CLI, simulation, packet inspection, and application shell.

### Planned functionality, not supported until implemented and tested

VLAN, STP, LACP, DHCP, DNS, static routing, OSPF, BGP, ECMP, VXLAN, EVPN, VTEP, MLAG concepts, storage networking, server/rack management, passive patch panels and physical cable paths, ToR, leaf-spine, rack elevation, 3D data-center view, and monitoring/NOC.

### Explicitly out of scope for initial versions

- Cisco IOS or any proprietary network OS emulation.
- Full standards conformance claims for any protocol.
- Live network traffic capture, host networking, or packet injection.
- Connecting to or managing physical network infrastructure.
- Arbitrary third-party device firmware execution.
- Cloud accounts, mandatory online services, or external runtime dependencies for the preview.
- Enterprise multi-user collaboration or centralized project hosting.

## Non-functional requirements

- **Determinism:** the same project, seed, and command sequence yield the same simulated event sequence.
- **Modularity:** the TypeScript engine has no React/Tauri dependency and runs behind a worker interface.
- **Persistence:** project files are versioned, validated, recoverable on failure, and independent of UI component state.
- **Clarity:** unsupported commands and invalid configurations fail explicitly; the UI never displays a success-shaped fallback.
- **Responsiveness:** long-running simulation work does not block the UI thread.
- **Traceability:** simulated packet outcomes can be explained with event records.
- **Local-first:** projects can be created, saved, and reopened without network access.
- **Accessibility:** keyboard focus, readable contrast, text labels, and non-color state cues are designed in from the beginning.
- **Visual parity:** a shared component system and review gate keep all major screens at professional quality; signature features add fidelity without reducing attention elsewhere.
- **Windows distribution:** packaged builds and WebView2 assumptions are tested on clean Windows environments before release.

## Technical limitations and expansion

The first simulator models selected behavior, rather than running operating-system networking stacks. It will not automatically reproduce every vendor implementation, timing detail, or failure mode. Support matrices and scenario tests define the actual contract.

Future growth should add behavior behind stable device/configuration/event contracts. A Rust engine may be evaluated only if profiling on representative topologies demonstrates that TypeScript performance is insufficient. A replacement must pass shared behavioral/golden tests before it can become the default engine.
