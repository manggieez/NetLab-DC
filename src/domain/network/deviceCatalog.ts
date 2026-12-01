import type {
  FiberMode,
  FiberStandard,
  HardwareSlotType,
  LinkMedium,
  LinkProtocol,
  NetworkDevice,
  NetworkDeviceKind,
  NetworkPort,
  PortConnector,
} from "../project/types";

export type DeviceCategory = "Routers" | "Switches" | "End Devices" | "Telephony" | "Infrastructure";
export type PortMedium = LinkMedium;
export type HardwareComponentType = "transceiver" | "nic";

export interface DevicePortDefinition {
  label: string;
  media?: LinkProtocol;
  connector: PortConnector;
  medium: PortMedium;
  fiberStandards?: readonly FiberStandard[];
  wavelengthNm?: number;
  speedMbps?: number;
  autoMdiX?: boolean;
  fiberMode?: FiberMode;
  role?: "management" | "console" | "dce" | "dte" | "host" | "phone" | "socket";
}

export interface HardwareSlotDefinition {
  label: string;
  slotType: HardwareSlotType;
  compatibleModuleIds: readonly string[];
}

export interface HardwareModuleDefinition {
  modelId: string;
  name: string;
  description: string;
  slotType: HardwareSlotType;
  componentType: HardwareComponentType;
  legacyOnly?: boolean;
  wavelengthNm?: number;
  fiberStandards?: readonly FiberStandard[];
  ports: readonly DevicePortDefinition[];
}

export interface DeviceModelDefinition {
  modelId: string;
  chassisModelId: string;
  name: string;
  category: DeviceCategory;
  kind: NetworkDeviceKind;
  capabilities: readonly string[];
  defaultPorts: readonly DevicePortDefinition[];
  defaultModules: readonly { slotLabel: string; modelId: string }[];
  consolePort?: boolean;
  driveBayCount?: number;
  expansionSlots: readonly HardwareSlotDefinition[];
}

