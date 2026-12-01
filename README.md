# NETLAB DC

NETLAB DC is a local-first Windows desktop network engineering and data-center simulator. The current application implements the **Milestone 3 network workspace foundation**, **Phase 1 physical/interface state evaluation**, and the first **Phase 2 Ethernet/IPv4 simulation slice**: canonical project-backed topology editing, modular device hardware, port-aware cabling, derived link state, Layer 2 switching, ARP, and ICMP echo.

## Status

- **Milestones 0–1:** Architecture and visual-design contracts are approved. The standalone preview remains reference material, not production UI.
- **Milestones 0–2:** Architecture/design contracts, Tauri 2 + Rust native shell, React/TypeScript/Vite application, project lifecycle, validation, and `.netlab` persistence are implemented.
- **Milestone 3:** Schema v6 with explicit v1–v5 migrations, catalog-driven pluggable SFP/SFP+ and NIC hardware, generated persistent interfaces/MACs, device power state, physical cable/interface compatibility validation, atomic topology commands with undo/redo, a Zustand canonical project store, and the interactive XYFlow topology workspace are implemented.
- **Phase 1 physical state:** A deterministic domain engine derives interface hardware availability, administrative/operational state, and physical connection state from canonical project data. Copper Ethernet links use Copper Straight-Through by default; hardware profiles explicitly model Auto-MDI/MDI-X for supported interfaces, including direct PC-to-PC links. Legacy projects that reference Copper Cross-Over remain loadable and are evaluated using the straight-through profile. Compatible non-Ethernet cables report physical attachment while operational behavior remains unknown. The derived snapshot is rebuilt on open and incrementally updated for affected devices/connections; it is not persisted.
- **Phase 2 simulation:** A deterministic TypeScript engine consumes the Phase 1 physical snapshot and models Ethernet frame transmission, per-interface counters, Layer 2 MAC learning/forwarding on supported Layer 2 switches, ARP resolution/cache aging, and same-subnet IPv4 ICMP echo. Simulation time is virtual microseconds; queue ordering is stable. IPv4 interface configuration is saved in the existing project model. Runtime queues, packet history, MAC tables, ARP cache, and counters are rebuilt rather than persisted.
- **Simulation UI:** The topology workspace provides queue-ping, start/pause/resume/step/reset, event-rate, ping results, packet/event inspection, and transmission markers driven by active frames. Completed successful ICMP attempts update health only on links the frames actually traversed; failed or incomplete attempts do not fabricate a healthy path. The existing device interface details allow IPv4/prefix/gateway configuration.
- **Verification:** Frontend tests, production build, and Rust tests are available through the commands below. Native GUI launch and packaging still require the Windows WebView2 and MSVC/Rust prerequisites.
- **Architecture direction:** Tauri 2 + Rust native integration and file operations; React, TypeScript, Vite, Zustand, and XYFlow for the 2D workspace; Three.js/React Three Fiber remains planned for a later 3D view.
- **Simulation boundary:** the deterministic engine is independent of React, Zustand, Tauri, and filesystem modules, and currently runs synchronously in the frontend. A Web Worker adapter is a future option, not part of this phase.
- **Canonical model:** the GUI, 2D topology workspace, and project persistence use one versioned project/network model. CLI and 3D data-center integrations are not implemented.
- **Visual quality principle:** professional quality is required across every major screen; Rack Elevation and 3D Data Center receive extra fidelity without displacing attention from other modules.
- **Current deliverables:** desktop shell and project lifecycle; schema v7 plus preserved v1–v6 schemas; domain catalog, modular hardware, commands, MAC assignment, and topology workspace; Config-tab IPv4 mode and DNS settings; product/domain/project/simulation/configuration/scenario/protocol specifications; architecture decisions; visual design package; and a standalone clickable design preview.
- **Not implemented:** routing or inter-subnet forwarding, VLANs/STP, IPv6, DHCP, DNS, NAT, TCP, live PHY/autonegotiation, protocol operation on telephone/console/serial/coax/USB links, CLI, 3D Data Center, and Rack Elevation. Switches use one untagged broadcast domain. Routers can act as configured ICMP endpoints but do not forward packets. Physical state is model-derived, not observed from real network hardware.

## Desktop application

