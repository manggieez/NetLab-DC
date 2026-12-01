import type { NetworkDevice, NetworkPort, NetworkInterface, ProjectDocument } from "../project/types";
import { createProjectIdAllocator } from "./deviceFactory";
import { getDeviceModel, getHardwareModule, isHardwareModuleCompatibleWithSlot } from "./deviceCatalog";
import type { IdGenerator } from "./deviceFactory";
import { generateMacAddress } from "./macAddress";

export function addHardwareModule(
  project: ProjectDocument,
  device: NetworkDevice,
  slotId: string,
  moduleModelId: string,
  idGenerator: IdGenerator = () => globalThis.crypto.randomUUID(),
): NetworkDevice {
  const slot = device.hardware.slots.find((candidate) => candidate.id === slotId);
  if (!slot) {
    throw new Error(`Hardware slot "${slotId}" does not exist on device "${device.id}".`);
  }
  if (device.hardware.modules.some((module) => module.slotId === slotId)) {
    throw new Error(`Hardware slot "${slot.label}" is already occupied.`);
  }
  const moduleDefinition = getHardwareModule(moduleModelId);
  if (moduleDefinition.legacyOnly) {
    throw new Error(`Module "${moduleModelId}" is retained for project migration and cannot be newly installed.`);
  }
  const model = getDeviceModel(device.modelId);
  const catalogSlot = model.expansionSlots.find((candidate) =>
    candidate.label === slot.label &&
    candidate.slotType === slot.slotType &&
    candidate.compatibleModuleIds.join("|") === slot.compatibleModuleIds.join("|"),
  );
  if (!catalogSlot || !isHardwareModuleCompatibleWithSlot(moduleDefinition, slot)) {
    throw new Error(`Module "${moduleModelId}" is not compatible with slot "${slot.label}" on model "${model.modelId}".`);
  }

  const allocateId = createProjectIdAllocator(project, idGenerator);
  const moduleInstanceId = allocateId("module");
  const usedMacAddresses = new Set(project.devices.flatMap((candidate) =>
    candidate.interfaces.flatMap((networkInterface) =>
      networkInterface.macAddress ? [networkInterface.macAddress] : [],
    ),
  ));
  const newPorts: NetworkPort[] = [];
  const newInterfaces: NetworkInterface[] = [];
  moduleDefinition.ports.forEach((definition, index) => {
    const portId = allocateId("port");
    const interfaceId = allocateId("interface");
    const ethernetIndex = device.interfaces.reduce((nextIndex, networkInterface) => {
      const match = /^Ethernet(\d+)$/.exec(networkInterface.name);
      return match ? Math.max(nextIndex, Number(match[1]) + 1) : nextIndex;
    }, 0) + newInterfaces.filter((networkInterface) => /^Ethernet\d+$/.test(networkInterface.name)).length;
    const label = moduleDefinition.componentType === "nic"
      ? `Ethernet${ethernetIndex}`
      : `${slot.label}/${index + 1} ${definition.label}`;
    newPorts.push({
      id: portId,
      label,
      media: definition.media ?? "ethernet",
      connector: definition.connector,
      medium: definition.medium,
      ...(definition.fiberMode ? { fiberMode: definition.fiberMode } : {}),
      ...(definition.fiberStandards ? { fiberStandards: [...definition.fiberStandards] } : {}),
      ...(definition.wavelengthNm ? { wavelengthNm: definition.wavelengthNm } : {}),
      ...(definition.speedMbps !== undefined ? { speedMbps: definition.speedMbps } : {}),
      interfaceId,
      moduleInstanceId,
    });
    newInterfaces.push({
      id: interfaceId,
      name: label,
      physicalPortId: portId,
      interfaceType: definition.media ?? "ethernet",
      macAddress: (definition.media ?? "ethernet") === "ethernet"
        ? generateMacAddress(project.metadata.projectId, interfaceId, usedMacAddresses)
        : null,
      adminEnabled: true,
      ipv4: null,
      moduleInstanceId,
    });
    const macAddress = newInterfaces[newInterfaces.length - 1].macAddress;
    if (macAddress) {
      usedMacAddresses.add(macAddress);
    }
  });
  return {
    ...device,
    ports: [...device.ports, ...newPorts],
    interfaces: [...device.interfaces, ...newInterfaces],
    hardware: {
      ...device.hardware,
      modules: [...device.hardware.modules, { id: moduleInstanceId, modelId: moduleModelId, slotId }],
    },
  };
}
