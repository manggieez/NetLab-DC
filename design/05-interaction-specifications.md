# Interaction Specifications

## Topology editing

- Palette drag/drop previews a device before commit; click-to-place supports users who cannot drag.
- Cable tool requires two valid physical-port selections. First selected endpoint remains visible while awaiting the second. Escape cancels. Selecting the same port twice or an incompatible/occupied port reports a reason and creates no connection.
- Device movement changes presentation position only. Moving a node cannot change connectivity or network behavior.
- Delete actions identify affected links and placements before cascading removal.
- Undo/redo must operate on domain commands and preserve stable IDs where an operation is reversed.

## Device/configuration

- Device windows always identify the selected device and model.
- GUI changes validate on apply/commit and update canonical state; if fields are edited before apply, show dirty state.
- CLI parsing and GUI forms dispatch equivalent typed configuration commands.
- A rejected command leaves the prior state unchanged and gives syntax or semantic guidance.
- Device capability tabs are device-specific. A tab is not shown as functional solely because another device type has it.

## Simulation

- Realtime controls advance the engine's simulated clock at a display rate.
- Step controls process a documented event boundary and show the next event; the user can inspect before continuing.
- Pause freezes processing but retains the queue and runtime state. Stop/reset semantics must be visibly distinct.
- Packet animation is optional and derives from actual events.
- Changing configuration during simulation follows the engine contract (paused command or restart); no silent divergence is allowed.

## Inspection and cross-view links

- Selecting an event selects/highlights its device/interface/connection where present.
- Selecting an interface in a device window highlights the same port in Physical view and topology.
- Selecting a device in topology selects that device in rack/3D if placed.
- Event/packet inspectors show only fields available from the typed trace.

## Accessibility and feedback

- Every interactive icon has an accessible name; keyboard focus is visible.
- Tooltips do not contain the only explanation of a critical function.
- Drag operations have click/keyboard alternatives where applicable.
- Errors identify the cause and recovery action. Do not report a configuration or ping as successful until the underlying operation succeeds.
- Honor reduced motion and provide a non-animated way to follow packet events.
