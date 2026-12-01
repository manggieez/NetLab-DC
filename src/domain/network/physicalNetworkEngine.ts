import type {
  ConnectionEndpoint,
  NetworkConnection,
  NetworkDevice,
  NetworkInterface,
  NetworkPort,
  ProjectDocument,
} from "../project/types";
import { findCableDefinition } from "./cableCatalog";
import { getEndpointCableIncompatibility } from "./connectionCompatibility";
import {
  getDeviceModel,
  getHardwareModule,
  isHardwareModuleCompatibleWithSlot,
  portSupportsAutoMdiX,
  type DevicePortDefinition,
} from "./deviceCatalog";

export type PhysicalLinkState = "connected" | "disconnected" | "negotiating" | "failed" | "unknown";
export type InterfaceOperationalState = "up" | "down" | "unknown";
export type InterfaceAvailability = "available" | "unavailable";
export type LinkNegotiationState = "fixed-profile" | "auto-mdi-x" | "not-modeled";

export interface PhysicalEndpointState {
  deviceId: string;
  interfaceId: string;
  available: boolean;
  poweredOn: boolean | null;
  administrative: "enabled" | "disabled" | "unknown";
  issue: string | null;
}

export interface PhysicalConnectionState {
  connectionId: string;
  endpointA: PhysicalEndpointState;
  endpointB: PhysicalEndpointState;
  physicalLinkState: PhysicalLinkState;
  operationalState: InterfaceOperationalState;
  negotiation: LinkNegotiationState;
  compatibilityIssue: string | null;
  issues: string[];
}

export interface NetworkInterfaceState {
  deviceId: string;
  interfaceId: string;
  availability: InterfaceAvailability;
  administrative: "enabled" | "disabled";
  operational: InterfaceOperationalState;
  physicalLink: PhysicalLinkState;
  connectionId: string | null;
  issues: string[];
}

export interface PhysicalNetworkSnapshot {
  interfaces: ReadonlyMap<string, NetworkInterfaceState>;
  connections: ReadonlyMap<string, PhysicalConnectionState>;
}

interface ResolvedEndpoint {
  device: NetworkDevice | null;
  networkInterface: NetworkInterface | null;
  port: NetworkPort | null;
  physical: PhysicalEndpointState;
}

interface DeviceIndexes {
  devices: Map<string, NetworkDevice>;
  interfacesByDevice: Map<string, Map<string, NetworkInterface>>;
  portsByDevice: Map<string, Map<string, NetworkPort>>;
  interfaceOwners: Map<string, { device: NetworkDevice; networkInterface: NetworkInterface }>;
}

export const EMPTY_PHYSICAL_NETWORK_SNAPSHOT: PhysicalNetworkSnapshot = {
  interfaces: new Map(),
  connections: new Map(),
};

function portMatchesDefinition(
  port: NetworkPort,
  definition: DevicePortDefinition,
  includeLabel: boolean,
): boolean {
  return (!includeLabel || port.label === definition.label) &&
    port.media === (definition.media ?? "ethernet") &&
    port.connector === definition.connector &&
    port.medium === definition.medium &&
    port.speedMbps === definition.speedMbps &&
    port.role === definition.role &&
    port.fiberMode === definition.fiberMode &&
    (port.wavelengthNm === undefined || port.wavelengthNm === definition.wavelengthNm) &&
    (port.fiberStandards === undefined ||
      port.fiberStandards.join("|") === definition.fiberStandards?.join("|"));
}

