import {
  deviceModelCatalog,
  getHardwareModule,
  isHardwareModuleCompatibleWithSlot,
} from "../network/deviceCatalog";
import type {
  HardwareSlot,
  LegacyProjectDocument,
  NetworkDevice,
  NetworkInterface,
  NetworkPort,
  ProjectDocument,
  ProjectDocumentV2,
  ProjectDocumentV3,
  ProjectDocumentV4,
  ProjectDocumentV5,
  ProjectDocumentV6,
} from "./types";
import { getDefaultEndpointCableType } from "../network/connectionCompatibility";
import { generateMacAddress } from "../network/macAddress";

const compatibleSfpModules = [
  "sfp-1g-fiber-single",
  "sfp-1g-copper-single",
  "sfp-1g-copper-dual",
];

export function migrateV1ToV2(project: LegacyProjectDocument): ProjectDocumentV2 {
  const usedIds = new Set<string>();
  for (const device of project.devices) {
    usedIds.add(device.id);
    device.ports.forEach((port) => usedIds.add(port.id));
    device.interfaces.forEach((networkInterface) => usedIds.add(networkInterface.id));
  }
  project.connections.forEach((connection) => usedIds.add(connection.id));
  project.physical.racks.forEach((rack) => usedIds.add(rack.id));

  const devices = project.devices.map((device) => {
    const hasExpansionSlot = device.kind !== "pc";
    const slotId = hasExpansionSlot ? allocateStableId(`slot-${device.id}-sfp-1`, usedIds) : null;
    const migratedBase = {
      id: device.id,
      name: device.name,
      modelId: device.modelId,
      ports: device.ports.map((port) => ({
        ...port,
        connector: "rj45" as const,
        medium: "copper" as const,
      })),
      interfaces: device.interfaces,
      hardware: {
        chassisModelId: device.modelId,
        slots: slotId
          ? [{
              id: slotId,
              label: "SFP 1",
              slotType: "sfp" as const,
              compatibleModuleIds: compatibleSfpModules,
            }]
          : [],
        modules: [],
      },
    };
    if (device.kind === "pc") {
      return { ...migratedBase, kind: "pc" as const, configuration: device.configuration, rackPlacement: device.rackPlacement };
    }
    return {
      ...migratedBase,
      kind: "ethernet-switch" as const,
      configuration: device.configuration,
      rackPlacement: device.rackPlacement,
    };
  });

  const devicesById = new Map(devices.map((device) => [device.id, device]));
  const connections = project.connections.map((connection) => {
    const migrateEndpoint = (endpoint: LegacyProjectDocument["connections"][number]["endpointA"]) => {
      const device = devicesById.get(endpoint.deviceId);
      const port = device?.ports.find((candidate) => candidate.id === endpoint.portId);
      if (!device || !port) {
        throw new Error(
          `Cannot migrate connection "${connection.id}": port "${endpoint.portId}" does not exist on device "${endpoint.deviceId}".`,
        );
      }
      return { deviceId: device.id, interfaceId: port.interfaceId };
    };
    const interfaceA = migrateEndpoint(connection.endpointA);
    const interfaceB = migrateEndpoint(connection.endpointB);
    return {
      id: connection.id,
      media: connection.media,
      medium: "copper" as const,
      endpointA: interfaceA,
      endpointB: interfaceB,
    };
  });

  return {
    ...project,
    schemaVersion: 2,
    devices,
    connections,
  };
}

export function migrateV2ToV3(project: ProjectDocumentV2): ProjectDocumentV3 {
  return {
    ...project,
    schemaVersion: 3,
    devices: project.devices.map((device) => ({
      ...device,
      hardware: {
        ...device.hardware,
        poweredOn: true,
      },
    })),
  };
}

