# NETLAB DC Development Roadmap

## Delivery rules

- Milestones are sequential unless a dependency is explicitly independent. Do not start a milestone before its dependencies pass acceptance and the user approves the preceding review gate.
- A milestone is complete only when functional acceptance, automated tests, documentation, and visual review all pass. A convincing mockup is not functional acceptance.
- Every major module has the same professional visual-quality gate: coherent use of the design system, complete empty/error/selection/focus states, keyboard behavior, useful density, and no fabricated live state. Rack Elevation and 3D Data Center receive extra fidelity/interaction review as signature experiences; the quality of other screens is not traded away.
- Preserve the canonical project/device/interface/port/MAC/cable model. GUI, CLI, topology, persistence, simulation, rack, and 3D views use stable domain IDs and shared operations.
- Add protocol behavior in small deterministic increments. Unsupported behavior stays visibly unsupported; it is not represented by controls that appear to work.
- Each milestone ends with a review and explicit approval before moving forward.

Milestones 0–2 are the completed foundation. Milestone 3 is implemented and awaiting review; Milestone 4 and later milestones remain planned until the preceding milestone is reviewed and explicitly approved.

## Milestone 0 — Product and architecture contracts

**Status:** Architecture package drafted.

**Scope:** Confirm product boundaries, Tauri/React/TypeScript/Rust roles, modular TypeScript simulation, canonical model, persistence and protocol contracts.

**Expected files/modules:** `docs/architecture/00-product-scope.md` through `08-mac-address-contract.md`; `decisions/ADR-*.md`; `project.schema.json`; `examples/first-network-scenario.json`.

**Dependencies:** None.

**Technical risks:** Prematurely promising vendor fidelity; UI-derived data models; non-deterministic MAC or simulation identity; unsupported features being mistaken for implemented behavior.

**Acceptance criteria:** Requirements and exclusions are explicit; interfaces have stable persisted locally administered unicast MACs; generated MACs are deterministic and collision-checked; example values are unique, canonical, and stable under device rename; physical and logical identities are distinguished.

**Automated tests/checks:** JSON parsing; full Draft 2020-12 schema validation once a validator is selected; example validation; MAC format/bit/uniqueness checks; deterministic test vectors; duplicate and invalid-address rejection. These are required automated checks, not a reason to install tooling during the planning-only phase.

**Expected visual result:** None; this phase defines the product/design contracts and is not a production UI.

## Milestone 1 — Balanced visual design and project-model review

**Status:** Design package and preview are under refinement; pending user approval.

**Scope:** Screen designs for the whole application; shared design system; interactive, clearly mock-only preview; domain/schema/example alignment; consistent device-window treatment; explicit Data Center Management, Rack Elevation, and 3D Data Center concepts.

**Expected files/modules:** `design/00-design-system.md` through `05-interaction-specifications.md`; `design-preview/index.html`, `styles.css`, and `app.js`; `docs/architecture/01-domain-model.md`, `project.schema.json`, and `examples/first-network-scenario.json`; this roadmap.

**Dependencies:** Milestone 0.

**Technical risks:** Beautiful but shallow screens; inconsistent device windows; a decorative 3D room without a strong data-center identity; sparse rack detail; mock data that contradicts canonical MAC values; navigation dead ends; visual emphasis on signature features at the expense of the rest.

**Acceptance criteria:** All preview screens are navigable; main menu, project management, topology, device library/config/physical/desktop/CLI, simulation, event list, packet inspector, monitoring/NOC, data-center management, rack, 3D, and settings share a coherent professional system. Rack elevation communicates U occupancy, equipment, physical ports/cabling, and selection. The 3D view has a clear industrial identity, legible room/row/rack hierarchy, equipment detail, and direct links to other views. All mock interactions say they are mock-only and do not imply simulation or persistence.

**Automated tests/checks:** Browser smoke test visits each screen and checks navigation/title; JavaScript syntax check; schema/example validation and MAC uniqueness/format/vector checks; static check that preview sample MACs match the example. Manual design review remains necessary for visual fidelity and usable canvas/rack/scene proportions.

**Expected visual result:** A cohesive, reviewable professional application concept across all major modules; rack and 3D views have signature-level detail without making other areas feel unfinished.

## Milestone 2 — Windows desktop and project lifecycle foundation

**Status:** Source implementation and lifecycle regression tests are complete. Native GUI launch and installer output still require a Windows environment with the Rust/MSVC and WebView2 prerequisites.

