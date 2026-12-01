# Protocol and Feature Support Matrix

This matrix is a roadmap, not a statement that these features exist. A feature becomes supported only after its scope is documented, implemented, tested, and reflected in product UI/release notes.

| Feature | Planned behavior | Dependencies | Phase | Expected limitations | Required test scenarios |
|---|---|---|---|---|---|
| Ethernet | Frame construction, link delivery, basic switching | Domain model, engine | First scenario | No arbitrary frame capture or hardware timing | Connected delivery; down link; invalid endpoint |
| ARP | IPv4 neighbor request/reply and cache | Ethernet, IPv4 | First scenario | Defined subset; no proxy ARP initially | Empty-cache resolution; unanswered request |
| IPv4 | Addressing and same-subnet packet behavior | Ethernet, ARP | First scenario | No fragmentation/TTL edge cases unless scoped | Valid/invalid subnet and reachability |
| ICMP | Echo request/reply for ping | IPv4 | First scenario | Echo only initially | Success, timeout/drop, deterministic reply |
| VLAN | Access membership and later trunks | Ethernet/switch config | LAN protocols | Limited switching subset first | Same VLAN; isolated VLANs; invalid membership |
| STP | Loop prevention and selected state transitions | Switch links, VLAN scope | LAN protocols | Explicitly named subset/version; not vendor parity | Redundant loop; convergence and port state |
| LACP | Aggregated links and member state | Link model, switch config | LAN protocols | Negotiation subset, not exhaustive timer compatibility | Valid bundle; mismatched member/config |
| DHCP | Address lease allocation and client flow | UDP/IP, broadcast, service model | LAN services | Single-scope server behavior initially | Lease success; pool exhaustion; no server |
| DNS | Query/response for configured records | UDP/IP, service model | LAN services | Explicit record types/TTL subset | Known/unknown name; unreachable server |
| Static routing | Configured route lookup and forwarding | IPv4, router interfaces | Routing | Defined route types and tie-break rules | Reachable route; no route; competing prefix |
| OSPF | Neighbor/route learning in a documented subset | Routing, IP control plane | Routing | Specify areas, timers, auth and LSA limits before claiming support | Adjacency, route install, link failure |
| BGP | Underlay route exchange in a documented subset | Routing, TCP-like session model or explicit abstraction | Data-center underlay | Start with defined eBGP subset; not complete RFC/vendor behavior | Peer establishment, route policy subset, withdrawal |
| ECMP | Multiple equal-cost next hops and deterministic selection | Routing, topology | Data-center underlay | Explicit flow-hash model and failure behavior | Equal-cost paths; member failure; stable selection |
| VXLAN | Encapsulation/decapsulation between VTEPs | IPv4 underlay, VTEP model | Overlay | Explicit VNI/encapsulation subset | Same-overlay reachability; unknown destination |
| EVPN | Control-plane distribution of overlay endpoint state | BGP subset, VXLAN/VTEP | Overlay | Document supported route types and learning behavior | Endpoint advertisement/withdrawal and reachability |
| VTEP | Tunnel endpoint identity and forwarding | VXLAN, underlay | Overlay | No unsupported tunnel options implied | Correct encapsulation/decapsulation; underlay failure |
| MLAG concepts | Paired switching and multi-chassis behavior model | L2/L3 state, explicit peer-link model | Overlay/data-center | Educational abstraction; do not claim vendor interoperability | Peer-link/member failure and consistency checks |
| Storage networking | Selected storage paths/protocol concepts | VLAN/routing and server model | Data-center | Scope must identify modeled semantics; no real storage stack | Reachability, path choice, link failure |

## Support policy

Each supported entry must have a versioned behavior note, configuration path, visible state, event representation, positive tests, negative/failure tests, and documented exclusions. A UI panel, command keyword, topology icon, or protocol label alone does not count as implementation.
