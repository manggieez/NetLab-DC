# First Complete Networking Scenario

## Topology

```text
PC-A (eth0) ── Ethernet cable ── Switch (Gi0/1)
PC-B (eth0) ── Ethernet cable ── Switch (Gi0/2)
```

All connections terminate at exact physical-port IDs. The initial switch supports the basic behavior needed for this scenario; VLAN/trunk/STP and other advanced behavior are not implied.

## Configuration

- PC-A: `192.168.10.10/24`
- PC-B: `192.168.10.20/24`
- PC-A Ethernet0 MAC: `02:BF:0E:14:D9:4B`
- PC-B Ethernet0 MAC: `02:28:DC:79:E8:C8`
- Both interfaces administratively enabled.
- Both PC ARP caches and switch MAC table initially empty.
- Both physical connections present and operational.

The exact sample addresses are fixtures for the acceptance test, not baked-in application defaults.

## Required behavior

1. User creates both PCs and the switch, connects the exact ports, and configures the PCs in GUI.
2. Equivalent CLI configuration reads/writes the same canonical settings.
3. User starts a ping from PC-A to PC-B.
4. If needed, PC-A emits an ARP request in an Ethernet broadcast frame.
5. The switch learns the source MAC on its actual ingress interface (Gi0/1) and floods the unknown/broadcast frame only to eligible ports other than ingress.
6. PC-B receives the request and emits an ARP reply. The switch learns PC-B's source MAC on its actual ingress interface (Gi0/2).
7. PC-A receives the reply and records the neighbor mapping.
8. PC-A sends IPv4/ICMP echo request. The switch uses the learned destination MAC entry to forward the frame to PC-B's specific port.
9. PC-B emits an echo reply and the switch forwards it to PC-A.
10. The ping reports success only after the reply reaches PC-A.
11. Repeated ping behavior can use learned MAC/ARP state within the session. A fresh session starts from defined initial runtime state.

## Deterministic event contract

Events use exact port/device IDs from the project. At a high level, the first successful ping produces these ordered phases:

1. `simulation.ping-requested`
2. `arp.request` from PC-A
3. `link.frame-transmitted` by PC-A
4. `link.frame-received` at switch Gi0/1
5. `switch.mac-learned` for PC-A on Gi0/1
6. `switch.frame-flooded` toward Gi0/2
7. `link.frame-received` at PC-B
8. `arp.reply` from PC-B
9. `link.frame-transmitted` by PC-B
10. `link.frame-received` at switch Gi0/2
11. `switch.mac-learned` for PC-B on Gi0/2
12. `switch.frame-forwarded` toward Gi0/1
13. `link.frame-received` at PC-A
14. `icmp.echo-request` and its IPv4/Ethernet transmission
15. switch ingress receive and learned-unicast forwarding to PC-B
16. `icmp.echo-reply` and return forwarding to PC-A
17. ping completion success at PC-A

This sequence is a behavioral contract, not a claim that every implementation must split each physical action into a distinct event. Before coding, freeze exact event granularity in golden fixtures. Required causal facts are: ARP sender hardware fields use the originating interface's configured MAC; ARP precedes first ICMP delivery when caches are empty; both MACs are learned on the switch interfaces connected to their source PCs; first ARP flooding excludes ingress; ICMP unicast uses learned forwarding; reply arrives before success is reported. Same-timestamp events use deterministic sequence ordering.

## Mode behavior

- **Realtime:** advances simulated time continuously at a UI-selected display rate; protocol timing uses simulated ticks.
- **Step:** pauses at event boundaries and processes the next event or configured batch on request.
- **Pause/resume:** retains event queue and runtime state.
- Realtime and step execution from identical initial state and command sequence yield the same final state and ordered events.

## Acceptance criteria

- Connections are saved as port-to-port references and survive reopen.
- GUI and CLI IPv4 changes are equivalent and visible to both.
- Successful ping requires a real modeled echo-reply path.
- The first ping emits the ARP and ICMP phases above and learns both MACs on the correct ports.
- Ethernet source addresses, ARP sender/target hardware fields, and unicast destination addresses match the configured interface MAC identities; ARP broadcast uses the all-ones destination.
- The switch MAC table maps each learned source MAC to the switch's actual ingress interface ID.
- A disconnected cable, disabled interface, incompatible port, incorrect subnet, or absent endpoint produces an explicit, inspectable failure rather than success.
- Step mode can stop before/after ARP and ICMP events; realtime mode reaches the same result.
- Packet inspector presents relevant Ethernet, ARP, IPv4, and ICMP fields from typed trace data.
- Save/reopen preserves configuration and topology; a new session initializes runtime tables according to documented defaults.
- Fixed project, seed, and command sequence produce identical normalized trace and final-state fixtures across runs.

## Automated test set

- Domain validation for port ownership, compatibility, occupancy, and connection identity.
- MAC address validation and deterministic allocation tests in [`08-mac-address-contract.md`](08-mac-address-contract.md).
- GUI/CLI command equivalence for IPv4.
- Switch learning and unknown-unicast/broadcast forwarding behavior.
- ARP request/reply and neighbor resolution.
- IPv4/ICMP request and reply.
- Failure cases listed above.
- Deterministic golden event trace with causal assertions.
- Realtime-vs-step equivalence.
- Project save/open round trip followed by a successful ping.