**Scope:** Tauri 2 shell and Windows identity; React/TypeScript/Vite application; basic navigation and settings information; project creation, metadata editing, native Open/Save/Save As dialogs, `.netlab` serialization, shared JSON Schema validation, cross-reference checks, recoverable atomic file writes, and the explicit v1-to-v2 migration added in Milestone 3.

**Expected files/modules:** `src-tauri/` (Rust file commands, dialog permissions, packaging and Windows icons); `src/App.tsx` and `src/App.css` (provisional shell); `src/features/projects/` (native adapter and lifecycle); `src/domain/project/` (canonical project types, validation and serialization); `src/**/*.test.ts`; root package/build configuration and `project.schema.json`.

**Dependencies:** Approved Milestone 0 contracts and explicit authorization to begin Milestone 2.

**Technical risks:** WebView2 differences, Tauri capability overreach, atomic replacement on Windows, schema migration loss, path/permission edge cases, and packaging failures on clean Windows.

**Acceptance criteria:** The Tauri window launches without manually opening a browser; create/open/save/save-as/close works locally; project metadata and configurations survive serialization; malformed projects and unsupported versions fail clearly; saves preserve the previous file and dirty state on failure; the app requires no runtime network access.

**Automated tests/checks:** Vitest project-schema, referential-integrity, lifecycle, cancellation, and round-trip tests; Rust tests for native header validation and atomic replacement; production frontend build; Tauri dev/build/package smoke test on Windows. The Rust/Tauri checks must still be run on a machine with the Windows toolchain.

**Expected visual result:** A clean, provisional engineering application shell with project creation/open states, project overview and metadata editing, settings/about information, clear save state, and actionable error/unsaved-change dialogs. The design preview is preserved and the final visual overhaul remains on hold.

## Milestone 3 — Canonical model, device library, and 2D workspace

**Status:** Implemented; ready for review. Packet simulation, CLI/configuration windows, routing behavior, Rack Elevation, and 3D remain explicitly out of scope.

**Scope:** Strict schema v5 plus sequential v1–v4 compatibility migrations; a centralized five-model device catalog, initially empty SFP/SFP+ network positions on routers/switches, compatible pluggable transceivers, NIC-based PC/server interfaces, device power state, generated interfaces and persistent MACs; connector/media/speed/fiber-mode-aware cable validation; validated domain commands and stable-ID undo/redo; canonical Zustand project state and lifecycle; XYFlow topology projection, categorized palette, device placement, pan/zoom, grid/snap, device movement and multi-selection, port-aware cabling, inspector, and viewport persistence.

**Expected files/modules:** `project.schema.json`, `project.schema.v1.json`; `src/domain/project/`, `src/domain/network/`, `src/domain/commands/`, `src/state/projectStore.ts`, `src/features/projects/`, `src/features/topology/`, `src/features/device-library/`, and Rust project-file handling in `src-tauri/`.

**Dependencies:** Milestone 2.

**Technical risks:** React Flow leaking into persisted state; unsupported hardware profiles or inaccurate interface rendering; module removal destroying connections/configuration; project migration or save failure losing source data; stale projections or dirty state; accessible placement/cabling gaps.

**Acceptance criteria:** All five catalog devices use the specified default hardware. Compatible modules are validated, generate real interfaces, and persist; removing connected/configured interfaces is blocked. Exact interface endpoints reject same-device, incompatible-media, occupied, and dangling connections. Device/cable identities, MACs, hardware, position, viewport, and v1 migrated data persist through save/reopen. The canvas and inspector project from canonical state; undo/redo restores stable identities; failed migration/save preserves the source.

**Automated tests/checks:** Frontend unit/integration suite, schema and migration tests, domain/hardware/MAC/command/undo tests, topology projection and workspace interaction tests, save/reopen and failure-preservation tests, Rust tests, and production frontend build.

**Expected visual result:** Functional engineering canvas with categorized palette, legible device interfaces and empty/filled slots, exact cable handles, selection and error states, persistent viewport, and working project controls without a full visual redesign.

## Milestone 4 — Device configuration GUI and CLI synchronization

**Scope:** Shared typed configuration operations; PC IP configuration; device-specific Physical/Config/Desktop/CLI windows; scoped command grammar/parser and command history; MAC and port identity displays; GUI and CLI edits use the same commands and validation.

**Expected files/modules:** `src/domain/configuration/`; `src/features/device-window/`; `src/features/device-config/`; `src/features/cli/`; `src/features/physical-view/`; `src-tauri` remains limited to native concerns; `tests/configuration/`, `tests/cli/`.