export const transceiverCatalog: readonly HardwareModuleDefinition[] = [
  {
    modelId: "sfp-1g-copper-single",
    name: "1G Copper SFP",
    description: "Adds one standard 1 Gbps RJ45 copper Ethernet interface.",
    slotType: "sfp",
    componentType: "transceiver",
    legacyOnly: true,
    ports: [{ label: "RJ45", connector: "rj45", medium: "copper", speedMbps: 1000, autoMdiX: true }],
  },
  {
    modelId: "sfp-1g-copper-dual",
    name: "Dual 1G Copper Breakout SFP (legacy)",
    description: "Legacy project profile retained for migration; not available for new installations.",
    slotType: "sfp",
    componentType: "transceiver",
    legacyOnly: true,
    ports: [
      { label: "RJ45-A", connector: "rj45", medium: "copper", speedMbps: 1000, autoMdiX: true },
      { label: "RJ45-B", connector: "rj45", medium: "copper", speedMbps: 1000, autoMdiX: true },
    ],
  },
  {
    modelId: "sfp-1g-fiber-single",
    name: "1G Fiber SFP",
    description: "Legacy 1 Gbps multimode LC fiber profile retained for existing projects.",
    slotType: "sfp",
    componentType: "transceiver",
    legacyOnly: true,
    ports: [{
      label: "LC Duplex",
      connector: "lc",
      medium: "fiber",
      fiberMode: "multimode",
      fiberStandards: ["OM1", "OM2", "OM3", "OM4", "OM5"],
      wavelengthNm: 850,
      speedMbps: 1000,
    }],
  },
  {
    modelId: "sfp-1g-base-t",
    name: "1000BASE-T SFP",
    description: "One 1 Gbps RJ45 copper interface in a standard SFP form factor.",
    slotType: "sfp",
    componentType: "transceiver",
    ports: [{ label: "RJ45", connector: "rj45", medium: "copper", speedMbps: 1000, autoMdiX: true }],
  },
  {
    modelId: "sfp-1g-sx",
    name: "1G SX SFP",
    description: "Short-reach 1 Gbps multimode fiber transceiver with an LC duplex connector.",
    slotType: "sfp",
    componentType: "transceiver",
    ports: [{
      label: "LC Duplex",
      connector: "lc",
      medium: "fiber",
      fiberMode: "multimode",
      fiberStandards: ["OM1", "OM2", "OM3", "OM4", "OM5"],
      wavelengthNm: 850,
      speedMbps: 1000,
    }],
  },
  {
    modelId: "sfp-1g-lx",
    name: "1G LX SFP",
    description: "Long-reach 1 Gbps single-mode fiber transceiver with an LC duplex connector.",
    slotType: "sfp",
    componentType: "transceiver",
    ports: [{
      label: "LC Duplex",
      connector: "lc",
      medium: "fiber",
      fiberMode: "singlemode",
      fiberStandards: ["OS1", "OS2"],
      wavelengthNm: 1310,
      speedMbps: 1000,
    }],
  },
  {
    modelId: "sfp-plus-10g-sr",
    name: "10G SR SFP+",
    description: "Short-reach 10 Gbps multimode fiber transceiver with an LC duplex connector.",
    slotType: "sfp-plus",
    componentType: "transceiver",
    ports: [{
      label: "LC Duplex",
      connector: "lc",
      medium: "fiber",
      fiberMode: "multimode",
      fiberStandards: ["OM3", "OM4", "OM5"],
      wavelengthNm: 850,
      speedMbps: 10000,
    }],
  },
  {
    modelId: "sfp-plus-10g-lr",
    name: "10G LR SFP+",
    description: "Long-reach 10 Gbps single-mode fiber transceiver with an LC duplex connector.",
    slotType: "sfp-plus",
    componentType: "transceiver",
    ports: [{
      label: "LC Duplex",
      connector: "lc",
      medium: "fiber",
      fiberMode: "singlemode",
      fiberStandards: ["OS1", "OS2"],
      wavelengthNm: 1310,
      speedMbps: 10000,
    }],
  },
  {
    modelId: "sfp-plus-10g-base-t",
    name: "10GBASE-T SFP+",
    description: "One 10 Gbps RJ45 copper interface in an SFP+ form factor.",
    slotType: "sfp-plus",
    componentType: "transceiver",
    ports: [{ label: "RJ45", connector: "rj45", medium: "copper", speedMbps: 10000, autoMdiX: true }],
  },
  {
    modelId: "sfp-1g-sx-sc",
    name: "1G SX SC SFP",
    description: "1 Gbps multimode fiber transceiver with an SC connector.",
    slotType: "sfp",
    componentType: "transceiver",
    ports: [{
      label: "SC Duplex",
      connector: "sc",
      medium: "fiber",
      fiberMode: "multimode",
      fiberStandards: ["OM1", "OM2", "OM3", "OM4", "OM5"],
      wavelengthNm: 850,
      speedMbps: 1000,
    }],
  },
  {
    modelId: "sfp-1g-lx-sc",
    name: "1G LX SC SFP",
    description: "1 Gbps single-mode fiber transceiver with an SC connector.",
    slotType: "sfp",
    componentType: "transceiver",
    ports: [{
      label: "SC Duplex",
      connector: "sc",
      medium: "fiber",
      fiberMode: "singlemode",
      fiberStandards: ["OS1", "OS2"],
      wavelengthNm: 1310,
      speedMbps: 1000,
    }],
  },
  {
    modelId: "sfp-plus-10g-dac",
    name: "10G SFP+ DAC",
    description: "Passive 10 Gbps direct-attach copper cable endpoint for SFP+ ports.",
    slotType: "sfp-plus",
    componentType: "transceiver",
    ports: [{ label: "SFP+ DAC", connector: "sfp-plus", medium: "twinax", speedMbps: 10000 }],
  },
  {
    modelId: "sfp-plus-10g-aoc",
    name: "10G SFP+ AOC",
    description: "Active optical cable endpoint for 10 Gbps SFP+ ports over multimode fiber.",
    slotType: "sfp-plus",
    componentType: "transceiver",
    ports: [{
      label: "SFP+ AOC",
      connector: "sfp-plus",
      medium: "fiber",
      fiberMode: "multimode",
      fiberStandards: ["OM3", "OM4", "OM5"],
      wavelengthNm: 850,
      speedMbps: 10000,
    }],
  },
];