export function migrateV3ToV4(project: ProjectDocumentV3): ProjectDocumentV4 {
  const usedIds = collectEntityIds(project);
  const devices = project.devices.map((legacyDevice): ProjectDocumentV4["devices"][number] => {
    const expansionSlots = legacyV4SlotDefinitions(legacyDevice.kind);
    const defaultModule = legacyV4DefaultModule(legacyDevice.kind);
    const slots: ProjectDocumentV4["devices"][number]["hardware"]["slots"] = expansionSlots.map((definition, index) => {
      const previousSlot = legacyDevice.hardware.slots[index];
      return {
        id: previousSlot?.id ?? allocateStableId(
          `slot-${legacyDevice.id}-${definition.slotType}-${index + 1}`,
          usedIds,
        ),
        label: definition.label,
        slotType: definition.slotType,
        compatibleModuleIds: [...definition.compatibleModuleIds],
      };
    });

    const modules = [...legacyDevice.hardware.modules];
    let migratedPorts = legacyDevice.ports.map((port) => migratePort(legacyDevice, port));
    let migratedInterfaces = legacyDevice.interfaces.map((networkInterface) => {
      const port = migratedPorts.find((candidate) => candidate.interfaceId === networkInterface.id);
      return port?.moduleInstanceId
        ? { ...networkInterface, moduleInstanceId: port.moduleInstanceId }
        : networkInterface;
    });

    if (defaultModule && !modules.some((module) => module.slotId === slots.find(
      (slot) => slot.label === defaultModule.slotLabel,
    )?.id)) {
      const slot = slots.find((candidate) => candidate.label === defaultModule.slotLabel);
      if (!slot) {
        throw new Error(`Cannot migrate device "${legacyDevice.id}": default hardware slot "${defaultModule.slotLabel}" is missing.`);
      }
      const moduleId = allocateStableId(`module-${legacyDevice.id}-${defaultModule.modelId}`, usedIds);
      modules.push({ id: moduleId, modelId: defaultModule.modelId, slotId: slot.id });
      migratedPorts = migratedPorts.map((port) => ({ ...port, moduleInstanceId: moduleId }));
      migratedInterfaces = migratedInterfaces.map((networkInterface) => ({
        ...networkInterface,
        moduleInstanceId: moduleId,
      }));
    }

    return {
      ...legacyDevice,
      ports: migratedPorts,
      interfaces: migratedInterfaces,
      hardware: {
        ...legacyDevice.hardware,
        slots,
        modules,
      },
    };
  });

  return {
    ...project,
    schemaVersion: 4,
    devices,
  };
}

