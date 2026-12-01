import { validateProjectDocument } from "../project/projectValidation";
import type {
  ConnectionEndpoint,
  NetworkConnection,
  NetworkDevice,
  ProjectDocument,
} from "../project/types";
import { createProjectIdAllocator, createDeviceFromModel, type IdGenerator } from "../network/deviceFactory";
import {
  explainIncompatibleInterfaces,
  getCableDefinition,
} from "../network/cableCatalog";
import {
  getDefaultEndpointCableType,
  getEndpointCableIncompatibility,
} from "../network/connectionCompatibility";
import { addHardwareModule } from "../network/hardwareFactory";
import { validateIpv4Configuration } from "../network/ipv4";
import { portSupportsAutoMdiX } from "../network/deviceCatalog";

export function createDeviceCommand(
  project: ProjectDocument,
  modelId: string,
  position: { x: number; y: number },
  options: { name?: string; idGenerator?: IdGenerator } = {},
): ProjectDocument {
  const device = createDeviceFromModel(project, modelId, options);
  return validateProjectDocument({
    ...project,
    devices: [...project.devices, device],
    presentation: {
      ...project.presentation,
      devicePositions: { ...project.presentation.devicePositions, [device.id]: position },
    },
  });
}

export function moveDeviceCommand(
  project: ProjectDocument,
  deviceId: string,
  position: { x: number; y: number },
): ProjectDocument {
  requireDevice(project, deviceId);
  if (!Number.isFinite(position.x) || !Number.isFinite(position.y)) {
    throw new Error("Device position must contain finite coordinates.");
  }
  return validateProjectDocument({
    ...project,
    presentation: {
      ...project.presentation,
      devicePositions: { ...project.presentation.devicePositions, [deviceId]: position },
    },
  });
}

export function renameDeviceCommand(project: ProjectDocument, deviceId: string, name: string): ProjectDocument {
  const device = requireDevice(project, deviceId);
  const normalizedName = name.trim();
  if (normalizedName.length === 0 || normalizedName.length > 80) {
    throw new Error("Device name must contain between 1 and 80 characters.");
  }
  const hostname = device.configuration.hostname === device.name ? { hostname: normalizedName } : {};
  const renamed: NetworkDevice = device.kind === "ethernet-switch"
    ? {
        ...device,
        name: normalizedName,
        configuration: { ...device.configuration, ...hostname },
      }
    : {
        ...device,
        name: normalizedName,
        configuration: { ...device.configuration, ...hostname },
      };
  return validateProjectDocument({
    ...project,
    devices: project.devices.map((candidate) => candidate.id === deviceId ? renamed : candidate),
  });
}

export function deleteDeviceCommand(
  project: ProjectDocument,
  deviceId: string,
  removeConnections = false,
): ProjectDocument {
  requireDevice(project, deviceId);
  const affected = project.connections.filter((connection) =>
    connection.endpointA.deviceId === deviceId || connection.endpointB.deviceId === deviceId,
  );
  if (affected.length > 0 && !removeConnections) {
    throw new Error(`Device "${deviceId}" has ${affected.length} connection(s); confirm removal of those connections.`);
  }
  const { [deviceId]: _position, ...devicePositions } = project.presentation.devicePositions;
  return validateProjectDocument({
    ...project,
    devices: project.devices.filter((device) => device.id !== deviceId),
    connections: removeConnections
      ? project.connections.filter((connection) =>
          connection.endpointA.deviceId !== deviceId && connection.endpointB.deviceId !== deviceId,
        )
      : project.connections,
    presentation: { ...project.presentation, devicePositions },
  });
}

export function installModuleCommand(
  project: ProjectDocument,
  deviceId: string,
  slotId: string,
  moduleModelId: string,
  idGenerator?: IdGenerator,
): ProjectDocument {
  const device = requireDevice(project, deviceId);
  requireDevicePoweredOff(device, "install a hardware module");
  const updatedDevice = addHardwareModule(project, device, slotId, moduleModelId, idGenerator);
  return validateProjectDocument({
    ...project,
    devices: replaceDevice(project, updatedDevice),
  });
}