export const nicCatalog: readonly HardwareModuleDefinition[] = [
  {
    modelId: "nic-1g-rj45-single",
    name: "1-Port Gigabit Ethernet NIC",
    description: "One 1 Gbps RJ45 copper Ethernet interface.",
    slotType: "nic",
    componentType: "nic",
    ports: [{ label: "RJ45", connector: "rj45", medium: "copper", speedMbps: 1000, autoMdiX: true }],
  },
  {
    modelId: "nic-1g-rj45-dual",
    name: "2-Port Gigabit Ethernet NIC",
    description: "Two independent 1 Gbps RJ45 copper Ethernet interfaces.",
    slotType: "nic",
    componentType: "nic",
    ports: [
      { label: "RJ45-A", connector: "rj45", medium: "copper", speedMbps: 1000, autoMdiX: true },
      { label: "RJ45-B", connector: "rj45", medium: "copper", speedMbps: 1000, autoMdiX: true },
    ],
  },
  {
    modelId: "nic-1g-rj45-quad",
    name: "4-Port Gigabit Ethernet NIC",
    description: "Four independent 1 Gbps RJ45 copper Ethernet interfaces.",
    slotType: "nic",
    componentType: "nic",
    ports: Array.from({ length: 4 }, (_, index) => ({
      label: `RJ45-${index + 1}`,
      connector: "rj45" as const,
      medium: "copper" as const,
      speedMbps: 1000,
      autoMdiX: true,
    })),
  },
  {
    modelId: "nic-10g-fiber-dual",
    name: "2-Port 10G Fiber NIC",
    description: "Two 10 Gbps multimode fiber interfaces with LC duplex connectors.",
    slotType: "nic",
    componentType: "nic",
    ports: [
      {
        label: "LC-A",
        connector: "lc",
        medium: "fiber",
        fiberMode: "multimode",
        fiberStandards: ["OM3", "OM4", "OM5"],
        wavelengthNm: 850,
        speedMbps: 10000,
      },
      {
        label: "LC-B",
        connector: "lc",
        medium: "fiber",
        fiberMode: "multimode",
        fiberStandards: ["OM3", "OM4", "OM5"],
        wavelengthNm: 850,
        speedMbps: 10000,
      },
    ],
  },
  {
    modelId: "nic-10g-rj45-dual",
    name: "2-Port 10G Ethernet NIC",
    description: "Two independent 10 Gbps RJ45 copper Ethernet interfaces.",
    slotType: "nic",
    componentType: "nic",
    ports: [
      { label: "RJ45-A", connector: "rj45", medium: "copper", speedMbps: 10000, autoMdiX: true },
      { label: "RJ45-B", connector: "rj45", medium: "copper", speedMbps: 10000, autoMdiX: true },
    ],
  },
];

export const hardwareModuleCatalog: readonly HardwareModuleDefinition[] = [
  ...transceiverCatalog,
  ...nicCatalog,
];

const sfpModuleIds = [
  "sfp-1g-base-t",
  "sfp-1g-sx",
  "sfp-1g-lx",
  "sfp-1g-sx-sc",
  "sfp-1g-lx-sc",
];
const sfpPlusModuleIds = [
  ...sfpModuleIds,
  "sfp-plus-10g-sr",
  "sfp-plus-10g-lr",
  "sfp-plus-10g-base-t",
  "sfp-plus-10g-dac",
  "sfp-plus-10g-aoc",
];
const compatibleNicModuleIds = nicCatalog.map(({ modelId }) => modelId);

function makeSlots(
  slotType: HardwareSlotType,
  count: number,
  compatibleModuleIds: readonly string[],
  prefix?: string,
) {
  const defaultPrefix = slotType === "sfp"
    ? "SFP"
    : slotType === "sfp-plus"
      ? "SFP+"
      : slotType === "sfp28"
        ? "SFP28"
        : slotType === "qsfp"
          ? "QSFP"
          : "NIC Slot";
  return Array.from({ length: count }, (_, index) => ({
    label: `${prefix ?? defaultPrefix} ${index + 1}`,
    slotType,
    compatibleModuleIds: [...compatibleModuleIds],
  }));
}

function makeNetworkPositionSlots(count: number) {
  return makeSlots("sfp", count, sfpModuleIds);
}

