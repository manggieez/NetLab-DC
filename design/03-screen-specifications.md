# Screen Specifications

These are design requirements for review, not implemented product functionality. The standalone preview covers representative screens; the full production UI is future work. All screens must meet the same professional visual/interaction/accessibility baseline. Rack Elevation and 3D Data Center receive extra fidelity reviews without reducing the quality gate for other modules.

## 1. Main Menu

- **Layout/navigation:** full-window dark shell, narrow product header, left primary actions, right recent-project list and support links.
- **Components/interactions:** New Project, Open Project, recent rows with path/date; project row opens on click/Enter.
- **Responsive:** two columns collapse to one below a desktop breakpoint.
- **Empty:** calm explanation and prominent New Project/Open Project actions.
- **Selected/error:** selected recent row has blue edge; missing recent file is marked unavailable with remove/relink action.

## 2. New Project / Project Selection

- **Layout/navigation:** modal or dedicated page reached from Main Menu; name, location, optional template.
- **Components/interactions:** file browse, validation, recent folders, Create/Cancel.
- **Responsive:** single column; dialog has bounded width and scrolls rather than clipping.
- **Empty:** no template preselected unless explicitly chosen.
- **Selected/error:** chosen folder and template are visible; invalid name/path is inline with a reason; creation failure preserves input.

## 3. Network Engineering Workspace

- **Layout/navigation:** top menu/toolbar; left palette/tool strip; large central canvas; right inspector; bottom dock tabs for CLI, Events, Packet Inspector, Console.
- **Components/interactions:** device selection/placement, select/cable tools, zoom/pan, grid, alignment guides, undo/redo, save, realtime/simulation controls.
- **Responsive:** canvas gets priority; palette and inspector collapse into tabs; bottom dock collapses to a tab strip.
- **Empty:** canvas prompt to add a device; palette remains available.
- **Selected/error:** device/port/link selection has clear outline and inspector; invalid cable shows endpoint-specific reason without creating an edge.

## 4. Device Selection Palette

- **Layout/navigation:** searchable left dock with categories: End Devices, Network, Security, Data Center, Connections.
- **Components/interactions:** original device thumbnails, name, concise capability line, drag/drop and click-to-place.
- **Responsive:** categories become compact filter tabs when dock is narrow.
- **Empty:** no matches suggests clearing search; empty category says no available devices.
- **Selected/error:** active tool/category highlighted; unavailable future device families are not displayed as working hardware.

## 5. Device Configuration Window

- **Layout/navigation:** consistent device title/header, device name/model/status, tabs and close control.
- **Components/interactions:** Physical, Config, Desktop, CLI tabs; device-appropriate content only.
- **Responsive:** minimum width/height; tab strip can scroll but labels remain accessible.
- **Empty:** tab with no applicable capability explains why, or is omitted.
- **Selected/error:** active tab underline; unsaved form state visible; field errors remain adjacent.

## 6. Physical Hardware View

- **Layout/navigation:** inside the shared device window shell with device identity/status and Physical / Config / Desktop (when applicable) / CLI navigation; chassis and port details occupy the content region.
- **Components/interactions:** port focus/selection, interface status, supported module slots if implemented.
- **Responsive:** stack chassis and details.
- **Empty:** if a model has no detailed front view, show an honest schematic instead of fictional hardware details.
- **Selected/error:** selected port highlights and identifies its interface/link; invalid action explains compatibility.

## 7. PC Desktop Interface

- **Layout/navigation:** inside the same PC device window/title/tab shell, with Desktop active and a restrained application launcher/list.
- **Components/interactions:** IP Configuration and Terminal in initial scenario; future utilities appear only when functional.
- **Responsive:** utility content fits within device window without nested horizontal overflow.
- **Empty:** unconfigured interface shows a clear configuration task.
- **Selected/error:** active utility and current interface are named; invalid address is inline.

## 8. Router and Switch Configuration

- **Layout/navigation:** device-specific Config tabs: Interfaces; for switch, Port Map and (when implemented) VLAN/MAC table; for router, Routing (features shown only once supported).
- **Components/interactions:** interface table with name/admin/link/address and direct selection to physical port.
- **Responsive:** table can scroll horizontally with sticky identity column.
- **Empty:** no interfaces indicates unsupported/malformed model.
- **Selected/error:** row highlight synchronizes to workspace; invalid configuration is explained. Planned controls are not active placeholders.

## 9. CLI Terminal

- **Layout/navigation:** inside the shared device window shell with the device identity, model, status, and CLI tab active; terminal receives the primary content area with a supporting command/reference pane only when space permits.
- **Components/interactions:** command input, history, output, error result; keyboard focus must be apparent.
- **Device variants:** PC and switch CLI tabs open terminals for that same selected device and show only its documented command subset; prompts, interface names, and sample values must not silently refer to another device.
- **Responsive:** terminal minimum usable height; panel can maximize.
- **Empty:** prompt and concise command help for supported subset.
- **Selected/error:** current device is explicit; parse/validation errors show expected syntax and preserve state.