function getHardwareIssue(
  device: NetworkDevice,
  networkInterface: NetworkInterface,
  port: NetworkPort | null,
): string | null {
  if (!port) {
    return `Interface "${networkInterface.id}" has no physical port.`;
  }
  if (
    port.interfaceId !== networkInterface.id ||
    networkInterface.physicalPortId !== port.id ||
    networkInterface.interfaceType !== port.media ||
    networkInterface.moduleInstanceId !== port.moduleInstanceId
  ) {
    return `Interface "${networkInterface.id}" has inconsistent port references.`;
  }

  if (port.moduleInstanceId) {
    const module = device.hardware.modules.find((candidate) => candidate.id === port.moduleInstanceId);
    if (!module) {
      return `Required hardware module for interface "${networkInterface.id}" is missing.`;
    }
    const slot = device.hardware.slots.find((candidate) => candidate.id === module.slotId);
    if (!slot) {
      return `Required hardware slot for interface "${networkInterface.id}" is missing.`;
    }
    let definition;
    try {
      definition = getHardwareModule(module.modelId);
    } catch (error) {
      if (error instanceof Error) {
        return error.message;
      }
      throw error;
    }
    if (!isHardwareModuleCompatibleWithSlot(definition, slot)) {
      return `Module "${module.modelId}" is incompatible with slot "${slot.label}".`;
    }
    const modulePorts = device.ports.filter((candidate) => candidate.moduleInstanceId === module.id);
    const portIndex = modulePorts.findIndex((candidate) => candidate.id === port.id);
    if (!definition.ports[portIndex] || !portMatchesDefinition(port, definition.ports[portIndex], false)) {
      return `Physical port for interface "${networkInterface.id}" does not match installed hardware.`;
    }
    return null;
  }

  let model;
  try {
    model = getDeviceModel(device.modelId);
  } catch (error) {
    if (error instanceof Error) {
      return error.message;
    }
    throw error;
  }
  const builtInPorts = device.ports.filter((candidate) => !candidate.moduleInstanceId);
  const portIndex = builtInPorts.findIndex((candidate) => candidate.id === port.id);
  const definition = model.defaultPorts[portIndex];
  if (!definition || !portMatchesDefinition(port, definition, true)) {
    return `Physical port for interface "${networkInterface.id}" does not match the device model.`;
  }
  return null;
}

function createDeviceIndexes(project: ProjectDocument): DeviceIndexes {
  const indexes: DeviceIndexes = {
    devices: new Map(),
    interfacesByDevice: new Map(),
    portsByDevice: new Map(),
    interfaceOwners: new Map(),
  };
  for (const device of project.devices) {
    indexes.devices.set(device.id, device);
    indexes.interfacesByDevice.set(
      device.id,
      new Map(device.interfaces.map((networkInterface) => [networkInterface.id, networkInterface])),
    );
    indexes.portsByDevice.set(
      device.id,
      new Map(device.ports.map((port) => [port.id, port])),
    );
    for (const networkInterface of device.interfaces) {
      indexes.interfaceOwners.set(networkInterface.id, { device, networkInterface });
    }
  }
  return indexes;
}

function resolveEndpoint(indexes: DeviceIndexes, endpoint: ConnectionEndpoint): ResolvedEndpoint {
  const device = indexes.devices.get(endpoint.deviceId) ?? null;
  const networkInterface = indexes.interfacesByDevice.get(endpoint.deviceId)?.get(endpoint.interfaceId) ?? null;
  const port = device && networkInterface
    ? indexes.portsByDevice.get(device.id)?.get(networkInterface.physicalPortId) ?? null
    : null;
  const issue = !device
    ? `Device "${endpoint.deviceId}" is missing.`
    : !networkInterface
      ? `Interface "${endpoint.interfaceId}" is missing from device "${device.id}".`
      : getHardwareIssue(device, networkInterface, port);

  return {
    device,
    networkInterface,
    port,
    physical: {
      deviceId: endpoint.deviceId,
      interfaceId: endpoint.interfaceId,
      available: issue === null,
      poweredOn: device?.hardware.poweredOn ?? null,
      administrative: networkInterface
        ? networkInterface.adminEnabled ? "enabled" : "disabled"
        : "unknown",
      issue,
    },
  };
}

function getDeviceNetworkSignature(device: NetworkDevice): string {
  return JSON.stringify({
    kind: device.kind,
    modelId: device.modelId,
    poweredOn: device.hardware.poweredOn,
    slots: device.hardware.slots,
    modules: device.hardware.modules,
    ports: device.ports.map((port) => ({
      id: port.id,
      interfaceId: port.interfaceId,
      moduleInstanceId: port.moduleInstanceId,
      media: port.media,
      connector: port.connector,
      medium: port.medium,
      fiberMode: port.fiberMode,
      fiberStandards: port.fiberStandards,
      wavelengthNm: port.wavelengthNm,
      speedMbps: port.speedMbps,
      role: port.role,
    })),
    interfaces: device.interfaces.map((networkInterface) => ({
      id: networkInterface.id,
      physicalPortId: networkInterface.physicalPortId,
      interfaceType: networkInterface.interfaceType,
      adminEnabled: networkInterface.adminEnabled,
      moduleInstanceId: networkInterface.moduleInstanceId,
    })),
  });
}