const routerManagementPorts: readonly DevicePortDefinition[] = [
  { label: "Console RJ45", media: "console", connector: "rj45", medium: "serial-copper", role: "console" },
  { label: "Console DB9", media: "console", connector: "db9", medium: "serial-copper", role: "console" },
  { label: "USB-C Console", media: "console", connector: "usb-c", medium: "usb-copper", role: "console" },
  { label: "Serial DCE", media: "serial", connector: "db9", medium: "serial-copper", speedMbps: 2048, role: "dce" },
];
const switchManagementPorts = routerManagementPorts.slice(0, 3);

export const deviceModelCatalog: readonly DeviceModelDefinition[] = [
  {
    modelId: "router-basic-v1",
    chassisModelId: "router-basic-v1",
    name: "Router",
    category: "Routers",
    kind: "router",
    capabilities: ["ethernet", "module-expansion", "console"],
    defaultPorts: [...routerManagementPorts],
    defaultModules: [],
    consolePort: true,
    expansionSlots: [
      ...makeNetworkPositionSlots(2),
      ...makeSlots("sfp-plus", 4, sfpPlusModuleIds),
    ],
  },
  {
    modelId: "switch-l2-basic-v1",
    chassisModelId: "switch-l2-basic-v1",
    name: "Layer 2 Switch",
    category: "Switches",
    kind: "ethernet-switch",
    capabilities: ["layer-2-switching", "ethernet", "module-expansion", "console"],
    defaultPorts: [...switchManagementPorts],
    defaultModules: [],
    consolePort: true,
    expansionSlots: [
      ...makeNetworkPositionSlots(12),
      ...makeSlots("sfp-plus", 4, sfpPlusModuleIds),
    ],
  },
  {
    modelId: "switch-l3-basic-v1",
    chassisModelId: "switch-l3-basic-v1",
    name: "Layer 3 Switch",
    category: "Switches",
    kind: "ethernet-switch",
    capabilities: ["layer-3-switch-hardware", "ethernet", "module-expansion", "console"],
    defaultPorts: [...switchManagementPorts],
    defaultModules: [],
    consolePort: true,
    expansionSlots: [
      ...makeNetworkPositionSlots(12),
      ...makeSlots("sfp-plus", 4, sfpPlusModuleIds),
    ],
  },
  {
    modelId: "pc-basic-v1",
    chassisModelId: "pc-basic-v1",
    name: "PC",
    category: "End Devices",
    kind: "pc",
    capabilities: ["ethernet", "nic-expansion"],
    defaultPorts: [],
    defaultModules: [{ slotLabel: "NIC Slot 1", modelId: "nic-1g-rj45-single" }],
    expansionSlots: makeSlots("nic", 2, compatibleNicModuleIds),
  },
  {
    modelId: "server-basic-v1",
    chassisModelId: "server-basic-v1",
    name: "Server",
    category: "End Devices",
    kind: "server",
    capabilities: ["ethernet", "nic-expansion"],
    defaultPorts: [],
    defaultModules: [{ slotLabel: "NIC Slot 1", modelId: "nic-1g-rj45-dual" }],
    driveBayCount: 4,
    expansionSlots: makeSlots("nic", 4, compatibleNicModuleIds),
  },
  {
    modelId: "analog-phone-basic-v1",
    chassisModelId: "analog-phone-basic-v1",
    name: "Analog Phone",
    category: "Telephony",
    kind: "analog-phone",
    capabilities: ["analog-telephony", "rj11"],
    defaultPorts: [{
      label: "Line 1",
      media: "telephone",
      connector: "rj11",
      medium: "telephone-wire",
      role: "phone",
    }],
    defaultModules: [],
    expansionSlots: [],
  },
  {
    modelId: "telephone-socket-basic-v1",
    chassisModelId: "telephone-socket-basic-v1",
    name: "Telephone Wall Socket",
    category: "Telephony",
    kind: "telephone-socket",
    capabilities: ["analog-telephony", "rj11", "passive-termination"],
    defaultPorts: [1, 2].map((index) => ({
      label: `Line ${index}`,
      media: "telephone" as const,
      connector: "rj11" as const,
      medium: "telephone-wire" as const,
      role: "socket" as const,
    })),
    defaultModules: [],
    expansionSlots: [],
  },
  {
    modelId: "voice-gateway-basic-v1",
    chassisModelId: "voice-gateway-basic-v1",
    name: "Voice Gateway",
    category: "Telephony",
    kind: "voice-gateway",
    capabilities: ["analog-telephony", "ethernet", "rj11"],
    defaultPorts: [
      { label: "FXS 1", media: "telephone", connector: "rj11", medium: "telephone-wire", role: "phone" },
      { label: "FXS 2", media: "telephone", connector: "rj11", medium: "telephone-wire", role: "phone" },
      { label: "Ethernet", media: "ethernet", connector: "rj45", medium: "copper", speedMbps: 1000, autoMdiX: true },
    ],
    defaultModules: [],
    expansionSlots: [],
  },
  {
    modelId: "console-terminal-basic-v1",
    chassisModelId: "console-terminal-basic-v1",
    name: "Console Terminal",
    category: "Infrastructure",
    kind: "console-terminal",
    capabilities: ["serial-console", "usb-host"],
    defaultPorts: [
      { label: "USB-A", media: "usb", connector: "usb-a", medium: "usb-copper", role: "host" },
      { label: "Serial DTE", media: "serial", connector: "db9", medium: "serial-copper", speedMbps: 2048, role: "dte" },
    ],
    defaultModules: [],
    expansionSlots: [],
  },
  {
    modelId: "cable-modem-basic-v1",
    chassisModelId: "cable-modem-basic-v1",
    name: "Cable Modem",
    category: "Infrastructure",
    kind: "cable-modem",
    capabilities: ["coaxial", "ethernet"],
    defaultPorts: [
      { label: "Coax", media: "coaxial", connector: "f-type", medium: "coaxial" },
      { label: "Ethernet", media: "ethernet", connector: "rj45", medium: "copper", speedMbps: 1000, autoMdiX: true },
    ],
    defaultModules: [],
    expansionSlots: [],
  },
  {
    modelId: "coax-outlet-basic-v1",
    chassisModelId: "coax-outlet-basic-v1",
    name: "Coax Wall Outlet",
    category: "Infrastructure",
    kind: "coax-outlet",
    capabilities: ["coaxial", "passive-termination"],
    defaultPorts: [{
      label: "Coax",
      media: "coaxial",
      connector: "f-type",
      medium: "coaxial",
      role: "socket",
    }],
    defaultModules: [],
    expansionSlots: [],
  },
];