## 10. Realtime Simulation

- **Layout/navigation:** toolbar mode switch with time, run/pause, speed; topology remains the main surface.
- **Components/interactions:** start, pause, resume, stop/reset as defined, realtime rate; packet movement is optional visual support.
- **Responsive:** controls group into a compact toolbar without obscuring canvas.
- **Empty:** no initialized network prompts for required devices/configuration.
- **Selected/error:** running/paused state is text-labelled; engine error stops/marks session and remains inspectable.

## 11. Simulation Event List

- **Layout/navigation:** bottom dock tab with chronological event table and filter controls.
- **Components/interactions:** select row, filter by device/type/outcome, jump to related packet/device.
- **Responsive:** columns prioritize time, event, device, outcome; details open in inspector.
- **Empty:** “No events yet” plus start/ping next action.
- **Selected/error:** selected event highlighted; failure rows carry text and icon; no-result filter offers clear filter.

## 12. Packet Inspector

- **Layout/navigation:** right/bottom inspector opened from event row or packet; path references related event and topology.
- **Components/interactions:** expandable Ethernet/ARP/IPv4/ICMP sections for supported trace data; copy field value.
- **Responsive:** sections become a vertical scroll layout.
- **Empty:** select a packet event to inspect.
- **Selected/error:** current trace ID and event are visible; unavailable fields are omitted or explicitly unavailable, never fabricated.

## 13. Rack Elevation

- **Layout/navigation:** signature Data Center view with site/room/rack selector, front/rear toggle, model-defined U elevation (42U in the initial visual concept), rack toolbar, equipment inspector, and a compact cabling/port panel.
- **Components/interactions:** U labels and occupied ranges, device-specific chassis artwork sized by RU, front/rear equipment, patch panels, PDUs, cable endpoints/labels, overlap validation, selection and navigation to Data Center Management, 3D, device configuration, and topology.
- **Responsive:** rack remains legible and retains U numbering; inventory/cabling details collapse to adjacent tabs before the rack itself is reduced.
- **Empty:** unplaced equipment list and Place action; empty rack labels all U positions.
- **Selected/error:** device selection syncs across views; overlap/out-of-range placement rejected with a clear message.

## 14. 3D Data Center Environment

- **Layout/navigation:** signature spatial view with a named site/room, row/rack hierarchy, clear aisle/room orientation, primary Three.js viewport, compact scene toolbar, and device/rack inspector.
- **Components/interactions:** orbit/pan/zoom/reset, selection of racks and individual equipment, rack doors/front/rear inspection where modeled, physical cable path emphasis, equipment status, and navigation to Data Center Management, rack elevation, device configuration, and logical topology.
- **Responsive:** hide/collapse side panel before shrinking scene; maintain camera controls.
- **Empty:** show a useful empty room/rack setup prompt.
- **Selected/error:** same project device highlighted; unplaced devices remain discoverable; rendering failure offers 2D fallback.

## 15. Data Center Management

- **Layout/navigation:** operational inventory view with site/room/rack hierarchy, equipment table, right-side details, and links to topology, rack elevation, and 3D.
- **Components/interactions:** search/filter, add/place existing device, rack capacity and U occupancy, server role/model/state, interface/port list, cable/patch-panel path list, and selected-object navigation.
- **Responsive:** hierarchy collapses to a selector; inventory takes priority; details open as a drawer without hiding key physical context.
- **Empty:** explain how to add a site/rack or place an existing device; no decorative sample equipment is presented as project state.
- **Selected/error:** selection is shared across all views; invalid U placement, port mapping, cable compatibility, or broken patch-panel continuity is explained and does not mutate the model.

## 16. Network Monitoring / NOC

- **Layout/navigation:** project-level Monitor tab, compact filters/time scope, device/link/event tables and charts only when data exists.
- **Components/interactions:** filter by device, time, event, and state; navigate to source object.
- **Responsive:** charts stack and tables retain essential fields.
- **Empty:** explain that monitoring requires a running simulation or recorded data.
- **Selected/error:** selected series/device is explicit; stale, unsupported, or unavailable data is labelled, never presented as live.

## 17. Settings

- **Layout/navigation:** category navigation for Appearance, Workspace, Simulation, Files, Accessibility, About.
- **Components/interactions:** theme/scale preferences only when supported; simulation display rate; file defaults.
- **Responsive:** category nav collapses to a list selector.
- **Empty:** optional values show documented defaults.
- **Selected/error:** current values are visible; invalid settings are not silently accepted; reset has confirmation where needed.
