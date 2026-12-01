export interface ProjectMetadata {
  projectId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  description?: string;
}

export interface Ipv4Configuration {
  address: string;
  prefixLength: number;
  defaultGateway?: string;
  dnsServer?: string;
}

export type Ipv4AddressingMode = "static" | "dhcp";

export type FiberMode = "multimode" | "singlemode";
export type FiberStandard = "OS1" | "OS2" | "OM1" | "OM2" | "OM3" | "OM4" | "OM5";
export type LinkProtocol = "ethernet" | "telephone" | "console" | "serial" | "usb" | "coaxial";
export type LinkMedium =
  | "copper"
  | "fiber"
  | "telephone-wire"
  | "serial-copper"
  | "usb-copper"
  | "coaxial"
  | "twinax";
export type PortConnector =
  | "rj11"
  | "rj12"
  | "rj45"
  | "lc"
  | "sc"
  | "st"
  | "mpo"
  | "gg45"
  | "tera"
  | "db9"
  | "usb-a"
  | "usb-b"
  | "usb-c"
  | "f-type"
  | "sfp-plus";
export type HardwareSlotType = "sfp" | "sfp-plus" | "sfp28" | "qsfp" | "nic";

export interface NetworkPort {
  id: string;
  label: string;
  media: LinkProtocol;
  connector: PortConnector;
  medium: LinkMedium;
  fiberMode?: FiberMode;
  fiberStandards?: FiberStandard[];
  wavelengthNm?: number;
  speedMbps?: number;
  interfaceId: string;
  moduleInstanceId?: string;
  role?: "management" | "console" | "dce" | "dte" | "host" | "phone" | "socket";
}

export interface NetworkInterface {
  id: string;
  name: string;
  physicalPortId: string;
  interfaceType: LinkProtocol;
  macAddress: string | null;
  adminEnabled: boolean;
  ipv4Mode?: Ipv4AddressingMode;
  ipv4: Ipv4Configuration | null;
  moduleInstanceId?: string;
}

export interface HardwareSlot {
  id: string;
  label: string;
  slotType: HardwareSlotType;
  compatibleModuleIds: string[];
}

export interface InstalledHardwareModule {
  id: string;
  modelId: string;
  slotId: string;
}

export interface DeviceHardware {
  chassisModelId: string;
  slots: HardwareSlot[];
  modules: InstalledHardwareModule[];
  poweredOn: boolean;
}

interface BaseNetworkDevice {
  id: string;
  name: string;
  kind:
    | "router"
    | "ethernet-switch"
    | "pc"
    | "server"
    | "analog-phone"
    | "telephone-socket"
    | "voice-gateway"
    | "console-terminal"
    | "cable-modem"
    | "coax-outlet";
  modelId: string;
  ports: NetworkPort[];
  interfaces: NetworkInterface[];
  hardware: DeviceHardware;
  rackPlacement?: RackPlacement;
}

export interface PcDevice extends BaseNetworkDevice {
  kind: "pc";
  configuration: {
    hostname?: string;
  };
}

export interface EthernetSwitchDevice extends BaseNetworkDevice {
  kind: "ethernet-switch";
  configuration: {
    hostname?: string;
    switching: {
      macLearningEnabled?: boolean;
    };
  };
}

export interface RouterDevice extends BaseNetworkDevice {
  kind: "router";
  configuration: { hostname?: string };
}

export interface ServerDevice extends BaseNetworkDevice {
  kind: "server";
  configuration: { hostname?: string };
}

export interface AuxiliaryDevice extends BaseNetworkDevice {
  kind:
    | "analog-phone"
    | "telephone-socket"
    | "voice-gateway"
    | "console-terminal"
    | "cable-modem"
    | "coax-outlet";
  configuration: { hostname?: string };
}

export type NetworkDevice = PcDevice | EthernetSwitchDevice | RouterDevice | ServerDevice | AuxiliaryDevice;
export type NetworkDeviceKind = NetworkDevice["kind"];

export interface ConnectionEndpoint {
  deviceId: string;
  interfaceId: string;
}

export interface NetworkConnection {
  id: string;
  media: LinkProtocol;
  medium: LinkMedium;
  cableTypeId: string;
  lengthMeters?: number;
  dceEndpoint?: "endpointA" | "endpointB";
  endpointA: ConnectionEndpoint;
  endpointB: ConnectionEndpoint;
}

export interface DevicePosition {
  x: number;
  y: number;
}

export interface RackPlacement {
  rackId: string;
  startU: number;
  heightU: number;
  view?: "front" | "rear";
}

export interface Rack {
  id: string;
  name: string;
  units: number;
  location?: string;
}

export interface ProjectDocument {
  format: "netlab-dc-project";
  schemaVersion: 7;
  metadata: ProjectMetadata;
  devices: NetworkDevice[];
  connections: NetworkConnection[];
  presentation: {
    devicePositions: Record<string, DevicePosition>;
    viewport?: {
      x?: number;
      y?: number;
      zoom?: number;
    };
  };
  physical: {
    racks: Rack[];
  };
  simulation: {
    seed: number;
    realtimeDisplayRate: number;
  };
}

export type ProjectDocumentV6 = Omit<ProjectDocument, "schemaVersion"> & {
  schemaVersion: 6;
};

interface LegacyNetworkPortV2 {
  id: string;
  label: string;
  media: "ethernet";
  connector: "rj45" | "sfp";
  medium: "copper" | "fiber";
  speedMbps?: number;
  interfaceId: string;
  moduleInstanceId?: string;
}

interface LegacyHardwareSlotV2 {
  id: string;
  label: string;
  slotType: "sfp";
  compatibleModuleIds: string[];
}

