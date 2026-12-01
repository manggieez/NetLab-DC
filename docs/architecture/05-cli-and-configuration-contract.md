# Configuration and CLI Contract

## Single source of truth

GUI forms, CLI commands, project persistence, and simulation configuration all operate on one canonical domain configuration. They do not maintain independent UI and CLI copies.

The flow is:

```text
GUI intent ─┐
            ├─> typed ConfigurationCommand
CLI text ───┘        -> parse -> same validation/application service
                    -> updated canonical config + result/events
                    -> project dirty state and simulation update policy
```

## Typed command contract

Initial operations should include:

- `SetInterfaceAdminState(deviceId, interfaceId, enabled)`
- `SetInterfaceIPv4(deviceId, interfaceId, address, prefixLength)`
- `ClearInterfaceIPv4(deviceId, interfaceId)`
- `SetDeviceDisplayName(deviceId, name)`
- `ShowInterface(deviceId, interfaceId)`
- `ShowMacAddressTable(deviceId)` (available only once relevant switch behavior exists)

Commands carry IDs, not user-visible names alone. The result is a discriminated success/error value with normalized updated state, validation messages, and an optional durable configuration event. A failed operation leaves state unchanged.

## CLI parsing

CLI is a device-specific command interface with an explicit initial supported grammar. Example:

```text
NETLAB-PC> ip address 192.168.10.10 255.255.255.0
```

The parser returns a typed command or a structured parse error (token/range, expected syntax, supported command). It does not update project JSON directly. The first PC CLI may expose only commands relevant to the initial scenario; router/switch commands should be introduced with their supported behavior rather than presented as functional in advance.

The exact prompt and mode grammar remain a product decision; avoid claiming IOS-compatible parsing. CLI output is generated from canonical state and command results.

## Validation

- Parse syntax and validate semantics separately.
- Validate IPv4 octets and prefix/mask equivalence; reject network/broadcast semantics only where the device/interface context requires it.
- Ensure device and interface IDs exist and belong together.
- Return stable error codes plus localized presentation text.
- Preserve previous valid state on rejection.
- Surface unsupported protocol or device commands explicitly.

## Persistence and simulation

Successful durable configuration edits mark the project dirty and serialize through the versioned project model. Runtime learned state is not written into the configuration document.

For initial scenario safety, configuration changes should apply while paused and create a recorded `configuration.applied` event when a simulation session is active. If the engine cannot safely apply an operation, require reinitialization with the updated project and explain the choice. Never let GUI and CLI display divergent values.

## Synchronization acceptance contract

Given a project, applying a valid interface IPv4 command via GUI or CLI must produce equivalent canonical configuration, validation outcome, persistence, and simulator input. Tests compare normalized domain state, not UI strings.