function addDeviceConnections(
  connections: readonly NetworkConnection[],
  deviceId: string,
  affectedConnectionIds: Set<string>,
): void {
  for (const connection of connections) {
    if (
      connection.endpointA.deviceId === deviceId ||
      connection.endpointB.deviceId === deviceId
    ) {
      affectedConnectionIds.add(connection.id);
    }
  }
}

function createConnectionState(
  indexes: DeviceIndexes,
  connection: NetworkConnection,
): PhysicalConnectionState {
  const endpointA = resolveEndpoint(indexes, connection.endpointA);
  const endpointB = resolveEndpoint(indexes, connection.endpointB);
  const issues: string[] = [];

  for (const endpoint of [endpointA, endpointB]) {
    if (endpoint.physical.issue) {
      issues.push(endpoint.physical.issue);
    }
    if (endpoint.physical.poweredOn === false) {
      issues.push(`Device "${endpoint.physical.deviceId}" is powered off.`);
    }
    if (endpoint.physical.administrative === "disabled") {
      issues.push(`Interface "${endpoint.physical.interfaceId}" is administratively disabled.`);
    }
  }

  const cable = findCableDefinition(connection.cableTypeId);
  let compatibilityIssue: string | null = null;
  if (!cable) {
    compatibilityIssue = `Unknown cable type "${connection.cableTypeId}".`;
  } else if (connection.medium !== cable.medium) {
    compatibilityIssue = `Cable medium "${connection.medium}" does not match "${cable.medium}".`;
  } else if (
    !endpointA.port ||
    !endpointB.port ||
    !endpointA.networkInterface ||
    !endpointB.networkInterface
  ) {
    compatibilityIssue = "Both cable endpoints must reference an existing physical interface.";
  } else if (connection.media !== endpointA.port.media) {
    compatibilityIssue = "Connection protocol does not match its source interface.";
  } else {
    compatibilityIssue = getEndpointCableIncompatibility(
      cable,
      endpointA.port,
      endpointB.port,
      connection.lengthMeters,
      endpointA.device && endpointB.device
        ? {
            first: portSupportsAutoMdiX(endpointA.device, endpointA.port),
            second: portSupportsAutoMdiX(endpointB.device, endpointB.port),
          }
        : undefined,
    );
  }
  if (compatibilityIssue) {
    issues.push(compatibilityIssue);
  }

  const physicalLinkState: PhysicalLinkState = issues.length === 0 ? "connected" : "failed";
  const isEthernetLink = endpointA.port?.media === "ethernet" &&
    endpointB.port?.media === "ethernet" &&
    connection.media === "ethernet";
  const usesAutoMdiX = isEthernetLink &&
    cable?.category === "ethernet-copper" &&
    endpointA.device !== null &&
    endpointB.device !== null &&
    endpointA.port !== null &&
    endpointB.port !== null &&
    portSupportsAutoMdiX(endpointA.device, endpointA.port) &&
    portSupportsAutoMdiX(endpointB.device, endpointB.port);
  return {
    connectionId: connection.id,
    endpointA: endpointA.physical,
    endpointB: endpointB.physical,
    physicalLinkState,
    operationalState: physicalLinkState === "failed"
      ? "down"
      : isEthernetLink ? "up" : "unknown",
    negotiation: usesAutoMdiX ? "auto-mdi-x" : isEthernetLink ? "fixed-profile" : "not-modeled",
    compatibilityIssue,
    issues,
  };
}

function createInterfaceState(
  device: NetworkDevice,
  networkInterface: NetworkInterface,
  connection: PhysicalConnectionState | undefined,
): NetworkInterfaceState {
  const port = device.ports.find((candidate) => candidate.id === networkInterface.physicalPortId) ?? null;
  const issue = getHardwareIssue(device, networkInterface, port);
  const availability: InterfaceAvailability = issue ? "unavailable" : "available";
  const physicalLink = connection?.physicalLinkState ?? "disconnected";
  const operational: InterfaceOperationalState = availability === "unavailable" ||
    !device.hardware.poweredOn ||
    !networkInterface.adminEnabled ||
    physicalLink === "disconnected" ||
    physicalLink === "failed"
    ? "down"
    : connection?.operationalState ?? "unknown";

  return {
    deviceId: device.id,
    interfaceId: networkInterface.id,
    availability,
    administrative: networkInterface.adminEnabled ? "enabled" : "disabled",
    operational,
    physicalLink,
    connectionId: connection?.connectionId ?? null,
    issues: [
      ...(issue ? [issue] : []),
      ...(connection?.issues ?? []),
    ],
  };
}

