# MAC Address Assignment and Validation Contract

## MAC generator version 1 policy

- Every network interface has a required, persisted `macAddress`.
- The initial generator policy creates MAC addresses automatically; manual overrides are deferred. Generator versioning is independent of the `.netlab` schema version.
- Canonical serialization is uppercase, six-octet colon-separated hexadecimal, e.g. `02:BF:0E:14:D9:4B`.
- Generated addresses are locally administered unicast: first-octet I/G bit is 0 and U/L bit is 1. Both supported project schemas enforce this first-octet constraint as part of the MAC pattern.
- MAC addresses are unique across all interfaces in a project, regardless of device type.
- The address is configuration identity attached to an interface. Device renames, canvas movement, and project reload do not regenerate it.

## Deterministic generator

For attempt `n = 0, 1, 2, ...`, compute:

1. UTF-8 bytes of `NETLAB-DC-MAC-V1|<projectId>|<interfaceId>|<n>`. IDs may contain only the schema's permitted characters, which exclude `|`.
2. 64-bit FNV-1a, with offset basis `0xCBF29CE484222325`, prime `0x100000001B3`, and unsigned 64-bit wraparound after each multiplication.
3. Keep the low 40 bits as five big-endian bytes and prepend `0x02`.
4. Compare the candidate against every assigned interface MAC in the project. If already used, increment `n`; otherwise assign and persist it.

Generation is serialized against the current project state. The `projectId` and immutable `interfaceId` are inputs; device display name is not. Project-wide uniqueness validation rejects a duplicate in saved/imported data rather than silently changing the value on load. The FNV hash is a deterministic allocator only, not a cryptographic primitive.

## Schema and domain validation

JSON Schema v1 and v2 require `macAddress` and constrain its canonical uppercase format and locally administered unicast first-octet bits. Domain validation additionally checks uniqueness across interfaces and verifies all references. Imported values that do not meet the generated-address range are invalid. If manual global-unicast overrides are introduced later, they require a documented origin/policy and schema-version decision.

Validation errors should identify the exact interface path and conflicting interface ID, e.g. `devices[2].interfaces[0].macAddress duplicates devices[0].interfaces[0].macAddress`.

## Required tests

The allocator, persistence, uniqueness, collision, rename, and reopen invariants below have executable Milestone 3 coverage. Frame and ARP behavior remains a future simulation milestone:

| Test | Setup | Expected result |
|---|---|---|
| Required interface MAC | Remove `macAddress` from any interface | JSON Schema validation rejects the project at that interface path. |
| Invalid syntax | Use `02-BF-0E-14-D9-4B` or `02:BF:0E:14:D9:4Z` | JSON Schema rejects noncanonical separators/non-hex digits. |
| Invalid address class | Use `01:BF:0E:14:D9:4B` (multicast) or `00:BF:0E:14:D9:4B` (globally administered) | JSON Schema rejects an address outside the generated locally administered unicast range. |
| Duplicate MAC | Assign PC-B the exact canonical MAC already assigned to PC-A, while keeping interface IDs different | Domain project validation rejects the duplicate and reports both interface paths; it does not silently rewrite either MAC. |
| Deterministic generation | Generate for project `project-first-ping`, interface `if-pc-a-eth0`, with no collision | Exact result is `02:BF:0E:14:D9:4B`. |
| Stable under rename/reopen | Generate that address, rename its device, serialize/reopen, then inspect the interface | MAC remains `02:BF:0E:14:D9:4B`; it is loaded from canonical configuration, not recalculated from the name. |
| Distinct generated interfaces | Generate for `if-pc-a-eth0` and `if-pc-b-eth0` in the same project | Results are respectively `02:BF:0E:14:D9:4B` and `02:28:DC:79:E8:C8`; they are distinct and local unicast. |
| Collision retry | For test interface `collision-test-if`, reserve its attempt-0 candidate `02:8C:B5:2B:A0:FB` on another interface | Allocator retries deterministically and selects attempt 1, `02:8C:B5:2B:9F:48`, without duplicate assignment. |
| Frame source identity | Transmit from PC-A Ethernet0 | Frame source MAC equals that interface's configured MAC and trace names its `sourceInterfaceId`. |
| ARP fields | Resolve PC-B from PC-A with empty caches | ARP sender hardware address equals PC-A MAC; ARP reply sender hardware equals PC-B MAC and target hardware equals PC-A MAC; request Ethernet destination is broadcast. |
| Switch learning ingress | Deliver PC-A's frame to SW-1 Gi0/1 | MAC table/event associates PC-A MAC with the switch's Gi0/1 `InterfaceId`, not merely the switch `DeviceId`. |

The generator vectors should be tested in TypeScript. If the engine or generator is ever ported to Rust, the same vectors must pass unchanged.
