import type {
  FiberStandard,
  LinkMedium,
  LinkProtocol,
  NetworkPort,
  PortConnector,
} from "../project/types";

export type CableCategory =
  | "ethernet-copper"
  | "fiber-optic"
  | "telephone"
  | "console"
  | "serial"
  | "coaxial"
  | "usb"
  | "other";

export interface CableEndDefinition {
  protocols: readonly LinkProtocol[];
  connectors: readonly PortConnector[];
  role?: "console" | "dce" | "dte" | "host" | "phone" | "socket";
}

export interface CableDefinition {
  id: string;
  name: string;
  category: CableCategory;
  medium: LinkMedium;
  endA: CableEndDefinition;
  endB: CableEndDefinition;
  maxSpeedMbps?: number;
  bandwidthMHz?: number;
  maxLengthMeters?: number;
  fiberStandards?: readonly FiberStandard[];
  wavelengthsNm?: readonly number[];
  supportedEthernetSpeeds?: readonly number[];
  wiringType?: "straight-through";
  legacyOnly?: boolean;
  description: string;
  color: string;
}

const ethernetEnd = (connector: PortConnector = "rj45"): CableEndDefinition => ({
  protocols: ["ethernet"],
  connectors: [connector],
});

const telephoneEnd = (connector: "rj11" | "rj12" = "rj11"): CableEndDefinition => ({
  protocols: ["telephone"],
  connectors: [connector],
});

function copperCable(
  id: string,
  name: string,
  bandwidthMHz: number,
  maxSpeedMbps: number | undefined,
  maxLengthMeters: number | undefined,
  supportedEthernetSpeeds: readonly number[],
  description: string,
  color = "#c98f5a",
): CableDefinition {
  return {
    id,
    name,
    category: "ethernet-copper",
    medium: "copper",
    endA: ethernetEnd(),
    endB: ethernetEnd(),
    bandwidthMHz,
    ...(maxSpeedMbps !== undefined ? { maxSpeedMbps } : {}),
    ...(maxLengthMeters !== undefined ? { maxLengthMeters } : {}),
    supportedEthernetSpeeds,
    wiringType: "straight-through",
    description,
    color,
  };
}

function fiberCable(
  standard: FiberStandard,
  fiberMode: "singlemode" | "multimode",
  connector: PortConnector,
  maxSpeedMbps: number,
  maxLengthMeters: number,
): CableDefinition {
  const fiberStandards = [standard];
  return {
    id: `${standard.toLowerCase()}-${connector}`,
    name: `${standard} ${connector.toUpperCase()} Duplex`,
    category: "fiber-optic",
    medium: "fiber",
    endA: { protocols: ["ethernet"], connectors: [connector] },
    endB: { protocols: ["ethernet"], connectors: [connector] },
    maxSpeedMbps,
    maxLengthMeters,
    fiberStandards,
    description: `${standard} ${fiberMode} fiber with duplex ${connector.toUpperCase()} connectors.`,
    color: "#65a9d8",
  };
}

const fiberStandards: Array<{
  standard: FiberStandard;
  mode: "singlemode" | "multimode";
  speed: number;
  length: number;
}> = [
  { standard: "OS1", mode: "singlemode", speed: 100000, length: 10000 },
  { standard: "OS2", mode: "singlemode", speed: 100000, length: 40000 },
  { standard: "OM1", mode: "multimode", speed: 1000, length: 275 },
  { standard: "OM2", mode: "multimode", speed: 10000, length: 82 },
  { standard: "OM3", mode: "multimode", speed: 100000, length: 300 },
  { standard: "OM4", mode: "multimode", speed: 100000, length: 400 },
  { standard: "OM5", mode: "multimode", speed: 100000, length: 400 },
];

export const cableCategories: readonly { id: CableCategory; label: string }[] = [
  { id: "ethernet-copper", label: "Ethernet Copper" },
  { id: "fiber-optic", label: "Fiber Optic" },
  { id: "telephone", label: "Telephone" },
  { id: "console", label: "Console" },
  { id: "serial", label: "Serial" },
  { id: "coaxial", label: "Coaxial" },
  { id: "usb", label: "USB" },
  { id: "other", label: "Other" },
];