export function migrateV4ToV5(project: ProjectDocumentV4): ProjectDocumentV5 {
  const usedIds = collectV4EntityIds(project);
  const migratedDevices = project.devices.map((legacyDevice): ProjectDocumentV5["devices"][number] => {
    const model = deviceModelCatalog.find((candidate) => candidate.modelId === legacyDevice.modelId);
    if (!model) {
      throw new Error(`Cannot migrate device "${legacyDevice.id}": unknown model "${legacyDevice.modelId}".`);
    }

    const oldSlots = legacyDevice.hardware.slots;
    const oldSfpSlots = oldSlots.filter((slot) => slot.slotType === "sfp");
    const oldNicSlots = oldSlots.filter((slot) => slot.slotType === "nic");
    const targetSlots: ProjectDocumentV5["devices"][number]["hardware"]["slots"] = model.expansionSlots.map((definition, index) => {
      const sameFormFactorSlots = definition.slotType === "nic" ? oldNicSlots : oldSfpSlots;
      const familyOffset = model.expansionSlots
        .slice(0, index)
        .filter((slot) => (slot.slotType === "nic") === (definition.slotType === "nic")).length;
      const targetFamilyCount = model.expansionSlots
        .filter((slot) => (slot.slotType === "nic") === (definition.slotType === "nic")).length;
      const legacyOffset = definition.slotType === "nic"
        ? 0
        : targetFamilyCount - oldSfpSlots.length;
      const legacySlotIndex = familyOffset - Math.max(0, legacyOffset);
      const previousSlot = legacySlotIndex >= 0 ? sameFormFactorSlots[legacySlotIndex] : undefined;
      return {
        id: previousSlot?.id ?? allocateStableId(
          `slot-${legacyDevice.id}-${definition.slotType}-${familyOffset + 1}`,
          usedIds,
        ),
        label: definition.label,
        slotType: toV5SlotType(definition.slotType),
        compatibleModuleIds: [...definition.compatibleModuleIds],
      };
    });

    const slotsById = new Map(targetSlots.map((slot) => [slot.id, slot]));
    const modules: NetworkDevice["hardware"]["modules"] = [];
    const portsById = new Map(legacyDevice.ports.map((port) => [port.id, { ...port }]));
    const interfacesById = new Map(legacyDevice.interfaces.map((networkInterface) => [
      networkInterface.id,
      { ...networkInterface },
    ]));
    const occupiedSlotIds = new Set<string>();

    for (const legacyModule of legacyDevice.hardware.modules) {
      const legacySlot = oldSlots.find((slot) => slot.id === legacyModule.slotId);
      const migratedModelId = legacyModule.modelId === "sfp-1g-fiber-single"
        ? "sfp-1g-sx"
        : legacyModule.modelId === "sfp-1g-copper-single" || legacyModule.modelId === "sfp-1g-copper-dual"
          ? "sfp-1g-base-t"
          : legacyModule.modelId;
      const definition = hardwareModuleCatalogLookup(migratedModelId);
      const previousPorts = legacyDevice.ports.filter((port) => port.moduleInstanceId === legacyModule.id);
      const previousInterfaces = legacyDevice.interfaces.filter((networkInterface) =>
        networkInterface.moduleInstanceId === legacyModule.id,
      );
      if (!legacySlot || previousPorts.length === 0 || previousPorts.length !== previousInterfaces.length) {
        throw new Error(`Cannot migrate module "${legacyModule.id}" on device "${legacyDevice.id}": hardware references are incomplete.`);
      }

      const isLegacyBreakout = legacyModule.modelId === "sfp-1g-copper-dual";
      if (previousPorts.length !== (isLegacyBreakout ? 2 : definition.ports.length)) {
        throw new Error(`Cannot migrate module "${legacyModule.id}": its generated port count does not match the catalog.`);
      }
      const assignedSlots = assignMigratedModuleSlots(
        targetSlots,
        occupiedSlotIds,
        definition,
        isLegacyBreakout ? previousPorts.length : 1,
        legacySlot.id,
        isLegacyBreakout,
      );
      if (isLegacyBreakout) {
        previousPorts.forEach((previousPort, index) => {
          const instanceId = index === 0
            ? legacyModule.id
            : allocateStableId(`module-${legacyDevice.id}-${legacyModule.id}-${index + 1}`, usedIds);
          const slot = assignedSlots[index];
          modules.push({ id: instanceId, modelId: migratedModelId, slotId: slot.id });
          occupiedSlotIds.add(slot.id);
          portsById.set(previousPort.id, { ...previousPort, moduleInstanceId: instanceId });
          const previousInterface = previousInterfaces.find((item) => item.id === previousPort.interfaceId);
          if (!previousInterface) {
            throw new Error(`Cannot migrate port "${previousPort.id}": its interface is missing.`);
          }
          interfacesById.set(previousInterface.id, { ...previousInterface, moduleInstanceId: instanceId });
        });
      } else {
        const slot = assignedSlots[0];
        modules.push({ ...legacyModule, modelId: migratedModelId, slotId: slot.id });
        occupiedSlotIds.add(slot.id);
        for (const previousPort of previousPorts) {
          portsById.set(previousPort.id, { ...previousPort, moduleInstanceId: legacyModule.id });
          const previousInterface = previousInterfaces.find((item) => item.id === previousPort.interfaceId);
          if (!previousInterface) {
            throw new Error(`Cannot migrate port "${previousPort.id}": its interface is missing.`);
          }
          interfacesById.set(previousInterface.id, { ...previousInterface, moduleInstanceId: legacyModule.id });
        }
      }
    }

    if (legacyDevice.kind === "router" || legacyDevice.kind === "ethernet-switch") {
      const fixedPorts = legacyDevice.ports.filter((port) => !port.moduleInstanceId);
      const baseSlots = targetSlots.filter((slot) => slot.slotType === "sfp");
      if (fixedPorts.length !== baseSlots.length) {
        throw new Error(
          `Cannot migrate device "${legacyDevice.id}": expected ${baseSlots.length} legacy network positions, found ${fixedPorts.length}.`,
        );
      }
      fixedPorts.forEach((legacyPort, index) => {
        const moduleModelId = transceiverModelForPort(legacyPort);
        const moduleDefinition = hardwareModuleCatalogLookup(moduleModelId);
        const matchingSlot = baseSlots[index];
        if (occupiedSlotIds.has(matchingSlot.id)) {
          throw new Error(`Cannot migrate port "${legacyPort.id}": its SFP slot is already occupied.`);
        }
        if (!isHardwareModuleCompatibleWithSlot(moduleDefinition, matchingSlot)) {
          throw new Error(`Cannot migrate port "${legacyPort.id}": no compatible transceiver for slot "${matchingSlot.label}".`);
        }
        const instanceId = allocateStableId(`module-${legacyDevice.id}-migrated-${index + 1}`, usedIds);
        modules.push({ id: instanceId, modelId: moduleModelId, slotId: matchingSlot.id });
        occupiedSlotIds.add(matchingSlot.id);
        portsById.set(legacyPort.id, { ...legacyPort, moduleInstanceId: instanceId });
        const networkInterface = interfacesById.get(legacyPort.interfaceId);
        if (!networkInterface) {
          throw new Error(`Cannot migrate port "${legacyPort.id}": interface "${legacyPort.interfaceId}" is missing.`);
        }
        interfacesById.set(networkInterface.id, { ...networkInterface, moduleInstanceId: instanceId });
      });
    }

    for (const slot of oldSlots) {
      if (!slotsById.has(slot.id)) {
        throw new Error(`Cannot migrate device "${legacyDevice.id}": hardware slot "${slot.id}" cannot be represented.`);
      }
    }

    return {
      ...legacyDevice,
      ports: legacyDevice.ports.map((port) => portsById.get(port.id)!),
      interfaces: legacyDevice.interfaces.map((networkInterface) => interfacesById.get(networkInterface.id)!),
      hardware: {
        ...legacyDevice.hardware,
        slots: targetSlots,
        modules,
      },
    };
  });

  return {
    ...project,
    schemaVersion: 5,
    devices: migratedDevices,
  };
}