**Dependencies:** Milestone 3.

**Technical risks:** GUI and CLI state divergence; unsafe parser shortcuts; command grammar implying IOS compatibility; tab content differing by device capability; MAC regeneration on rename/reload.

**Acceptance criteria:** Configure IPv4 through GUI and observe identical canonical state in CLI/device inspector; apply the equivalent supported command and observe the GUI update; invalid commands/values do not mutate state and explain the error; stable MACs persist.

**Automated tests/checks:** Shared command behavior tests invoked through both GUI adapter and CLI parser; parser valid/invalid corpus; dirty-state and persistence tests; accessibility/keyboard navigation tests for tabs/forms/terminal.

**Expected visual result:** All device-specific windows share title bar, identity/status header, tab strip, spacing, and error treatment; physical artwork and port map are clear; CLI has professional terminal density and focus treatment.

## Milestone 5 — Deterministic simulation kernel and trace contract

**Scope:** Build the React/Tauri-independent TypeScript engine package and worker protocol; deterministic event queue/clock; interface/link runtime; typed Ethernet, ARP, IPv4, ICMP, and event/packet trace contracts; event list and packet inspector foundations.

**Expected files/modules:** `packages/simulation-core/`; `packages/simulation-worker/`; `src/domain/packets/`; `src/features/simulation/`; `src/features/events/`; `src/features/packet-inspector/`; `tests/simulation/`.

**Dependencies:** Milestone 3; Milestone 4 command contracts.

**Technical risks:** UI-thread blocking, nondeterministic scheduling, untraceable packet mutations, worker protocol drift, runtime data leaking into durable project files.

**Acceptance criteria:** Same project revision/seed/input sequence produces the same event trace; stepping consumes exactly one defined event; engine imports without React or Tauri; event references resolve to real device/interface/port/MAC identities.

**Automated tests/checks:** Pure deterministic kernel unit tests; golden event traces; worker message contract tests; packet field and causal-reference tests; repeated-run determinism test; responsiveness test at agreed topology size.

**Expected visual result:** Event list and packet inspector integrate with the workspace as docked/side panels, show typed layer fields and causal explanations, and have meaningful empty/selected/failure states.

## Milestone 6 — First complete networking scenario (first functional release gate)

**Scope:** Fully deliver PC-A -> Ethernet switch -> PC-B: port-specific cabling; PC IPv4 GUI configuration; CLI synchronization; Ethernet forwarding; MAC learning against actual ingress interface; ARP request/reply; IPv4/ICMP ping; realtime and step simulation; event/packet inspection; save/reopen.

**Expected files/modules:** Integration across `src/domain/`, `src/features/topology/`, `device-window/`, `cli/`, `simulation/`, `events/`, `packet-inspector/`, and `projects/`; `tests/scenarios/first-ping/`.

**Dependencies:** Milestones 2–5.

**Technical risks:** Incomplete ARP/MAC lifecycle; frames using MAC values detached from interface IDs; realtime/step divergence; visually animated success without correct trace; reload changing device/interface IDs or MACs.

**Acceptance criteria:** Fresh project can be built through the UI, configured by GUI or CLI, pinged successfully, and saved/reopened with the same result and identities. The trace explains ARP resolution, switch source learning on ingress interface, forwarding decision, ICMP request, and reply. Step and realtime produce equivalent ordered outcomes.

**Automated tests/checks:** End-to-end first-ping scenario; golden frame/ARP/ICMP traces; source/destination MAC-to-interface identity checks; ingress-interface MAC-learning test; GUI/CLI equivalence; deterministic realtime/step equivalence; save/reopen then rerun.

**Expected visual result:** Finished PC/switch topology and device experiences, synchronized configuration, live/step state controls, clear event outcomes, and professionally readable packet inspection. This is the first milestone that counts as a working network simulator.

## Milestone 7 — Switched-network protocols

**Scope:** Add VLAN segmentation, access/trunk behavior, STP loop prevention, LACP aggregation, then DHCP and DNS as separately testable capabilities. Do not expose a protocol UI before its engine behavior is supported.

**Expected files/modules:** `packages/simulation-core/protocols/{vlan,stp,lacp,dhcp,dns}/`; device capability/config schemas and migrations; GUI/CLI forms and syntax; protocol support matrix; `tests/protocols/`.

**Dependencies:** Milestone 6.