export const cableCatalog: readonly CableDefinition[] = [
  {
    id: "cat1-telephone",
    name: "Category 1 (legacy telephone)",
    category: "telephone",
    medium: "telephone-wire",
    endA: telephoneEnd(),
    endB: telephoneEnd(),
    bandwidthMHz: 1,
    legacyOnly: true,
    description: "Voice-grade legacy wiring; not an Ethernet category.",
    color: "#8c7863",
  },
  {
    id: "cat2-telephone",
    name: "Category 2 (legacy telephone)",
    category: "telephone",
    medium: "telephone-wire",
    endA: telephoneEnd(),
    endB: telephoneEnd(),
    bandwidthMHz: 4,
    legacyOnly: true,
    description: "Legacy voice/data wiring; not a modern Ethernet cable standard.",
    color: "#8c7863",
  },
  {
    id: "cat3-10base-t",
    name: "Category 3 · 10BASE-T",
    category: "ethernet-copper",
    medium: "copper",
    endA: ethernetEnd(),
    endB: ethernetEnd(),
    maxSpeedMbps: 10,
    bandwidthMHz: 16,
    maxLengthMeters: 100,
    supportedEthernetSpeeds: [10],
    legacyOnly: true,
    description: "Legacy 10BASE-T only; not suitable for gigabit interfaces.",
    color: "#8c7863",
  },
  {
    id: "cat4-legacy",
    name: "Category 4 (legacy data)",
    category: "ethernet-copper",
    medium: "copper",
    endA: { protocols: [], connectors: ["rj45"] },
    endB: { protocols: [], connectors: ["rj45"] },
    maxSpeedMbps: 16,
    bandwidthMHz: 20,
    maxLengthMeters: 100,
    legacyOnly: true,
    description: "Legacy 16 Mbps token-ring cabling; not an Ethernet standard.",
    color: "#8c7863",
  },
  copperCable(
    "copper-straight-through",
    "Copper Straight-Through",
    100,
    1000,
    100,
    [10, 100, 1000],
    "Standard straight-through copper Ethernet cable for compatible Auto-MDI/MDI-X interfaces up to 1 Gbps.",
  ),
  copperCable("cat5-ethernet", "Category 5", 100, 1000, 100, [1000], "Legacy structured cabling; supports 1000BASE-T when the installed channel meets specification."),
  copperCable("cat5e-ethernet", "Category 5e", 100, 2500, 100, [1000], "Enhanced Cat 5 cabling for gigabit Ethernet and qualifying multi-gigabit channels."),
  copperCable("cat6-ethernet", "Category 6", 250, 10000, 55, [1000, 10000], "Supports 10GBASE-T on channels up to 55 m, subject to installation conditions."),
  copperCable("cat6a-ethernet", "Category 6A", 500, 10000, 100, [1000, 10000], "Supports 10GBASE-T up to 100 m."),
  {
    ...copperCable("cat7-tera", "Category 7 · TERA", 600, 10000, 100, [1000, 10000], "Shielded Cat 7 channel using TERA connectors."),
    endA: ethernetEnd("tera"),
    endB: ethernetEnd("tera"),
  },
  {
    ...copperCable("cat7-gg45", "Category 7 · GG45", 600, 10000, 100, [1000, 10000], "Shielded Cat 7 channel using GG45 connectors."),
    endA: ethernetEnd("gg45"),
    endB: ethernetEnd("gg45"),
  },
  {
    ...copperCable("cat7-rj45-fallback", "Category 7 · RJ45 terminated", 500, 10000, 100, [1000, 10000], "RJ45 termination is limited to the applicable Cat 6A channel performance; it is not a TERA/GG45 Cat 7 interface."),
    name: "Category 7 · RJ45 fallback",
  },
  {
    ...copperCable("cat7a-tera", "Category 7A · TERA", 1000, 10000, 100, [1000, 10000], "Shielded Cat 7A channel using TERA connectors."),
    endA: ethernetEnd("tera"),
    endB: ethernetEnd("tera"),
  },
  {
    ...copperCable("cat7a-gg45", "Category 7A · GG45", 1000, 10000, 100, [1000, 10000], "Shielded Cat 7A channel using GG45 connectors."),
    endA: ethernetEnd("gg45"),
    endB: ethernetEnd("gg45"),
  },
  {
    ...copperCable("cat7a-rj45-fallback", "Category 7A · RJ45 fallback", 500, 10000, 100, [1000, 10000], "RJ45 termination is limited to the applicable Cat 6A channel performance; it is not a TERA/GG45 Cat 7A interface."),
    name: "Category 7A · RJ45 fallback",
  },
  copperCable("cat8-ethernet", "Category 8", 2000, 40000, 30, [1000, 10000], "Short-reach shielded cabling for 25/40GBASE-T up to 30 m; current device ports are limited to 10 Gbps.", "#d98760"),
  ...fiberStandards.flatMap((fiber) =>
    (["lc", "sc", "st", "mpo"] as const).map((connector) =>
      fiberCable(fiber.standard, fiber.mode, connector, fiber.speed, fiber.length),
    ),
  ),
  {
    id: "telephone-rj11",
    name: "RJ11 Telephone Line",
    category: "telephone",
    medium: "telephone-wire",
    endA: telephoneEnd("rj11"),
    endB: telephoneEnd("rj11"),
    maxLengthMeters: 100,
    description: "Two-conductor analog telephone line cable with RJ11 plugs.",
    color: "#b69b63",
  },
  {
    id: "telephone-rj12",
    name: "RJ12 Telephone Line",
    category: "telephone",
    medium: "telephone-wire",
    endA: telephoneEnd("rj12"),
    endB: telephoneEnd("rj12"),
    maxLengthMeters: 100,
    description: "Six-position RJ12 telephone cable for compatible equipment.",
    color: "#b69b63",
  },
  {
    id: "telephone-line-traditional",
    name: "Traditional Telephone Line",
    category: "telephone",
    medium: "telephone-wire",
    endA: telephoneEnd(),
    endB: telephoneEnd(),
    maxLengthMeters: 100,
    description: "Traditional analog phone-line cable with RJ11-compatible ends.",
    color: "#b69b63",
  },
  {
    id: "console-rj45-db9-rollover",
    name: "RJ45-to-Serial Rollover Console",
    category: "console",
    medium: "serial-copper",
    endA: { protocols: ["console"], connectors: ["rj45", "db9"], role: "console" },
    endB: { protocols: ["serial"], connectors: ["db9"], role: "dte" },
    maxLengthMeters: 10,
    description: "Rollover console cable between an RJ45 console port and a DB9 DTE terminal.",
    color: "#d26a69",
  },
  {
    id: "console-usb-rj45",
    name: "USB-to-RJ45 Console Cable",
    category: "console",
    medium: "usb-copper",
    endA: { protocols: ["usb"], connectors: ["usb-a"], role: "host" },
    endB: { protocols: ["console"], connectors: ["rj45"], role: "console" },
    maxLengthMeters: 5,
    description: "Active USB-A to RJ45 console cable with an integrated serial adapter.",
    color: "#d26a69",
  },
  {
    id: "console-usb-db9",
    name: "USB-to-Serial Console Adapter",
    category: "console",
    medium: "usb-copper",
    endA: { protocols: ["usb"], connectors: ["usb-a"], role: "host" },
    endB: { protocols: ["console"], connectors: ["db9"], role: "console" },
    maxLengthMeters: 5,
    description: "USB-A host to DB9 console adapter cable.",
    color: "#d26a69",
  },
  {
    id: "console-usb-c",
    name: "USB Console Cable",
    category: "console",
    medium: "usb-copper",
    endA: { protocols: ["usb"], connectors: ["usb-a"], role: "host" },
    endB: { protocols: ["console"], connectors: ["usb-c"], role: "console" },
    maxLengthMeters: 5,
    description: "Direct USB-A to USB-C console cable.",
    color: "#d26a69",
  },
  {
    id: "serial-dce-dte",
    name: "Serial DCE/DTE Cable",
    category: "serial",
    medium: "serial-copper",
    endA: { protocols: ["serial"], connectors: ["db9"], role: "dce" },
    endB: { protocols: ["serial"], connectors: ["db9"], role: "dte" },
    maxLengthMeters: 15,
    description: "Point-to-point serial link requiring one DCE and one DTE interface.",
    color: "#a984c7",
  },
  {
    id: "coax-rg6-f-type",
    name: "RG-6 Coaxial Cable",
    category: "coaxial",
    medium: "coaxial",
    endA: { protocols: ["coaxial"], connectors: ["f-type"] },
    endB: { protocols: ["coaxial"], connectors: ["f-type"] },
    maxLengthMeters: 100,
    description: "F-type RG-6 coaxial drop between a wall outlet and cable modem.",
    color: "#c5a15e",
  },
  {
    id: "usb-a-usb-c",
    name: "USB-A to USB-C Cable",
    category: "usb",
    medium: "usb-copper",
    endA: { protocols: ["usb"], connectors: ["usb-a"], role: "host" },
    endB: { protocols: ["usb", "console"], connectors: ["usb-c"], role: "console" },
    maxLengthMeters: 5,
    description: "USB host cable for compatible USB peripherals and device console ports.",
    color: "#6ca9a2",
  },
  {
    id: "sfp-plus-dac",
    name: "SFP+ Direct Attach Copper (DAC)",
    category: "other",
    medium: "twinax",
    endA: ethernetEnd("sfp-plus"),
    endB: ethernetEnd("sfp-plus"),
    maxSpeedMbps: 10000,
    maxLengthMeters: 7,
    supportedEthernetSpeeds: [10000],
    description: "Passive twinax direct-attach cable between compatible 10G SFP+ DAC modules.",
    color: "#b9a36b",
  },
  {
    id: "sfp-plus-aoc",
    name: "SFP+ Active Optical Cable (AOC)",
    category: "other",
    medium: "fiber",
    endA: ethernetEnd("sfp-plus"),
    endB: ethernetEnd("sfp-plus"),
    maxSpeedMbps: 10000,
    maxLengthMeters: 100,
    fiberStandards: ["OM3", "OM4", "OM5"],
    supportedEthernetSpeeds: [10000],
    description: "Active optical SFP+ cable with integrated transceivers at both ends.",
    color: "#65a9d8",
  },
];

