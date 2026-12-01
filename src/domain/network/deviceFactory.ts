import type {
  DeviceHardware,
  NetworkDevice,
  NetworkPort,
  NetworkInterface,
  ProjectDocument,
} from "../project/types";
import { deviceModelCatalog, getDeviceModel } from "./deviceCatalog";
import { addHardwareModule } from "./hardwareFactory";
import { generateMacAddress } from "./macAddress";

export type IdGenerator = () => string;

export interface CreateDeviceOptions {
  name?: string;
  idGenerator?: IdGenerator;
}

export function createDeviceFromModel(
  project: ProjectDocument,
  modelId: string,
  options: CreateDeviceOptions = {},
): NetworkDevice {
  const model = getDeviceModel(modelId);
  const idGenerator = options.idGenerator ?? (() => globalThis.crypto.randomUUID());
  const nextId = createProjectIdAllocator(project, idGenerator);
  const usedMacAddresses = new Set(project.devices.flatMap((device) =>
    device.interfaces.flatMap((networkInterface) =>
      networkInterface.macAddress ? [networkInterface.macAddress] : [],
    ),
  ));
  const ordinal = project.devices.filter((device) => device.modelId === modelId).length + 1;
  const name = options.name ?? `${model.name}-${ordinal}`;
  const ports: NetworkPort[] = [];
  const interfaces: NetworkInterface[] = [];

  const addPort = (definition: (typeof model.defaultPorts)[number], moduleInstanceId?: string) => {
    const portId = nextId("port");
    const interfaceId = nextId("interface");
    ports.push({
      id: portId,
      label: definition.label,
      media: definition.media ?? "ethernet",
      connector: definition.connector,
      medium: definition.medium,
      ...(definition.fiberMode ? { fiberMode: definition.fiberMode } : {}),
      ...(definition.fiberStandards ? { fiberStandards: [...definition.fiberStandards] } : {}),
      ...(definition.wavelengthNm ? { wavelengthNm: definition.wavelengthNm } : {}),
      ...(definition.speedMbps !== undefined ? { speedMbps: definition.speedMbps } : {}),
      interfaceId,
      ...(definition.role ? { role: definition.role } : {}),
      ...(moduleInstanceId ? { moduleInstanceId } : {}),
    });
    interfaces.push({
      id: interfaceId,
      name: definition.label,
      physicalPortId: portId,
      interfaceType: definition.media ?? "ethernet",
      macAddress: (definition.media ?? "ethernet") === "ethernet"
        ? generateMacAddress(project.metadata.projectId, interfaceId, usedMacAddresses)
        : null,
      adminEnabled: true,
      ipv4: null,
      ...(moduleInstanceId ? { moduleInstanceId } : {}),
    });
    const macAddress = interfaces[interfaces.length - 1].macAddress;
    if (macAddress) {
      usedMacAddresses.add(macAddress);
    }
  };
  model.defaultPorts.forEach((definition) => addPort(definition));

  const hardware: DeviceHardware = {
    chassisModelId: model.chassisModelId,
    slots: model.expansionSlots.map((definition) => ({
      id: nextId("slot"),
      label: definition.label,
      slotType: definition.slotType,
      compatibleModuleIds: [...definition.compatibleModuleIds],
    })),
    modules: [],
    poweredOn: true,
  };
  const shared = {
    id: nextId("device"),
    name,
    modelId,
    ports,
    interfaces,
    hardware,
  };
  let device: NetworkDevice;
  switch (model.kind) {
    case "pc":
      device = { ...shared, kind: "pc", configuration: { hostname: name } };
      break;
    case "ethernet-switch":
      device = {
        ...shared,
        kind: "ethernet-switch",
        configuration: { hostname: name, switching: { macLearningEnabled: true } },
      };
      break;
    case "router":
      device = { ...shared, kind: "router", configuration: { hostname: name } };
      break;
    case "server":
      device = { ...shared, kind: "server", configuration: { hostname: name } };
      break;
    case "analog-phone":
    case "telephone-socket":
    case "voice-gateway":
    case "console-terminal":
    case "cable-modem":
    case "coax-outlet":
      device = { ...shared, kind: model.kind, configuration: { hostname: name } };
      break;
  }

  let projectWithDevice: ProjectDocument = {
    ...project,
    devices: [...project.devices, device],
  };
  for (const defaultModule of model.defaultModules) {
    const slot = device.hardware.slots.find((candidate) => candidate.label === defaultModule.slotLabel);
    if (!slot) {
      throw new Error(`Default hardware slot "${defaultModule.slotLabel}" is missing from model "${modelId}".`);
    }
    device = addHardwareModule(projectWithDevice, device, slot.id, defaultModule.modelId, idGenerator);
    projectWithDevice = {
      ...projectWithDevice,
      devices: [...project.devices, device],
    };
  }
  return device;
}

export function createProjectIdAllocator(project: ProjectDocument, generator: IdGenerator): (kind: string) => string {
  const usedIds = collectProjectEntityIds(project);
  return (kind) => {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const id = `${kind}-${generator()}`;
      if (!usedIds.has(id)) {
        usedIds.add(id);
        return id;
      }
    }
    throw new Error("Unable to allocate a unique project entity ID after 100 attempts.");
  };
}

export function collectProjectEntityIds(project: ProjectDocument): Set<string> {
  const ids = new Set<string>([project.metadata.projectId]);
  project.devices.forEach((device) => {
    ids.add(device.id);
    device.ports.forEach((port) => ids.add(port.id));
    device.interfaces.forEach((networkInterface) => ids.add(networkInterface.id));
    device.hardware.slots.forEach((slot) => ids.add(slot.id));
    device.hardware.modules.forEach((module) => ids.add(module.id));
  });
  project.connections.forEach((connection) => ids.add(connection.id));
  project.physical.racks.forEach((rack) => ids.add(rack.id));
  return ids;
}

export function getCatalogModelIds(): string[] {
  return deviceModelCatalog.map(({ modelId }) => modelId);
}