interface LegacyDeviceHardwareV2 {
  chassisModelId: string;
  slots: LegacyHardwareSlotV2[];
  modules: InstalledHardwareModule[];
}

interface LegacyDeviceHardwareV3 extends LegacyDeviceHardwareV2 {
  poweredOn: boolean;
}

interface LegacyNetworkPortV4 {
  id: string;
  label: string;
  media: "ethernet";
  connector: "rj45" | "lc";
  medium: "copper" | "fiber";
  fiberMode?: FiberMode;
  speedMbps?: number;
  interfaceId: string;
  moduleInstanceId?: string;
  role?: "management";
}

interface LegacyHardwareSlotV4 {
  id: string;
  label: string;
  slotType: "sfp" | "nic";
  compatibleModuleIds: string[];
}

interface LegacyDeviceHardwareV4 {
  chassisModelId: string;
  slots: LegacyHardwareSlotV4[];
  modules: InstalledHardwareModule[];
  poweredOn: boolean;
}

type DeviceFromV2<Device extends NetworkDevice> = Device extends NetworkDevice
  ? Omit<Device, "ports" | "interfaces" | "hardware"> & {
      ports: LegacyNetworkPortV2[];
      interfaces: LegacyNetworkInterfaceV5[];
      hardware: LegacyDeviceHardwareV2;
    }
  : never;

type DeviceFromV3<Device extends NetworkDevice> = Device extends NetworkDevice
  ? Omit<Device, "ports" | "interfaces" | "hardware"> & {
      ports: LegacyNetworkPortV2[];
      interfaces: LegacyNetworkInterfaceV5[];
      hardware: LegacyDeviceHardwareV3;
    }
  : never;

type LegacyNetworkConnection = {
  id: string;
  media: "ethernet";
  medium: "copper" | "fiber";
  endpointA: ConnectionEndpoint;
  endpointB: ConnectionEndpoint;
};

export type ProjectDocumentV2 = Omit<ProjectDocument, "schemaVersion" | "devices" | "connections"> & {
  schemaVersion: 2;
  devices: DeviceFromV2<NetworkDevice>[];
  connections: LegacyNetworkConnection[];
};

export type ProjectDocumentV3 = Omit<ProjectDocument, "schemaVersion" | "devices" | "connections"> & {
  schemaVersion: 3;
  devices: DeviceFromV3<NetworkDevice>[];
  connections: LegacyNetworkConnection[];
};

type DeviceFromV4<Device extends NetworkDevice> = Device extends NetworkDevice
  ? Omit<Device, "ports" | "interfaces" | "hardware"> & {
      ports: LegacyNetworkPortV4[];
      interfaces: LegacyNetworkInterfaceV5[];
      hardware: LegacyDeviceHardwareV4;
    }
  : never;

export type ProjectDocumentV4 = Omit<ProjectDocument, "schemaVersion" | "devices" | "connections"> & {
  schemaVersion: 4;
  devices: DeviceFromV4<NetworkDevice>[];
  connections: LegacyNetworkConnection[];
};

interface LegacyHardwareSlotV5 {
  id: string;
  label: string;
  slotType: "sfp" | "sfp-plus" | "nic";
  compatibleModuleIds: string[];
}

interface LegacyDeviceHardwareV5 {
  chassisModelId: string;
  slots: LegacyHardwareSlotV5[];
  modules: InstalledHardwareModule[];
  poweredOn: boolean;
}

type DeviceFromV5<Device extends NetworkDevice> = Device extends NetworkDevice
  ? Omit<Device, "ports" | "interfaces" | "hardware"> & {
      ports: LegacyNetworkPortV4[];
      interfaces: LegacyNetworkInterfaceV5[];
      hardware: LegacyDeviceHardwareV5;
    }
  : never;

export type ProjectDocumentV5 = Omit<ProjectDocument, "schemaVersion" | "devices" | "connections"> & {
  schemaVersion: 5;
  devices: DeviceFromV5<NetworkDevice>[];
  connections: LegacyNetworkConnection[];
};

export interface LegacyNetworkPort {
  id: string;
  label: string;
  media: "ethernet";
  speedMbps?: number;
  interfaceId: string;
}

export interface LegacyNetworkInterface {
  id: string;
  name: string;
  physicalPortId: string;
  macAddress: string;
  adminEnabled: boolean;
  ipv4: Ipv4Configuration | null;
}

type LegacyNetworkInterfaceV5 = Omit<NetworkInterface, "interfaceType" | "macAddress"> & {
  macAddress: string;
};

export type LegacyNetworkDevice =
  | {
      id: string;
      name: string;
      kind: "pc";
      modelId: string;
      ports: LegacyNetworkPort[];
      interfaces: LegacyNetworkInterface[];
      configuration: PcDevice["configuration"];
      rackPlacement?: RackPlacement;
    }
  | {
      id: string;
      name: string;
      kind: "ethernet-switch";
      modelId: string;
      ports: LegacyNetworkPort[];
      interfaces: LegacyNetworkInterface[];
      configuration: EthernetSwitchDevice["configuration"];
      rackPlacement?: RackPlacement;
    };

export interface LegacyProjectDocument {
  format: "netlab-dc-project";
  schemaVersion: 1;
  metadata: ProjectMetadata;
  devices: LegacyNetworkDevice[];
  connections: Array<{
    id: string;
    media: "ethernet";
    endpointA: { deviceId: string; portId: string };
    endpointB: { deviceId: string; portId: string };
  }>;
  presentation: ProjectDocument["presentation"];
  physical: ProjectDocument["physical"];
  simulation: ProjectDocument["simulation"];
}
