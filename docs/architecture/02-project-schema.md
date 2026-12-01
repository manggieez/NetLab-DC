# Project Format and JSON Schema

## Format contract

The portable project format is UTF-8 JSON with media type `application/vnd.netlab-dc.project+json`. The initial extension may be `.netlab`; it is still plain JSON. Native Rust file operations are responsible for user-facing dialogs and safe file writes, while schema validation and migration behavior are covered by cross-language test fixtures.

The schema is versioned independently from the application version. `schemaVersion` is required. Schema v5 is current; schema v1 through v4 remain supported through explicit sequential migrations. Unknown versions fail clearly. Migration creates a new in-memory document and preserves the original file until the migrated project is saved successfully.

## Version 1 shape

- `format`: fixed format identifier.
- `schemaVersion`: integer `1`.
- `metadata`: project ID, name, creation/update timestamps.
- `devices`: original PCs and Ethernet switches; device IDs, names, model IDs, interfaces, ports, and configuration. Every interface requires a canonical MAC address.
- `connections`: cable ID, exact endpoint device/port IDs, and media type.
- `presentation.devicePositions`: canvas position keyed by device ID; optional viewport.
- `physical`: optional rack list and device placements.
- `simulation`: deterministic seed and display speed preference; not live session state.

The v1 schema is retained at [`../../project.schema.v1.json`](../../project.schema.v1.json). The original first-network example is also a v1 migration fixture: [`../../examples/first-network-scenario.json`](../../examples/first-network-scenario.json).

## Version 2 shape

- `schemaVersion`: integer `2`.
- `devices`: v1 device data plus persisted chassis model, hardware slots, installed modules, and explicit connector/medium attributes on physical ports. Interface IDs and MAC addresses remain canonical, durable identities.
- `connections`: each endpoint identifies `{ deviceId, interfaceId }`; each cable records both media and physical medium.
- `presentation`: device positions and viewport are persisted project data.
- Other project metadata, physical data, and simulation preferences are retained.

Schema file: [`../../project.schema.v2.json`](../../project.schema.v2.json).

## Version 3 shape

- `schemaVersion`: integer `3`.
- `devices[].hardware.poweredOn`: persisted power state. Devices migrated from v1 or v2 default to powered on.
- All v2 hardware, interface, connection, presentation, and identity data is retained.

Schema file: [`../../project.schema.v3.json`](../../project.schema.v3.json).

## Version 4 shape

Schema file: [`../../project.schema.v4.json`](../../project.schema.v4.json).

## Version 5 shape

- `schemaVersion`: integer `5`.
- Routers have two initially empty SFP network positions and four SFP+ expansion slots. Layer 2 and Layer 3 switches have twelve initially empty SFP network positions and four SFP+ expansion slots. Console ports remain dedicated chassis hardware and are not network transceiver slots.
- PCs and servers keep NIC/PCIe expansion slots and their default installed NICs. They do not gain SFP switch-style slots.
- Hardware slots distinguish SFP, SFP+, SFP28, QSFP, and NIC form factors. Slot compatibility is catalog-driven; SFP modules may be used in supported SFP+ slots, while faster modules require their matching slot profile.
- Installed transceivers/NICs, generated physical ports, and network interfaces are persisted together. Empty network positions do not create interfaces until a compatible transceiver is installed.
- Port connectors use `rj45` for copper and `lc` for fiber; fiber ports explicitly record multimode or single-mode capability. Physical compatibility also includes Ethernet media and line rate.
- Power state, cable endpoint references, device positions, viewport, interface IDs, MAC addresses, and other project data remain durable.

Current schema: [`../../project.schema.json`](../../project.schema.json).

## Validation and write rules

1. Validate JSON syntax, schema version, JSON Schema shape, and cross-reference invariants, including project-wide uniqueness of interface MAC addresses.
2. Report path-specific errors, such as `connections[0].endpointA.interfaceId`. Cable validation checks exact interface references, connector, media, speed, fiber mode, occupancy, and administrative state.
3. Write to a temporary sibling file, flush/close, then replace the target using an atomic replace where Windows permits it.
4. Preserve the previous file if validation or writing fails.
5. Do not silently drop unknown user data. Version 1 is strict; migrations must explicitly preserve or transform fields.
6. Require uppercase colon-separated MAC format in version 1 and validate the locally administered unicast bits for generated addresses. Reject duplicate MAC addresses across interfaces; do not silently repair a saved project.
7. Normalize IPv4 addresses and ensure uniqueness rules are applied by the domain validation layer.

## Migration strategy

- Migrations are explicit, sequential functions: `v1 -> v2`, `v2 -> v3`, `v3 -> v4`, and `v4 -> v5`.
- The implemented `v1 -> v2` conversion preserves project/device/port/interface/connection IDs, MAC addresses, names, configuration, device positions, viewport, and physical/simulation data. It adds hardware defaults and connector/medium data using the catalog's documented v1 device models, then converts connection port references to their associated interface references.
- The implemented `v2 -> v3` conversion preserves all v2 data and initializes device power state to on.
- The implemented `v3 -> v4` conversion preserves existing device, slot, module, port, interface, connection, MAC, power, position, and viewport identities/data. Existing SFP connector values migrate to LC; fiber modes are filled from their known catalog profile. Legacy PC/server built-in ports are represented by default installed NICs without changing existing port/interface IDs or MAC addresses. New NIC slots and additional SFP slots receive stable IDs.
- The implemented `v4 -> v5` conversion turns each built-in router/switch Ethernet position into an installed compatible transceiver, preserving its port ID, interface ID, MAC, and connection references. Existing expansion modules and NIC interfaces are retained; legacy dual-port SFP modules are represented as separate single-port transceivers. Original expansion slot IDs are retained where compatible target slots exist. New catalog slot positions receive stable IDs.
- Opening a v1, v2, v3, or v4 file validates and migrates it in memory. It is not written during open; the user must save to persist v5. A failed parse, validation, migration, or save leaves the source file untouched.
- Each migration has fixture-based tests for successful conversion and invalid input.
- Migrations are idempotence-tested only where the operation is designed to be repeatable; the normal pipeline applies each step once.
- Keep original files unchanged until a user saves the migrated project.
- Never infer protocol behavior or configuration during migration without a documented rule.

## Initial JSON Schema notes

The accompanying draft 2020-12 schemas constrain structure and basic values, including required MAC addresses in canonical uppercase colon-separated locally administered unicast form. Cross-entity rules (interface references, hardware compatibility, rack overlap, duplicate IDs, project-wide MAC uniqueness, IPv4 semantic checks) require domain validation in addition to JSON Schema. Transceivers and NICs are limited to explicit catalog profiles and compatible slots; future hardware or protocol data requires a schema-versioned extension rather than unvalidated arbitrary objects.

MAC generation is specified in [`01-domain-model.md`](01-domain-model.md) and tested by the vectors and validation cases in [`08-mac-address-contract.md`](08-mac-address-contract.md). JSON Schema checks address format/flags on each interface; it cannot express uniqueness across the nested interface arrays, so the project validator must enforce that invariant.