export function removeModuleCommand(
  project: ProjectDocument,
  deviceId: string,
  moduleInstanceId: string,
): ProjectDocument {
  const device = requireDevice(project, deviceId);
  requireDevicePoweredOff(device, "remove a hardware module");
  const module = device.hardware.modules.find((candidate) => candidate.id === moduleInstanceId);
  if (!module) {
    throw new Error(`Module "${moduleInstanceId}" does not exist on device "${deviceId}".`);
  }
  const moduleInterfaces = device.interfaces.filter((networkInterface) =>
    networkInterface.moduleInstanceId === moduleInstanceId,
  );
  const interfaceIds = new Set(moduleInterfaces.map((networkInterface) => networkInterface.id));
  const connections = project.connections.filter((connection) =>
    (connection.endpointA.deviceId === deviceId && interfaceIds.has(connection.endpointA.interfaceId)) ||
    (connection.endpointB.deviceId === deviceId && interfaceIds.has(connection.endpointB.interfaceId)),
  );
  if (connections.length > 0) {
    throw new Error(`Module "${module.modelId}" has connected interfaces; remove its cables before uninstalling.`);
  }
  const modulePorts = device.ports.filter((port) => port.moduleInstanceId === moduleInstanceId);
  const portById = new Map(modulePorts.map((port) => [port.id, port]));
  const configured = moduleInterfaces.find((networkInterface) => {
    const port = portById.get(networkInterface.physicalPortId);
    return networkInterface.ipv4 !== null ||
      !networkInterface.adminEnabled ||
      (port !== undefined && networkInterface.name !== port.label);
  });
  if (configured) {
    throw new Error(`Interface "${configured.name}" has configuration that must be cleared before uninstalling the module.`);
  }

  const updatedDevice: NetworkDevice = {
    ...device,
    ports: device.ports.filter((port) => port.moduleInstanceId !== moduleInstanceId),
    interfaces: device.interfaces.filter((networkInterface) =>
      networkInterface.moduleInstanceId !== moduleInstanceId,
    ),
    hardware: {
      ...device.hardware,
      modules: device.hardware.modules.filter((candidate) => candidate.id !== moduleInstanceId),
    },
  };
  return validateProjectDocument({
    ...project,
    devices: replaceDevice(project, updatedDevice),
  });
}

export function setDevicePowerCommand(
  project: ProjectDocument,
  deviceId: string,
  poweredOn: boolean,
): ProjectDocument {
  const device = requireDevice(project, deviceId);
  if (device.hardware.poweredOn === poweredOn) {
    return project;
  }
  const updatedDevice: NetworkDevice = {
    ...device,
    hardware: { ...device.hardware, poweredOn },
  };
  return validateProjectDocument({
    ...project,
    devices: replaceDevice(project, updatedDevice),
  });
}

export function setInterfaceAdminStateCommand(
  project: ProjectDocument,
  deviceId: string,
  interfaceId: string,
  enabled: boolean,
): ProjectDocument {
  const device = requireDevice(project, deviceId);
  const networkInterface = device.interfaces.find((candidate) => candidate.id === interfaceId);
  if (!networkInterface) {
    throw new Error(`Interface "${interfaceId}" does not exist on device "${deviceId}".`);
  }
  if (networkInterface.adminEnabled === enabled) {
    return project;
  }
  const updatedDevice: NetworkDevice = {
    ...device,
    interfaces: device.interfaces.map((candidate) =>
      candidate.id === interfaceId
        ? { ...candidate, adminEnabled: enabled }
        : candidate,
    ),
  };
  return validateProjectDocument({
    ...project,
    devices: replaceDevice(project, updatedDevice),
  });
}

export function setInterfaceIpv4Command(
  project: ProjectDocument,
  deviceId: string,
  interfaceId: string,
  ipv4: NetworkDevice["interfaces"][number]["ipv4"],
): ProjectDocument {
  const device = requireDevice(project, deviceId);
  const networkInterface = device.interfaces.find((candidate) => candidate.id === interfaceId);
  if (!networkInterface) {
    throw new Error(`Interface "${interfaceId}" does not exist on device "${deviceId}".`);
  }
  if (networkInterface.interfaceType !== "ethernet") {
    throw new Error(`IPv4 configuration is not supported on ${networkInterface.interfaceType} interfaces.`);
  }
  if (ipv4) {
    const issue = validateIpv4Configuration(ipv4);
    if (issue) {
      throw new Error(issue);
    }
  }
  if (JSON.stringify(networkInterface.ipv4) === JSON.stringify(ipv4)) {
    return project;
  }
  const updatedDevice: NetworkDevice = {
    ...device,
    interfaces: device.interfaces.map((candidate) =>
      candidate.id === interfaceId
        ? { ...candidate, ipv4, ipv4Mode: "static" }
        : candidate,
    ),
  };
  return validateProjectDocument({
    ...project,
    devices: replaceDevice(project, updatedDevice),
  });
}