export function migrateV5ToV6(project: ProjectDocumentV5): ProjectDocumentV6 {
  const usedIds = collectV5EntityIds(project);
  const usedMacAddresses = new Set(project.devices.flatMap((device) =>
    device.interfaces.flatMap((networkInterface) => networkInterface.macAddress ? [networkInterface.macAddress] : []),
  ));
  const devices = project.devices.map((legacyDevice): NetworkDevice => {
    const model = deviceModelCatalog.find((candidate) => candidate.modelId === legacyDevice.modelId);
    if (!model) {
      throw new Error(`Cannot migrate device "${legacyDevice.id}": unknown model "${legacyDevice.modelId}".`);
    }
    const ports = legacyDevice.ports.map((port) => {
      if (port.medium !== "fiber") {
        return { ...port };
      }
      const module = legacyDevice.hardware.modules.find((candidate) => candidate.id === port.moduleInstanceId);
      const moduleDefinition = module ? getHardwareModule(module.modelId) : null;
      const portDefinition = moduleDefinition?.ports.find((candidate) =>
        candidate.connector === port.connector &&
        candidate.medium === port.medium &&
        candidate.speedMbps === port.speedMbps,
      );
      return {
        ...port,
        ...(portDefinition?.fiberStandards ? { fiberStandards: [...portDefinition.fiberStandards] } : {}),
        ...(portDefinition?.wavelengthNm ? { wavelengthNm: portDefinition.wavelengthNm } : {}),
      };
    });
    const interfaces = legacyDevice.interfaces.map((networkInterface) => {
      const port = ports.find((candidate) => candidate.id === networkInterface.physicalPortId);
      if (!port) {
        throw new Error(`Cannot migrate interface "${networkInterface.id}": its physical port is missing.`);
      }
      return {
        ...networkInterface,
        interfaceType: port.media,
        macAddress: port.media === "ethernet" ? networkInterface.macAddress : null,
        ipv4: port.media === "ethernet" ? networkInterface.ipv4 : null,
      };
    });
    const nextPorts: NetworkPort[] = [...ports];
    const nextInterfaces: NetworkInterface[] = [...interfaces];
    for (const [index, definition] of model.defaultPorts.entries()) {
      const current = nextPorts.find((port) => !port.moduleInstanceId && port.label === definition.label);
      if (current) {
        continue;
      }
      const portId = allocateStableId(`port-${legacyDevice.id}-v6-${index + 1}`, usedIds);
      const interfaceId = allocateStableId(`interface-${legacyDevice.id}-v6-${index + 1}`, usedIds);
      nextPorts.push({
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
      });
      nextInterfaces.push({
        id: interfaceId,
        name: definition.label,
        physicalPortId: portId,
        interfaceType: definition.media ?? "ethernet",
        macAddress: (definition.media ?? "ethernet") === "ethernet"
          ? generateMacAddress(project.metadata.projectId, interfaceId, usedMacAddresses)
          : null,
        adminEnabled: true,
        ipv4: null,
      });
      const newMac = nextInterfaces[nextInterfaces.length - 1].macAddress;
      if (newMac) {
        usedMacAddresses.add(newMac);
      }
    }
    const slots = model.expansionSlots.map((definition, index) => {
      const legacySlot = legacyDevice.hardware.slots[index];
      if (!legacySlot) {
        throw new Error(`Cannot migrate device "${legacyDevice.id}": expected hardware slot "${definition.label}".`);
      }
      return {
        ...legacySlot,
        label: definition.label,
        slotType: definition.slotType,
        compatibleModuleIds: [...definition.compatibleModuleIds],
      };
    });
    return {
      ...legacyDevice,
      ports: nextPorts,
      interfaces: nextInterfaces,
      hardware: {
        ...legacyDevice.hardware,
        slots,
      },
    };
  });
  const migratedDevices = new Map(devices.map((device) => [device.id, device]));
  const connections = project.connections.map((connection) => {
    const portA = findEndpointPort(migratedDevices, connection.endpointA.deviceId, connection.endpointA.interfaceId);
    const portB = findEndpointPort(migratedDevices, connection.endpointB.deviceId, connection.endpointB.interfaceId);
    const cableTypeId = getDefaultEndpointCableType(
      portA,
      portB,
    );
    if (!cableTypeId) {
      throw new Error(`Cannot migrate connection "${connection.id}": no compatible cable profile exists.`);
    }

    function findEndpointPort(
      devices: Map<string, NetworkDevice>,
      deviceId: string,
      interfaceId: string,
    ): NetworkPort {
      const device = devices.get(deviceId);
      const networkInterface = device?.interfaces.find((candidate) => candidate.id === interfaceId);
      const port = networkInterface
        ? device?.ports.find((candidate) => candidate.id === networkInterface.physicalPortId)
        : undefined;
      if (!port) {
        throw new Error(`Cannot migrate connection endpoint "${deviceId}/${interfaceId}": interface or port is missing.`);
      }
      return port;
    }

    return {
      ...connection,
      cableTypeId,
    };
  });
  return {
    ...project,
    schemaVersion: 6,
    devices,
    connections,
  };
}