**Technical risks:** Scope creep into partial standards claims; interactions between protocol states; backward-compatible project schema; mismatched CLI/GUI workflows.

**Acceptance criteria:** Each protocol has an explicit supported subset, configuration validation, inspectable events, reproducible scenarios, and documented limitations. Existing first-ping project remains valid.

**Automated tests/checks:** Per-protocol unit and scenario tests; cross-protocol interaction cases; malformed configuration rejection; regression suite for first-ping and project migrations.

**Expected visual result:** VLAN/STP/LACP/DHCP/DNS controls and event details fit the established device window, event, and packet-inspector patterns; unsupported settings remain absent or explicitly unavailable.

## Milestone 8 — Routed networks and BGP foundation

**Scope:** Add router/L3 interface model, IPv4 forwarding and route tables, static routing, OSPF, and BGP in a staged implementation with explicit support boundaries.

**Expected files/modules:** `packages/simulation-core/routing/`; router/L3 device models; routing configuration/CLI screens; routing event and packet-inspector fields; `tests/routing/`.

**Dependencies:** Milestone 7 or a reviewed explicit protocol dependency decision after Milestone 6.

**Technical risks:** Protocol complexity and convergence, route selection determinism, ambiguous support claims, performance under larger topologies.

**Acceptance criteria:** Static, OSPF, and BGP scenarios are deterministic and distinguish configured/learned routes; packet paths and failures include an explainable forwarding/convergence reason.

**Automated tests/checks:** Route-selection unit tests; OSPF/BGP adjacency and convergence scenarios; deterministic convergence and failure/recovery traces; routing GUI/CLI equivalence.

**Expected visual result:** Router and L3-switch windows show interfaces, neighbors, routes, and state in the shared device design language; packet inspector explains each routed hop.

## Milestone 9 — Data Center Management, racks, servers, and physical cabling

**Scope:** Add site/room/rack inventory; canonical server/ToR/leaf/spine device capabilities; U-accurate rack placement; front/rear views; patch-panel/passive-port mappings; physical cable segments and derived paths; logical/physical cross-navigation.

**Expected files/modules:** `src/domain/datacenter/`; project schema migration; `src/features/datacenter-management/`; `src/features/rack-elevation/`; `src/features/physical-cabling/`; device artwork; `tests/datacenter/`.

**Dependencies:** Milestone 6; Milestone 8 for routed leaf/spine behavior, though inventory/rack management may be implemented as a bounded independent slice after Milestone 6.

**Technical risks:** Duplicate physical and logical identity; U overlaps; front/rear port ambiguity; patch-panel continuity errors; schema evolution; manufacturing unsupported device behavior through artwork.

**Acceptance criteria:** Existing canonical devices can be placed/moved; occupied U validation works; cable segments reference real ports; passive-panel paths resolve unambiguously; logical links remain distinct from physical placement; same device/port selection resolves in every applicable view.

**Automated tests/checks:** Rack capacity/overlap/orientation tests; port and patch-panel continuity tests; cable path derivation; schema migration; 2D/rack/device identity synchronization; physical-to-logical navigation integration tests.

**Expected visual result:** Data Center Management provides useful inventory and rack control. Rack Elevation is a signature-grade engineering view with detailed devices, numbered ports, occupancy, cabling, selection, and device inspection—not an empty frame with decorative blocks.

## Milestone 10 — Leaf-spine fabric: BGP underlay and ECMP

**Scope:** Implement ToR/leaf-spine topology patterns, BGP underlay, equal-cost multi-path route installation/selection, deterministic flow hashing, and failure/reconvergence inspection.

**Expected files/modules:** `packages/simulation-core/fabric/`; topology templates (not fixed hidden topology); BGP/ECMP device configuration; `tests/datacenter/fabric/`.

**Dependencies:** Milestones 8 and 9.

**Technical risks:** BGP convergence scale, nondeterministic path selection, hiding equal-cost routes, confusing physical links with routing adjacencies.

**Acceptance criteria:** Leaf-spine traffic uses only valid computed paths; equal-cost behavior is repeatable and inspectable; link/node failure changes paths with traceable convergence; physical cables and logical adjacencies remain distinct.

**Automated tests/checks:** Reference fabric scenarios; ECMP hash repeatability/distribution; BGP adjacency/convergence; failure/recovery path assertions; project save/reopen regression.

**Expected visual result:** Data Center Management and topology show explicit leaf/spine roles and port-level fabric links; rack view remains detailed and consistent; route/ECMP inspection is readable and does not crowd the canvas.