const legacyCableAliases: Readonly<Record<string, string>> = {
  "copper-crossover": "copper-straight-through",
};

export function findCableDefinition(cableTypeId: string): CableDefinition | null {
  const resolvedId = legacyCableAliases[cableTypeId] ?? cableTypeId;
  return cableCatalog.find((candidate) => candidate.id === resolvedId) ?? null;
}

export function getCableDefinition(cableTypeId: string): CableDefinition {
  const cable = findCableDefinition(cableTypeId);
  if (!cable) {
    throw new Error(`Unknown cable type "${cableTypeId}".`);
  }
  return cable;
}

function endMatches(port: NetworkPort, end: CableEndDefinition): boolean {
  return end.protocols.includes(port.media) &&
    end.connectors.includes(port.connector) &&
    (!end.role || port.role === end.role);
}

export function isCableEndpointCompatible(cable: CableDefinition, port: NetworkPort): boolean {
  const matchesEnd = endMatches(port, cable.endA) || endMatches(port, cable.endB);
  if (!matchesEnd || cable.medium !== port.medium || fiberMatches(port, cable) !== null) {
    return false;
  }
  if (port.media === "ethernet") {
    if (cable.maxSpeedMbps !== undefined && (port.speedMbps ?? Infinity) > cable.maxSpeedMbps) {
      return false;
    }
    if (cable.supportedEthernetSpeeds && !cable.supportedEthernetSpeeds.includes(port.speedMbps ?? -1)) {
      return false;
    }
  }
  return true;
}