export function getDeviceModel(modelId: string): DeviceModelDefinition {
  const model = deviceModelCatalog.find((candidate) => candidate.modelId === modelId);
  if (!model) {
    throw new Error(`Unknown device model "${modelId}".`);
  }
  return model;
}

export function getHardwareModule(modelId: string): HardwareModuleDefinition {
  const module = hardwareModuleCatalog.find((candidate) => candidate.modelId === modelId);
  if (!module) {
    throw new Error(`Unknown hardware module "${modelId}".`);
  }
  return module;
}

export function portSupportsAutoMdiX(device: NetworkDevice, port: NetworkPort): boolean {
  if (port.media !== "ethernet" || port.medium !== "copper") {
    return false;
  }
  if (port.moduleInstanceId) {
    const module = device.hardware.modules.find((candidate) => candidate.id === port.moduleInstanceId);
    if (!module) {
      return false;
    }
    const modulePorts = device.ports.filter((candidate) => candidate.moduleInstanceId === module.id);
    const index = modulePorts.findIndex((candidate) => candidate.id === port.id);
    return hardwareModuleCatalog.find((candidate) => candidate.modelId === module.modelId)?.ports[index]?.autoMdiX === true;
  }
  const builtInPorts = device.ports.filter((candidate) => !candidate.moduleInstanceId);
  const index = builtInPorts.findIndex((candidate) => candidate.id === port.id);
  return deviceModelCatalog.find((candidate) => candidate.modelId === device.modelId)?.defaultPorts[index]?.autoMdiX === true;
}

export function isHardwareModuleCompatibleWithSlot(
  module: HardwareModuleDefinition,
  slot: { slotType: HardwareSlotType; compatibleModuleIds: readonly string[] },
): boolean {
  const formFactorCompatible = module.slotType === slot.slotType ||
    (slot.slotType === "sfp-plus" && module.slotType === "sfp");
  return formFactorCompatible && slot.compatibleModuleIds.includes(module.modelId);
}

export function getDefaultInterfaceCount(modelId: string): number {
  const model = getDeviceModel(modelId);
  return model.defaultPorts.length + model.defaultModules.reduce(
    (count, item) => count + getHardwareModule(item.modelId).ports.length,
    0,
  );
}