export function setInterfaceIpv4ModeCommand(
  project: ProjectDocument,
  deviceId: string,
  interfaceId: string,
  ipv4Mode: "static" | "dhcp",
): ProjectDocument {
  const device = requireDevice(project, deviceId);
  const networkInterface = device.interfaces.find((candidate) => candidate.id === interfaceId);
  if (!networkInterface) {
    throw new Error(`Interface "${interfaceId}" does not exist on device "${deviceId}".`);
  }
  if (networkInterface.interfaceType !== "ethernet") {
    throw new Error(`IPv4 configuration is not supported on ${networkInterface.interfaceType} interfaces.`);
  }
  const ipv4 = ipv4Mode === "dhcp" ? null : networkInterface.ipv4;
  if (networkInterface.ipv4Mode === ipv4Mode && networkInterface.ipv4 === ipv4) {
    return project;
  }
  const updatedDevice: NetworkDevice = {
    ...device,
    interfaces: device.interfaces.map((candidate) =>
      candidate.id === interfaceId
        ? { ...candidate, ipv4Mode, ipv4 }
        : candidate,
    ),
  };
  return validateProjectDocument({
    ...project,
    devices: replaceDevice(project, updatedDevice),
  });
}

export function setSimulationDisplayRateCommand(
  project: ProjectDocument,
  realtimeDisplayRate: number,
): ProjectDocument {
  if (!Number.isFinite(realtimeDisplayRate) || realtimeDisplayRate <= 0 || realtimeDisplayRate > 100) {
    throw new Error("Simulation display rate must be greater than 0 and no more than 100 events per second.");
  }
  if (project.simulation.realtimeDisplayRate === realtimeDisplayRate) {
    return project;
  }
  return validateProjectDocument({
    ...project,
    simulation: { ...project.simulation, realtimeDisplayRate },
  });
}

export function createConnectionCommand(
  project: ProjectDocument,
  endpointA: ConnectionEndpoint,
  endpointB: ConnectionEndpoint,
  idGenerator: IdGenerator = () => globalThis.crypto.randomUUID(),
  options: { cableTypeId?: string; lengthMeters?: number } = {},
): ProjectDocument {
  if (endpointA.deviceId === endpointB.deviceId) {
    throw new Error("A connection must join two different devices.");
  }
  const first = resolveInterface(project, endpointA);
  const second = resolveInterface(project, endpointB);
  if (!first.networkInterface.adminEnabled || !second.networkInterface.adminEnabled) {
    throw new Error("Administratively disabled interfaces cannot be connected.");
  }
  const cableTypeId = options.cableTypeId ?? getDefaultEndpointCableType(
    first.port,
    second.port,
  );
  if (!cableTypeId) {
    throw new Error(`Incompatible interfaces: ${explainIncompatibleInterfaces(first.port, second.port)}`);
  }
  const cable = getCableDefinition(cableTypeId);
  const incompatibility = getEndpointCableIncompatibility(
    cable,
    first.port,
    second.port,
    options.lengthMeters,
    {
      first: portSupportsAutoMdiX(first.device, first.port),
      second: portSupportsAutoMdiX(second.device, second.port),
    },
  );
  if (incompatibility) {
    throw new Error(`Incompatible cable or interfaces: ${incompatibility}`);
  }
  const endpointKeys = new Set([
    `${endpointA.deviceId}/${endpointA.interfaceId}`,
    `${endpointB.deviceId}/${endpointB.interfaceId}`,
  ]);
  if (project.connections.some((connection) =>
    endpointKeys.has(`${connection.endpointA.deviceId}/${connection.endpointA.interfaceId}`) ||
    endpointKeys.has(`${connection.endpointB.deviceId}/${connection.endpointB.interfaceId}`),
  )) {
    throw new Error("An interface is already connected.");
  }
  const id = createProjectIdAllocator(project, idGenerator)("connection");
  const connection: NetworkConnection = {
    id,
    media: first.port.media,
    medium: cable.medium,
    cableTypeId,
    ...(options.lengthMeters !== undefined ? { lengthMeters: options.lengthMeters } : {}),
    ...(first.port.role === "dce"
      ? { dceEndpoint: "endpointA" as const }
      : second.port.role === "dce"
        ? { dceEndpoint: "endpointB" as const }
        : {}),
    endpointA,
    endpointB,
  };
  return validateProjectDocument({ ...project, connections: [...project.connections, connection] });
}