function getEndpointInterfaceIds(state: PhysicalConnectionState): string[] {
  return [state.endpointA.interfaceId, state.endpointB.interfaceId];
}

export class PhysicalNetworkEngine {
  private project: ProjectDocument | null = null;
  private snapshot: PhysicalNetworkSnapshot = EMPTY_PHYSICAL_NETWORK_SNAPSHOT;
  private deviceSignatures = new Map<string, string>();
  private deviceIndexes: DeviceIndexes | null = null;

  update(project: ProjectDocument): PhysicalNetworkSnapshot {
    if (this.project === project) {
      return this.snapshot;
    }

    const nextDevices = new Map(project.devices.map((device) => [device.id, device]));
    const forceRebuild = this.project === null ||
      this.project.metadata.projectId !== project.metadata.projectId;
    const nextSignatures = forceRebuild
      ? new Map<string, string>()
      : new Map(this.deviceSignatures);
    const changedDeviceIds = new Set<string>();
    const changedDeviceObjects = new Set<string>();
    const previousChangedDevices = new Map<string, NetworkDevice>();
    const previousDevices = this.deviceIndexes?.devices ?? new Map<string, NetworkDevice>();
    for (const deviceId of new Set([...previousDevices.keys(), ...nextDevices.keys()])) {
      const previousDevice = previousDevices.get(deviceId);
      const nextDevice = nextDevices.get(deviceId);
      if (previousDevice !== nextDevice) {
        changedDeviceObjects.add(deviceId);
        if (previousDevice) {
          previousChangedDevices.set(deviceId, previousDevice);
        }
      }
      if (!nextDevice) {
        nextSignatures.delete(deviceId);
        changedDeviceIds.add(deviceId);
      } else if (forceRebuild || previousDevice !== nextDevice) {
        const signature = getDeviceNetworkSignature(nextDevice);
        nextSignatures.set(deviceId, signature);
        if (forceRebuild || this.deviceSignatures.get(deviceId) !== signature) {
          changedDeviceIds.add(deviceId);
        }
      }
    }
    if (forceRebuild) {
      this.deviceIndexes = createDeviceIndexes(project);
    } else if (this.deviceIndexes) {
      for (const deviceId of changedDeviceObjects) {
        previousChangedDevices.get(deviceId)?.interfaces.forEach((networkInterface) =>
          this.deviceIndexes?.interfaceOwners.delete(networkInterface.id),
        );
        const device = nextDevices.get(deviceId);
        if (device) {
          this.deviceIndexes.devices.set(deviceId, device);
          this.deviceIndexes.interfacesByDevice.set(
            deviceId,
            new Map(device.interfaces.map((networkInterface) => [networkInterface.id, networkInterface])),
          );
          this.deviceIndexes.portsByDevice.set(
            deviceId,
            new Map(device.ports.map((port) => [port.id, port])),
          );
          for (const networkInterface of device.interfaces) {
            this.deviceIndexes.interfaceOwners.set(networkInterface.id, { device, networkInterface });
          }
        } else {
          this.deviceIndexes.devices.delete(deviceId);
          this.deviceIndexes.interfacesByDevice.delete(deviceId);
          this.deviceIndexes.portsByDevice.delete(deviceId);
        }
      }
    }

    const previousConnections = new Map((this.project?.connections ?? []).map((connection) => [connection.id, connection]));
    const nextConnections = new Map(project.connections.map((connection) => [connection.id, connection]));
    const affectedConnectionIds = new Set<string>();
    for (const connectionId of new Set([...previousConnections.keys(), ...nextConnections.keys()])) {
      if (forceRebuild || previousConnections.get(connectionId) !== nextConnections.get(connectionId)) {
        affectedConnectionIds.add(connectionId);
      }
    }
    for (const deviceId of changedDeviceIds) {
      addDeviceConnections(this.project?.connections ?? [], deviceId, affectedConnectionIds);
      addDeviceConnections(project.connections, deviceId, affectedConnectionIds);
    }

    if (!forceRebuild && changedDeviceIds.size === 0 && affectedConnectionIds.size === 0) {
      this.project = project;
      return this.snapshot;
    }

    const nextInterfaceStates = forceRebuild
      ? new Map<string, NetworkInterfaceState>()
      : new Map(this.snapshot.interfaces);
    const affectedInterfaceIds = new Set<string>();
    for (const deviceId of changedDeviceIds) {
      const previousDevice = previousChangedDevices.get(deviceId);
      const nextDevice = nextDevices.get(deviceId);
      previousDevice?.interfaces.forEach((networkInterface) => {
        nextInterfaceStates.delete(networkInterface.id);
        affectedInterfaceIds.add(networkInterface.id);
      });
      nextDevice?.interfaces.forEach((networkInterface) => affectedInterfaceIds.add(networkInterface.id));
    }

    const nextConnectionStates = forceRebuild
      ? new Map<string, PhysicalConnectionState>()
      : new Map(this.snapshot.connections);
    const indexes = this.deviceIndexes;
    if (!indexes) {
      throw new Error("Physical network device indexes were not initialized.");
    }
    if (!forceRebuild) {
      for (const connectionId of affectedConnectionIds) {
        const previousState = nextConnectionStates.get(connectionId);
        if (previousState) {
          getEndpointInterfaceIds(previousState).forEach((interfaceId) => affectedInterfaceIds.add(interfaceId));
          nextConnectionStates.delete(connectionId);
        }
        const connection = nextConnections.get(connectionId);
        if (connection) {
          const state = createConnectionState(indexes, connection);
          nextConnectionStates.set(connectionId, state);
          getEndpointInterfaceIds(state).forEach((interfaceId) => affectedInterfaceIds.add(interfaceId));
        }
      }
    }

    const interfaceToConnection = new Map<string, PhysicalConnectionState>();
    for (const connectionId of affectedConnectionIds) {
      const state = nextConnectionStates.get(connectionId);
      if (state) {
        for (const interfaceId of getEndpointInterfaceIds(state)) {
          interfaceToConnection.set(interfaceId, state);
        }
      }
    }
    if (!forceRebuild) {
      for (const interfaceId of affectedInterfaceIds) {
        const owner = indexes.interfaceOwners.get(interfaceId);
        const device = owner?.device;
        const networkInterface = owner?.networkInterface;
        if (device && networkInterface) {
          nextInterfaceStates.set(
            interfaceId,
            createInterfaceState(device, networkInterface, interfaceToConnection.get(interfaceId)),
          );
        } else {
          nextInterfaceStates.delete(interfaceId);
        }
      }
    }

    if (forceRebuild) {
      const connections = new Map<string, PhysicalConnectionState>();
      const connectionByInterface = new Map<string, PhysicalConnectionState>();
      for (const connection of project.connections) {
        const state = createConnectionState(indexes, connection);
        connections.set(connection.id, state);
        connectionByInterface.set(state.endpointA.interfaceId, state);
        connectionByInterface.set(state.endpointB.interfaceId, state);
      }
      for (const device of project.devices) {
        for (const networkInterface of device.interfaces) {
          nextInterfaceStates.set(
            networkInterface.id,
            createInterfaceState(device, networkInterface, connectionByInterface.get(networkInterface.id)),
          );
        }
      }
      this.snapshot = { interfaces: nextInterfaceStates, connections };
    } else {
      this.snapshot = {
        interfaces: nextInterfaceStates,
        connections: nextConnectionStates,
      };
    }

    this.project = project;
    this.deviceSignatures = nextSignatures;
    return this.snapshot;
  }

  reset(): void {
    this.project = null;
    this.snapshot = EMPTY_PHYSICAL_NETWORK_SNAPSHOT;
    this.deviceSignatures.clear();
    this.deviceIndexes = null;
  }
}

export function evaluatePhysicalNetwork(project: ProjectDocument): PhysicalNetworkSnapshot {
  return new PhysicalNetworkEngine().update(project);
}
