# Component Catalog

## Application chrome

- **App header:** menu, project title/dirty marker, save, undo/redo, mode switch, help.
- **Workspace tabs:** Topology, Data Center, Monitor; disabled/future entries must not look active.
- **Command toolbar:** contextual actions such as select, cable, delete, align, zoom.
- **Status strip:** selection, zoom, simulation state, validation summary; no decorative KPIs.

## Topology components

- **Device palette:** search field, category list, dense device rows with custom thumbnails and capability text.
- **Device node:** original artwork, name, model/role, status, selection outline, explicit port hotspots.
- **Port marker:** short label, occupancy/link state, focus ring, hit target larger than visible glyph.
- **Cable/link:** orthogonal or clean curved path, selected/error states, endpoint port labels when useful.
- **Canvas:** subtle engineering grid, pan/zoom, alignment guides, minimap only if it improves navigation at tested scales.
- **Inspector:** identity, device-specific tabs, interface table, configuration validation.

## Device experiences

- **Device window:** consistent title bar and Physical / Config / Desktop / CLI tabs; content varies by device capability.
- **Physical view:** recognizable chassis and interactive port map; unsupported modules are not shown as functional controls.
- **Config form:** labelled fields, inline validation, explicit apply/dirty behavior, values read from canonical state.
- **Desktop view:** PC-specific utilities only when their backend behavior exists; otherwise omitted or explicitly marked planned.
- **CLI terminal:** prompt, history, output, input, and error states; command capability is documented per device.

## Simulation and inspection

- **Mode control:** explicit Realtime/Simulation selection and run/pause/step controls.
- **Event table:** sortable chronological rows, filters, selected state, empty state, outcome labels.
- **Packet inspector:** layer sections with copyable technical values and clear forwarding rationale.
- **Notification:** non-blocking status messages with action or context; persistent failures also remain discoverable.

## Data-center components

- **Data Center Management:** site/room/rack inventory, equipment list, location/role/state, placement actions, port/cable inventory, and navigation to the same object in topology, elevation, or 3D.
- **Rack elevation:** numbered U positions, front/rear view, occupied/free U state, placed equipment, selected-device inspector, and per-rack cable/port summary.
- **Rack device:** U-accurate front/rear silhouette, chassis details, device ID/model, role/status, accessible selection, and link/cable endpoints where represented.
- **Patch panel and PDU:** explicit numbered ports, pass-through/cable relationships, port labels, and physical placement; never substitute for active network-device identity.
- **Physical cable path:** cable identity/type/label, endpoints, optional intermediate patch-panel ports, route/side, and connection state; selecting a segment highlights the related ports and equipment.
- **3D scene controls:** orbit, pan, zoom, reset view, selected outline, rack/row labels, hierarchy, device inspection, physical-link navigation, and direct links to 2D topology and rack elevation.
- **Monitor table/chart:** only real modeled/session values; label units, time range, and source. No sample metric is presented as current state.

## Visual quality gate

Every module has a reviewed visual baseline before implementation, and acceptance includes its complete functional states—not only the happy-path screenshot. A screen is not complete if it lacks meaningful empty/error/selection/focus behavior, uses noncanonical sample data, or renders controls that do not map to supported behavior. Signature 3D/rack views receive a fidelity review in addition to the same baseline gate.

## Shared states

Components define default, hover, keyboard focus, selected, disabled, loading, empty, validation error, and operational/failure status as relevant. Focus and selection are visibly distinct. Errors appear near their cause and in a discoverable summary when needed. Empty states explain the next action without pretending data exists.
