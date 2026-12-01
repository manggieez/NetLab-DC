# Navigation and User Flows

## Application navigation

The main menu opens or creates a project. Project Management owns recent/open/create/rename/migrate/backup workflows. Inside a project, the top-level workspace switcher provides **Topology**, **Data Center Management**, **Rack Elevation**, **3D Data Center**, and **Monitor/NOC** views; project-wide menu items remain available. Device windows and event/packet inspectors are contextual surfaces, not unrelated pages.

Top menu: File, Edit, View, Tools, Simulation, Help. The toolbar exposes Save, Undo, Redo, current mode, and mode-specific controls. Project name and dirty state remain visible.

## Main flows

### New project to first ping

1. Main Menu -> New Project -> name and location.
2. Workspace -> place PC-A, SW-1, PC-B from categorized palette.
3. Choose cable tool; select PC-A Ethernet0 then switch Gi0/1; repeat for Gi0/2 to PC-B Ethernet0.
4. Open PC-A/PC-B Config -> set interface IPv4.
5. Optionally enter equivalent CLI commands and confirm the same values.
6. Save; enter Simulation mode; send ping.
7. Inspect ARP/MAC-learning/ICMP events; step through or run realtime.
8. Save, close, reopen, rerun.

At every stage the workspace shows actionable validation and does not imply a feature is supported unless it is implemented.

### Diagnose a selected packet

Select an event -> event row highlights related device/link -> Packet Inspector opens with typed layer fields and forwarding explanation -> selecting a referenced interface highlights its port and topology connection.

### Logical device to physical rack

Select device in Topology -> switch to Data Center Management -> same device is selected in rack elevation/3D if it has placement; otherwise show a clear unplaced state and a placement action.

### Data-center inventory and cabling

Data Center Management -> select site/room/rack -> inspect equipment and U occupancy -> place or move an existing canonical device -> choose device ports and patch-panel ports to define physical cable segments -> inspect the complete physical path -> open the same device in topology/configuration. A physical cable segment does not become an active network link unless its modeled endpoint/continuity rules establish that path.

### Signature-view navigation

Rack Elevation and 3D Data Center provide reciprocal navigation: selected rack/device/cable IDs stay selected when switching views. Device inspection opens the canonical device window; "Locate in topology" returns to the same device and its logical links. 3D is a spatial projection, not a separate topology editor.

## Keyboard and focus

All toolbar actions, palette search, device selection, panel tabs, CLI, event rows, and dialogs are keyboard reachable. Escape closes the topmost transient surface or cancels an active connection operation. Focus must return to the invoking control after a dialog/window closes.

Shortcuts are documented in the Edit menu and never override common OS text-editing commands unexpectedly. In particular, CLI focus preserves normal text editing.

## Unsaved and error states

Project dirty state is shown in title/chrome and confirmed before destructive close. Save failures keep the project open and dirty. Invalid cable/configuration attempts explain the relevant port or field and leave the prior model unchanged. Simulation errors are visible in event/notification context and never masked as a successful run.
