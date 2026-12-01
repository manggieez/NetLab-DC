const FNV_OFFSET_BASIS = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const UINT64_MASK = 0xffffffffffffffffn;

export function generateMacAddress(
  projectId: string,
  interfaceId: string,
  usedAddresses: ReadonlySet<string> = new Set(),
): string {
  for (let attempt = 0; ; attempt += 1) {
    const input = new TextEncoder().encode(`NETLAB-DC-MAC-V1|${projectId}|${interfaceId}|${attempt}`);
    let hash = FNV_OFFSET_BASIS;
    for (const byte of input) {
      hash ^= BigInt(byte);
      hash = (hash * FNV_PRIME) & UINT64_MASK;
    }

    const suffix = hash & 0xffffffffffn;
    const octets = [0x02];
    for (let index = 0; index < 5; index += 1) {
      octets.push(Number((suffix >> BigInt((4 - index) * 8)) & 0xffn));
    }
    const address = octets.map((octet) => octet.toString(16).padStart(2, "0").toUpperCase()).join(":");
    if (!usedAddresses.has(address)) {
      return address;
    }
  }
}
