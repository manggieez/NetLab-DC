import type { NetworkDevice } from "../project/types";
import {
  deviceModelCatalog,
  hardwareModuleCatalog,
  isHardwareModuleCompatibleWithSlot,
} from "./deviceCatalog";
import type { ValidationIssue } from "../project/projectValidation";

export function validateDeviceHardware(device: NetworkDevice, deviceIndex: number): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const basePath = `/devices/${deviceIndex}/hardware`;
  const model = deviceModelCatalog.find((candidate) => candidate.modelId === device.modelId);
  if (model) {
    if (device.kind !== model.kind) {
      issues.push({
        path: `/devices/${deviceIndex}/kind`,
        message: `Device kind does not match model "${model.modelId}".`,
      });
    }
    if (device.hardware.chassisModelId !== model.chassisModelId) {
      issues.push({
        path: `${basePath}/chassisModelId`,
        message: `Chassis does not match model "${model.modelId}".`,
      });
    }
    const builtInPorts = device.ports.filter((port) => !port.moduleInstanceId);
    if (builtInPorts.length !== model.defaultPorts.length) {
      issues.push({
        path: `/devices/${deviceIndex}/ports`,
        message: `Model "${model.modelId}" requires ${model.defaultPorts.length} built-in ports.`,
      });
    }
    model.defaultPorts.forEach((definition, index) => {
      const port = builtInPorts[index];
      if (port && (
        port.label !== definition.label ||
        port.media !== (definition.media ?? "ethernet") ||
        port.connector !== definition.connector ||
        port.medium !== definition.medium ||
        port.speedMbps !== definition.speedMbps ||
        port.role !== definition.role ||
        port.wavelengthNm !== definition.wavelengthNm ||
        port.fiberStandards?.join("|") !== definition.fiberStandards?.join("|")
      )) {
        issues.push({
          path: `/devices/${deviceIndex}/ports`,
          message: `Built-in port ${index + 1} does not match model "${model.modelId}".`,
        });
      }
    });
    if (device.hardware.slots.length !== model.expansionSlots.length) {
      issues.push({
        path: `${basePath}/slots`,
        message: `Model "${model.modelId}" requires ${model.expansionSlots.length} hardware slots.`,
      });
    }
    model.expansionSlots.forEach((definition, index) => {
      const slot = device.hardware.slots[index];
      if (slot && (
        slot.label !== definition.label ||
        slot.slotType !== definition.slotType ||
        slot.compatibleModuleIds.join("|") !== definition.compatibleModuleIds.join("|")
      )) {
        issues.push({
          path: `${basePath}/slots/${index}`,
          message: `Hardware slot ${index + 1} does not match model "${model.modelId}".`,
        });
      }
    });
  }

  const modules = new Map(device.hardware.modules.map((module) => [module.id, module]));
  for (const [moduleIndex, module] of device.hardware.modules.entries()) {
    const definition = hardwareModuleCatalog.find((candidate) => candidate.modelId === module.modelId);
    if (!definition) {
      issues.push({
        path: `${basePath}/modules/${moduleIndex}/modelId`,
        message: `Unknown hardware module "${module.modelId}".`,
      });
      continue;
    }
    const slot = device.hardware.slots.find((candidate) => candidate.id === module.slotId);
    if (!slot || !isHardwareModuleCompatibleWithSlot(definition, slot)) {
      issues.push({
        path: `${basePath}/modules/${moduleIndex}/slotId`,
        message: `Module "${module.modelId}" is not compatible with its installed slot.`,
      });
      continue;
    }

    const modulePorts = device.ports.filter((port) => port.moduleInstanceId === module.id);
    const moduleInterfaces = device.interfaces.filter((networkInterface) => networkInterface.moduleInstanceId === module.id);
    if (modulePorts.length !== definition.ports.length || moduleInterfaces.length !== definition.ports.length) {
      issues.push({
        path: `${basePath}/modules/${moduleIndex}`,
        message: `Module "${module.modelId}" must generate exactly ${definition.ports.length} ports and interfaces.`,
      });
      continue;
    }
    definition.ports.forEach((portDefinition, index) => {
      const port = modulePorts[index];
      const networkInterface = moduleInterfaces[index];
      if (
        port &&
        (port.connector !== portDefinition.connector ||
          port.media !== (portDefinition.media ?? "ethernet") ||
          port.medium !== portDefinition.medium ||
          port.speedMbps !== portDefinition.speedMbps ||
          port.fiberMode !== portDefinition.fiberMode ||
          (port.wavelengthNm !== undefined && port.wavelengthNm !== portDefinition.wavelengthNm) ||
          (port.fiberStandards !== undefined &&
            port.fiberStandards.join("|") !== portDefinition.fiberStandards?.join("|")))
      ) {
        issues.push({
          path: `/devices/${deviceIndex}/ports`,
          message: `Port ${index + 1} does not match module "${module.modelId}".`,
        });
      }
      if (
        port &&
        networkInterface &&
        (port.interfaceId !== networkInterface.id ||
          networkInterface.physicalPortId !== port.id ||
          networkInterface.moduleInstanceId !== module.id ||
          networkInterface.interfaceType !== port.media)
      ) {
        issues.push({
          path: `/devices/${deviceIndex}/interfaces`,
          message: `Module "${module.modelId}" has inconsistent port/interface references.`,
        });
      }
    });
  }

  for (const [index, port] of device.ports.entries()) {
    if (port.moduleInstanceId && !modules.has(port.moduleInstanceId)) {
      issues.push({
        path: `/devices/${deviceIndex}/ports/${index}/moduleInstanceId`,
        message: `Port references an unknown module "${port.moduleInstanceId}".`,
      });
    }
  }
  for (const [index, networkInterface] of device.interfaces.entries()) {
    if (networkInterface.moduleInstanceId && !modules.has(networkInterface.moduleInstanceId)) {
      issues.push({
        path: `/devices/${deviceIndex}/interfaces/${index}/moduleInstanceId`,
        message: `Interface references an unknown module "${networkInterface.moduleInstanceId}".`,
      });
    }
  }
  return issues;
}