The application uses Tauri 2 with React, TypeScript, Vite, Zustand, and XYFlow. Its Windows identity is `NETLAB DC` (`com.netlabdc.desktop`). Native file operations are limited to `.netlab` project files. Version 1 through 6 projects are validated and explicitly migrated in memory to schema v7; legacy fixed router/switch ports become installed transceivers while retaining interface identities and cable references, and v6 Ethernet configuration defaults to Static mode. Existing devices default to powered on where their source format has no power state. Opening or failed migration does not write to the source file. Saves validate the v7 document and use recoverable atomic file replacement.

### Development and verification

Install Node.js, Rust, the Microsoft C++ build tools for the MSVC Rust target, and the WebView2 runtime. From the project root:

```powershell
npm.cmd install
npm.cmd run tauri dev
npm.cmd test
npm.cmd run build
cargo test --manifest-path src-tauri\Cargo.toml
npm.cmd run tauri build -- --bundles msi nsis
```

`npm run tauri dev` launches the native desktop window. `npm run dev` serves the frontend for development and UI checks only; native project dialogs and file commands require the Tauri shell. The standalone design preview below remains independent of the application.

## Review deliverables

- [Product scope](docs/architecture/00-product-scope.md)
- [Canonical domain model](docs/architecture/01-domain-model.md)
- [Project format and migration contract](docs/architecture/02-project-schema.md)
- [Simulation engine contract](docs/architecture/03-simulation-engine-contract.md)
- [Event schema](docs/architecture/04-event-schema.md)
- [CLI/configuration contract](docs/architecture/05-cli-and-configuration-contract.md)
- [First complete networking scenario](docs/architecture/06-first-network-scenario.md)
- [Protocol support matrix](docs/architecture/07-protocol-support-matrix.md)
- [MAC address assignment and validation contract](docs/architecture/08-mac-address-contract.md)
- [Balanced development roadmap and milestone gates](docs/architecture/09-development-roadmap.md)
- [Project JSON Schema v6](project.schema.json)
- [Project JSON Schema v5](project.schema.v5.json)
- [Project JSON Schema v4](project.schema.v4.json)
- [Project JSON Schema v3](project.schema.v3.json)
- [Project JSON Schema v2](project.schema.v2.json)
- [Project JSON Schema v1](project.schema.v1.json)
- [Example scenario project (v1 migration fixture)](examples/first-network-scenario.json)
- [Visual design system](design/00-design-system.md)
- [Navigation and user flows](design/01-navigation-and-user-flows.md)
- [Component catalog](design/02-component-catalog.md)
- [Screen specifications](design/03-screen-specifications.md)
- [Device artwork guidelines](design/04-device-artwork-guidelines.md)
- [Interaction specifications](design/05-interaction-specifications.md)
- Architecture decisions: [desktop](decisions/ADR-001-desktop-architecture.md), [TypeScript engine](decisions/ADR-002-typescript-simulation-engine.md), [canonical model](decisions/ADR-003-canonical-network-model.md), [storage](decisions/ADR-004-project-storage.md)

## Open the design preview

Open `design-preview/index.html` directly in a modern desktop browser. It uses local HTML, CSS, JavaScript, and inline original SVG concepts; it does not require a server, installation, paid service, or external network resource.

The preview contains 18 navigable screen studies, including Data Center Management, a detailed rack elevation, a CSS-rendered 3D-scene concept, and matching PC/switch device-window and CLI patterns. Navigation, selections, rack-side controls, and command input are illustrative only. It does not create/open projects, persist configuration, parse CLI commands, run a simulation, or generate network packets; the 3D scene is not a Three.js runtime. The top banner and in-screen notices identify these limitations.

## Initial scenario contract

The first functional networking slice is PC-A -> Ethernet switch -> PC-B with port-specific cable endpoints, GUI IPv4 configuration, Ethernet forwarding and MAC learning, ARP, same-subnet IPv4/ICMP ping, realtime and step modes, packet/event inspection, and save/reopen. Simulation runtime state is intentionally not persisted; reopening reconstructs it from the saved topology and hardware. Routing and advanced protocols must wait until this vertical slice is reviewed and stable.

## Approval gate

The current networking simulation phase is ready for review. Do not begin routing or additional protocol phases until this implementation is reviewed and explicitly approved.