export function migrateV6ToV7(project: ProjectDocumentV6): ProjectDocument {
  const devices = project.devices.map((device) => ({
    ...device,
    interfaces: device.interfaces.map((networkInterface) =>
      networkInterface.interfaceType === "ethernet"
        ? { ...networkInterface, ipv4Mode: networkInterface.ipv4Mode ?? "static" }
        : networkInterface,
    ),
  }));
  return {
    ...project,
    schemaVersion: 7,
    devices,
  };
}

function migratePort(
  device: ProjectDocumentV3["devices"][number],
  port: ProjectDocumentV3["devices"][number]["ports"][number],
): ProjectDocumentV4["devices"][number]["ports"][number] {
  const connector = port.connector === "sfp" ? "lc" : port.connector;
  const component = port.moduleInstanceId
    ? device.hardware.modules.find((module) => module.id === port.moduleInstanceId)
    : undefined;
  const componentDefinition = component ? getHardwareModule(component.modelId) : undefined;
  const siblingPorts = port.moduleInstanceId
    ? device.ports.filter((candidate) => candidate.moduleInstanceId === port.moduleInstanceId)
    : [];
  const modulePortIndex = siblingPorts.findIndex((candidate) => candidate.id === port.id);
  const fiberMode = port.medium === "fiber"
    ? componentDefinition?.ports[modulePortIndex]?.fiberMode ?? "multimode"
    : undefined;
  return {
    ...port,
    connector,
    ...(fiberMode ? { fiberMode } : {}),
  };
}