export function createAutomaticConnectionCommand(
  project: ProjectDocument,
  firstDeviceId: string,
  secondDeviceId: string,
  idGenerator: IdGenerator = () => globalThis.crypto.randomUUID(),
  lengthMeters = 2,
): ProjectDocument {
  const firstDevice = requireDevice(project, firstDeviceId);
  const secondDevice = requireDevice(project, secondDeviceId);
  if (firstDevice.id === secondDevice.id) {
    throw new Error("An automatic connection must join two different devices.");
  }

  const occupiedEndpoints = new Set(project.connections.flatMap((connection) => [
    `${connection.endpointA.deviceId}/${connection.endpointA.interfaceId}`,
    `${connection.endpointB.deviceId}/${connection.endpointB.interfaceId}`,
  ]));
  const candidates: Array<{
    firstInterfaceId: string;
    secondInterfaceId: string;
    cableTypeId: string;
    score: number;
  }> = [];

  for (const firstInterface of firstDevice.interfaces) {
    const firstPort = firstDevice.ports.find((port) => port.id === firstInterface.physicalPortId);
    if (!firstPort || !firstInterface.adminEnabled ||
        occupiedEndpoints.has(`${firstDevice.id}/${firstInterface.id}`)) {
      continue;
    }
    for (const secondInterface of secondDevice.interfaces) {
      const secondPort = secondDevice.ports.find((port) => port.id === secondInterface.physicalPortId);
      if (!secondPort || !secondInterface.adminEnabled ||
          occupiedEndpoints.has(`${secondDevice.id}/${secondInterface.id}`)) {
        continue;
      }
      const cableTypeId = getDefaultEndpointCableType(
        firstPort,
        secondPort,
      );
      if (!cableTypeId) {
        continue;
      }
      const cable = getCableDefinition(cableTypeId);
      if (getEndpointCableIncompatibility(
        cable,
        firstPort,
        secondPort,
        lengthMeters,
        {
          first: portSupportsAutoMdiX(firstDevice, firstPort),
          second: portSupportsAutoMdiX(secondDevice, secondPort),
        },
      )) {
        continue;
      }
      const ethernetRank = firstPort.media === "ethernet" && secondPort.media === "ethernet" ? 0 : 1;
      const preferredCopperRank = cable.category === "ethernet-copper" ? 0 : 1;
      const speedRank = -Math.min(firstPort.speedMbps ?? 0, secondPort.speedMbps ?? 0);
      candidates.push({
        firstInterfaceId: firstInterface.id,
        secondInterfaceId: secondInterface.id,
        cableTypeId,
        score: ethernetRank * 1_000_000 + preferredCopperRank * 100_000 + speedRank,
      });
    }
  }

  candidates.sort((first, second) => first.score - second.score);
  const selected = candidates[0];
  if (!selected) {
    throw new Error(`No compatible, available interface pair was found between "${firstDevice.name}" and "${secondDevice.name}".`);
  }
  return createConnectionCommand(
    project,
    { deviceId: firstDevice.id, interfaceId: selected.firstInterfaceId },
    { deviceId: secondDevice.id, interfaceId: selected.secondInterfaceId },
    idGenerator,
    { cableTypeId: selected.cableTypeId, lengthMeters },
  );
}

export function deleteConnectionCommand(project: ProjectDocument, connectionId: string): ProjectDocument {
  if (!project.connections.some((connection) => connection.id === connectionId)) {
    throw new Error(`Connection "${connectionId}" does not exist.`);
  }
  return validateProjectDocument({
    ...project,
    connections: project.connections.filter((connection) => connection.id !== connectionId),
  });
}

function requireDevice(project: ProjectDocument, deviceId: string): NetworkDevice {
  const device = project.devices.find((candidate) => candidate.id === deviceId);
  if (!device) {
    throw new Error(`Device "${deviceId}" does not exist.`);
  }
  return device;
}

function requireDevicePoweredOff(device: NetworkDevice, action: string): void {
  if (device.hardware.poweredOn) {
    throw new Error(`Power off device "${device.id}" before you ${action}.`);
  }
}

function replaceDevice(project: ProjectDocument, updatedDevice: NetworkDevice): NetworkDevice[] {
  return project.devices.map((device) => device.id === updatedDevice.id ? updatedDevice : device);
}

function resolveInterface(project: ProjectDocument, endpoint: ConnectionEndpoint) {
  const device = requireDevice(project, endpoint.deviceId);
  const networkInterface = device.interfaces.find((candidate) => candidate.id === endpoint.interfaceId);
  if (!networkInterface) {
    throw new Error(`Interface "${endpoint.interfaceId}" does not exist on device "${device.id}".`);
  }
  const port = device.ports.find((candidate) => candidate.id === networkInterface.physicalPortId);
  if (!port) {
    throw new Error(`Interface "${networkInterface.id}" has no physical port.`);
  }
  return { device, networkInterface, port };
}