function fiberMatches(port: NetworkPort, cable: CableDefinition): string | null {
  if (cable.medium !== "fiber") {
    return null;
  }
  if (port.fiberMode === undefined) {
    return "Fiber cable requires a fiber transceiver interface.";
  }
  const standardMode = (standard: FiberStandard) =>
    standard === "OS1" || standard === "OS2" ? "singlemode" : "multimode";
  if (cable.fiberStandards?.length && cable.fiberStandards.every((standard) =>
    standardMode(standard) !== port.fiberMode ||
    (port.fiberStandards !== undefined && !port.fiberStandards.includes(standard)),
  )) {
    return `Fiber standard ${cable.fiberStandards.join("/")} is not supported by this transceiver.`;
  }
  if (cable.wavelengthsNm?.length && (
    port.wavelengthNm === undefined || !cable.wavelengthsNm.includes(port.wavelengthNm)
  )) {
    return `Fiber wavelength ${port.wavelengthNm ?? "unknown"} nm is incompatible with this cable.`;
  }
  return null;
}

export function getCableIncompatibility(
  cable: CableDefinition,
  firstPort: NetworkPort,
  secondPort: NetworkPort,
  lengthMeters?: number,
): string | null {
  if (cable.legacyOnly && cable.id === "cat4-legacy") {
    return "Category 4 is legacy token-ring cabling, not a supported Ethernet cable.";
  }
  const direct = endMatches(firstPort, cable.endA) && endMatches(secondPort, cable.endB);
  const reversed = endMatches(firstPort, cable.endB) && endMatches(secondPort, cable.endA);
  if (!direct && !reversed) {
    return `Cable connectors/protocols do not match the selected interfaces (${firstPort.connector.toUpperCase()} ${firstPort.media} and ${secondPort.connector.toUpperCase()} ${secondPort.media}).`;
  }
  if (firstPort.medium === "fiber" && secondPort.medium === "fiber") {
    if (firstPort.fiberMode !== secondPort.fiberMode) {
      return `Fiber modes ${firstPort.fiberMode ?? "unknown"} and ${secondPort.fiberMode ?? "unknown"} do not match.`;
    }
    if (
      firstPort.wavelengthNm !== undefined &&
      secondPort.wavelengthNm !== undefined &&
      firstPort.wavelengthNm !== secondPort.wavelengthNm
    ) {
      return `Transceiver wavelengths ${firstPort.wavelengthNm} nm and ${secondPort.wavelengthNm} nm do not match.`;
    }
  }
  if (cable.supportedEthernetSpeeds && firstPort.media === "ethernet" && secondPort.media === "ethernet") {
    if (firstPort.speedMbps !== secondPort.speedMbps) {
      return `Interface speeds ${firstPort.speedMbps ?? "unknown"} Mbps and ${secondPort.speedMbps ?? "unknown"} Mbps do not match.`;
    }
    if (!cable.supportedEthernetSpeeds.includes(firstPort.speedMbps ?? -1)) {
      return `${cable.name} does not support ${firstPort.speedMbps ?? "unknown"} Mbps Ethernet.`;
    }
  } else if (firstPort.media === "ethernet" && secondPort.media === "ethernet" &&
    firstPort.speedMbps !== secondPort.speedMbps) {
    return `Interface speeds ${firstPort.speedMbps ?? "unknown"} Mbps and ${secondPort.speedMbps ?? "unknown"} Mbps do not match.`;
  }
  if (cable.maxSpeedMbps !== undefined && firstPort.media === "ethernet" &&
    (firstPort.speedMbps ?? Number.POSITIVE_INFINITY) > cable.maxSpeedMbps) {
    return `${cable.name} is rated for at most ${cable.maxSpeedMbps} Mbps.`;
  }
  for (const port of [firstPort, secondPort]) {
    const fiberError = fiberMatches(port, cable);
    if (fiberError) {
      return fiberError;
    }
  }
  if (cable.medium !== firstPort.medium || cable.medium !== secondPort.medium) {
    return `${cable.name} medium "${cable.medium}" does not match the selected interface media.`;
  }
  if (lengthMeters !== undefined) {
    if (!Number.isFinite(lengthMeters) || lengthMeters <= 0) {
      return "Cable length must be a positive number.";
    }
    if (cable.maxLengthMeters !== undefined && lengthMeters > cable.maxLengthMeters) {
      return `${cable.name} supports a maximum recommended length of ${cable.maxLengthMeters} m.`;
    }
  }
  return null;
}