function collectEntityIds(project: ProjectDocumentV3): Set<string> {
  const usedIds = new Set<string>([project.metadata.projectId]);
  project.devices.forEach((device) => {
    usedIds.add(device.id);
    device.ports.forEach((port) => usedIds.add(port.id));
    device.interfaces.forEach((networkInterface) => usedIds.add(networkInterface.id));
    device.hardware.slots.forEach((slot) => usedIds.add(slot.id));
    device.hardware.modules.forEach((module) => usedIds.add(module.id));
  });
  project.connections.forEach((connection) => usedIds.add(connection.id));
  project.physical.racks.forEach((rack) => usedIds.add(rack.id));
  return usedIds;
}

function collectV5EntityIds(project: ProjectDocumentV5): Set<string> {
  const usedIds = new Set<string>([project.metadata.projectId]);
  project.devices.forEach((device) => {
    usedIds.add(device.id);
    device.ports.forEach((port) => usedIds.add(port.id));
    device.interfaces.forEach((networkInterface) => usedIds.add(networkInterface.id));
    device.hardware.slots.forEach((slot) => usedIds.add(slot.id));
    device.hardware.modules.forEach((module) => usedIds.add(module.id));
  });
  project.connections.forEach((connection) => usedIds.add(connection.id));
  project.physical.racks.forEach((rack) => usedIds.add(rack.id));
  return usedIds;
}

function toV5SlotType(slotType: HardwareSlot["slotType"]): "sfp" | "sfp-plus" | "nic" {
  if (slotType === "sfp" || slotType === "sfp-plus" || slotType === "nic") {
    return slotType;
  }
  throw new Error(`Cannot migrate hardware slot type "${slotType}" to schema v5.`);
}

function legacyV4SlotDefinitions(kind: NetworkDevice["kind"]): Array<{
  label: string;
  slotType: "sfp" | "nic";
  compatibleModuleIds: string[];
}> {
  const legacySfpModules = [
    "sfp-1g-fiber-single",
    "sfp-1g-copper-single",
    "sfp-1g-copper-dual",
    "sfp-1g-sx",
    "sfp-1g-lx",
    "sfp-plus-10g-sr",
    "sfp-plus-10g-lr",
  ];
  const legacyNicModules = nicModuleIds();
  const slotType = kind === "pc" || kind === "server" ? "nic" : "sfp";
  const count = kind === "router" ? 2 : kind === "ethernet-switch" ? 2 : kind === "pc" ? 2 : 4;
  const compatibleIds = slotType === "nic" ? legacyNicModules : legacySfpModules;
  const prefix = slotType === "nic" ? "NIC Slot" : "SFP";
  return Array.from({ length: count }, (_, index) => ({
    label: `${prefix} ${index + 1}`,
    slotType,
    compatibleModuleIds: [...compatibleIds],
  }));
}