## Milestone 11 — VXLAN/EVPN, VTEPs, MLAG, and storage networking

**Scope:** Add VTEP and overlay models, VXLAN encapsulation, EVPN control-plane behavior, tenant/segment state, MLAG concepts, and separately scoped storage-network capabilities.

**Expected files/modules:** `packages/simulation-core/overlay/`; `packages/simulation-core/storage/`; overlay/MLAG/storage GUI and CLI views; typed packet layers/events; `tests/datacenter/overlay/`, `tests/datacenter/storage/`.

**Dependencies:** Milestones 7, 8, 9, and 10; protocol-specific design review.

**Technical risks:** Large protocol scope, interoperability assumptions, false vendor/standards fidelity, difficult packet nesting and causal traces, overstated storage semantics.

**Acceptance criteria:** Each implemented subset is explicitly documented; VTEP/EVPN state resolves to canonical device/interface IDs; encapsulated packets expose inner/outer layers; MLAG and storage failure behavior is observable and deterministic.

**Automated tests/checks:** Overlay reachability and isolation scenarios; EVPN route/state tests; packet encapsulation/decapsulation golden traces; MLAG peer/failure scenarios; storage-specific behavior and isolation tests.

**Expected visual result:** Fabric, overlay, MLAG, and storage status appear as contextual engineering views with no generic-dashboard sprawl; topology, packet inspection, and rack views remain legible and cross-linked.

## Milestone 12 — Signature 3D Data Center

**Scope:** Implement Three.js/React Three Fiber spatial environment generated from canonical sites, rooms, racks, device placements, and physical cable paths; selection, inspection, navigation, and camera state.

**Expected files/modules:** `src/features/datacenter-3d/`; shared scene/device materials and geometry; domain-to-scene selectors; `tests/datacenter-3d/`.

**Dependencies:** Milestone 9; Milestone 10 for representative leaf-spine scene content.

**Technical risks:** GPU/performance and WebView2 compatibility; accessibility in 3D; scene scale/orientation; visual performance overshadowing other workflow needs; duplicate scene objects or identities.

**Acceptance criteria:** Scene objects are generated from canonical IDs; selection and details synchronize with Data Center Management, Rack Elevation, device configuration, and topology; camera controls work with keyboard alternatives; rendering failure has a useful 2D fallback; large-scene performance meets agreed targets.

**Automated tests/checks:** Scene projection identity tests; selection/cross-view integration tests; camera/control input tests; WebView2 rendering smoke test; performance budget and visual regression snapshots on representative scenes.

**Expected visual result:** Distinctive, high-fidelity industrial data-center environment with aisle/row/rack orientation, detailed equipment, selectable physical cabling, useful inspection, and professional navigation. It is a spatial projection of the same model, not a disconnected 3D demo.

## Milestone 13 — Monitoring/NOC, release hardening, and Windows distribution

**Scope:** Monitoring/NOC views backed by actual simulation/project data; diagnostics and logs; accessibility/performance/security review; packaging, signing decision, update strategy decision, and clean-machine Windows release tests.

**Expected files/modules:** `src/features/monitoring/`; `src/features/diagnostics/`; `src-tauri/` packaging/capability configuration; `tests/e2e/`; release documentation and CI workflows.

**Dependencies:** Milestones 2–12, staged by which telemetry sources are available.

**Technical risks:** Fake/live telemetry confusion; high event volumes; Windows installer and WebView2 variations; unbounded log/project growth; release regressions.

**Acceptance criteria:** Every metric labels its source/time scope; no demo data is shown as live; core user flows work on a clean Windows install; accessibility, responsiveness, project recovery, and performance targets pass.

**Automated tests/checks:** Full unit/integration/E2E suites; large trace and project stress tests; Windows clean-install/launch/open/save tests; accessibility checks plus manual keyboard review; release artifact verification.

**Expected visual result:** Monitoring/NOC is an operational engineering surface consistent with other modules, with useful empty/stale/error states and direct navigation to source devices/events; no module is visually left behind at release.

## First implementation milestone

Milestone 3 is ready for review. Do not begin **Milestone 4: Device configuration GUI and CLI synchronization** until Milestone 3 is reviewed and explicitly approved. The first complete product-value gate remains **Milestone 6: the two-PC/switch first-ping scenario**. Advanced protocols and the 3D implementation must not precede the verified core scenario, canonical model integrity, and balanced screen design.