export function findDefaultCable(firstPort: NetworkPort, secondPort: NetworkPort): CableDefinition | null {
  return cableCatalog.find((cable) =>
    !cable.legacyOnly && !getCableIncompatibility(cable, firstPort, secondPort),
  ) ?? null;
}

export function getDefaultCableType(firstPort: NetworkPort, secondPort: NetworkPort): string | null {
  let preferredId: string | null = null;
  if (firstPort.media === "telephone" && secondPort.media === "telephone") {
    preferredId = firstPort.connector === "rj12" && secondPort.connector === "rj12"
      ? "telephone-rj12"
      : "telephone-rj11";
  } else if (
    firstPort.media === "console" && secondPort.media === "serial" ||
    firstPort.media === "serial" && secondPort.media === "console"
  ) {
    preferredId = "console-rj45-db9-rollover";
  } else if (
    firstPort.media === "usb" && secondPort.media === "console" ||
    firstPort.media === "console" && secondPort.media === "usb"
  ) {
    const usbPort = firstPort.media === "usb" ? firstPort : secondPort;
    const consolePort = firstPort.media === "console" ? firstPort : secondPort;
    preferredId = usbPort.connector === "usb-a" && consolePort.connector === "usb-c"
      ? "console-usb-c"
      : usbPort.connector === "usb-a" && consolePort.connector === "rj45"
        ? "console-usb-rj45"
        : "console-usb-db9";
  } else if (
    firstPort.media === "serial" && secondPort.media === "serial" &&
    new Set([firstPort.role, secondPort.role]).has("dce") &&
    new Set([firstPort.role, secondPort.role]).has("dte")
  ) {
    preferredId = "serial-dce-dte";
  } else if (firstPort.media === "coaxial" && secondPort.media === "coaxial") {
    preferredId = "coax-rg6-f-type";
  } else if (firstPort.medium === "twinax" && secondPort.medium === "twinax") {
    preferredId = "sfp-plus-dac";
  } else if (
    firstPort.medium === "fiber" && secondPort.medium === "fiber" &&
    firstPort.connector === "sfp-plus" && secondPort.connector === "sfp-plus"
  ) {
    preferredId = "sfp-plus-aoc";
  } else if (firstPort.medium === "copper" && secondPort.medium === "copper") {
    preferredId = firstPort.speedMbps === 10000 ? "cat6a-ethernet" : "copper-straight-through";
  } else if (firstPort.medium === "fiber" && secondPort.medium === "fiber") {
    const standard = firstPort.fiberMode === "singlemode" ? "os2" : "om3";
    preferredId = `${standard}-${firstPort.connector}`;
  } else if (firstPort.medium === "twinax" && secondPort.medium === "twinax") {
    preferredId = "sfp-plus-dac";
  }
  const preferred = preferredId ? cableCatalog.find((cable) => cable.id === preferredId) : undefined;
  if (preferred && !getCableIncompatibility(preferred, firstPort, secondPort)) {
    return preferred.id;
  }
  return findDefaultCable(firstPort, secondPort)?.id ?? null;
}

export function explainIncompatibleInterfaces(firstPort: NetworkPort, secondPort: NetworkPort): string {
  for (const cable of cableCatalog) {
    const direct = endMatches(firstPort, cable.endA) && endMatches(secondPort, cable.endB);
    const reversed = endMatches(firstPort, cable.endB) && endMatches(secondPort, cable.endA);
    if (direct || reversed) {
      return getCableIncompatibility(cable, firstPort, secondPort) ??
        "No compatible non-legacy cable profile is available.";
    }
  }
  return `No cable profile supports ${firstPort.connector.toUpperCase()} ${firstPort.media} to ${secondPort.connector.toUpperCase()} ${secondPort.media}.`;
}