function legacyV4DefaultModule(kind: NetworkDevice["kind"]):
  { slotLabel: string; modelId: string } | null {
  if (kind === "pc") {
    return { slotLabel: "NIC Slot 1", modelId: "nic-1g-rj45-single" };
  }
  if (kind === "server") {
    return { slotLabel: "NIC Slot 1", modelId: "nic-1g-rj45-dual" };
  }
  return null;
}

function nicModuleIds(): string[] {
  return [
    "nic-1g-rj45-single",
    "nic-1g-rj45-dual",
    "nic-1g-rj45-quad",
    "nic-10g-fiber-dual",
    "nic-10g-rj45-dual",
  ];
}

function hardwareModuleCatalogLookup(modelId: string) {
  return getHardwareModule(modelId);
}

function transceiverModelForPort(port: NetworkPort): string {
  if (port.connector === "rj45" && port.medium === "copper" && port.speedMbps === 1000) {
    return "sfp-1g-base-t";
  }
  if (port.connector === "rj45" && port.medium === "copper" && port.speedMbps === 10000) {
    return "sfp-plus-10g-base-t";
  }
  if (port.connector === "lc" && port.medium === "fiber" && port.speedMbps === 1000) {
    return port.fiberMode === "singlemode" ? "sfp-1g-lx" : "sfp-1g-sx";
  }
  if (port.connector === "lc" && port.medium === "fiber" && port.speedMbps === 10000) {
    return port.fiberMode === "singlemode" ? "sfp-plus-10g-lr" : "sfp-plus-10g-sr";
  }
  throw new Error(
    `Cannot migrate port "${port.id}": no supported transceiver profile matches ${port.connector}/${port.medium}/${port.speedMbps ?? "unknown"} Mbps.`,
  );
}

function assignMigratedModuleSlots(
  slots: HardwareSlot[],
  occupiedSlotIds: Set<string>,
  module: ReturnType<typeof getHardwareModule>,
  count: number,
  preferredSlotId: string,
  restrictToSfpPlus = false,
): HardwareSlot[] {
  const assigned: HardwareSlot[] = [];
  for (let index = 0; index < count; index += 1) {
    const candidates = slots.filter((slot) =>
      !occupiedSlotIds.has(slot.id) &&
      (!restrictToSfpPlus || slot.slotType === "sfp-plus") &&
      isHardwareModuleCompatibleWithSlot(module, slot),
    );
    const slot = candidates.find((candidate) => candidate.id === preferredSlotId) ??
      candidates.find((candidate) => !assigned.some((used) => used.id === candidate.id));
    if (!slot) {
      throw new Error(`Cannot migrate module "${module.modelId}": no compatible empty slot remains.`);
    }
    assigned.push(slot);
    occupiedSlotIds.add(slot.id);
  }
  assigned.forEach((slot) => occupiedSlotIds.delete(slot.id));
  return assigned;
}

function collectV4EntityIds(project: ProjectDocumentV4): Set<string> {
  const usedIds = new Set<string>([project.metadata.projectId]);
  project.devices.forEach((device) => {
    usedIds.add(device.id);
    device.ports.forEach((port) => usedIds.add(port.id));
    device.interfaces.forEach((networkInterface) => usedIds.add(networkInterface.id));
    device.hardware.slots.forEach((slot) => usedIds.add(slot.id));
    device.hardware.modules.forEach((module) => usedIds.add(module.id));
  });
  project.connections.forEach((connection) => usedIds.add(connection.id));
  project.physical.racks.forEach((rack) => usedIds.add(rack.id));
  return usedIds;
}

function allocateStableId(base: string, usedIds: Set<string>): string {
  let suffix = 0;
  while (true) {
    const tail = suffix === 0 ? "" : `-${suffix}`;
    const candidate = `${base.slice(0, 128 - tail.length)}${tail}`;
    if (!usedIds.has(candidate)) {
      usedIds.add(candidate);
      return candidate;
    }
    suffix += 1;
  }
}
