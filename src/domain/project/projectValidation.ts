import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import projectSchema from "../../../project.schema.json";
import projectSchemaV6 from "../../../project.schema.v6.json";
import projectSchemaV5 from "../../../project.schema.v5.json";
import projectSchemaV4 from "../../../project.schema.v4.json";
import projectSchemaV3 from "../../../project.schema.v3.json";
import projectSchemaV2 from "../../../project.schema.v2.json";
import projectSchemaV1 from "../../../project.schema.v1.json";
import { findCableDefinition, getCableIncompatibility } from "../network/cableCatalog";
import { validateDeviceHardware } from "../network/hardwareValidation";
import { validateIpv4Configuration } from "../network/ipv4";
import {
  migrateV1ToV2,
  migrateV2ToV3,
  migrateV3ToV4,
  migrateV4ToV5,
  migrateV5ToV6,
  migrateV6ToV7,
} from "./projectMigration";
import type {
  LegacyProjectDocument,
  NetworkPort,
  ProjectDocument,
  ProjectDocumentV2,
  ProjectDocumentV3,
  ProjectDocumentV4,
  ProjectDocumentV5,
  ProjectDocumentV6,
} from "./types";

export interface ValidationIssue {
  path: string;
  message: string;
}

export class ProjectValidationError extends Error {
  constructor(readonly issues: ValidationIssue[]) {
    super(issues.map(({ path, message }) => `${path}: ${message}`).join("\n"));
    this.name = "ProjectValidationError";
  }
}

export class ProjectDocumentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProjectDocumentError";
  }
}

const CURRENT_SCHEMA_VERSION = 7;
const validator = new Ajv2020({ allErrors: true, strict: false });
addFormats(validator);
const validateSchemaV1 = validator.compile<LegacyProjectDocument>(projectSchemaV1);
const validateSchemaV2 = validator.compile<ProjectDocumentV2>(projectSchemaV2);
const validateSchemaV3 = validator.compile<ProjectDocumentV3>(projectSchemaV3);
const validateSchemaV4 = validator.compile<ProjectDocumentV4>(projectSchemaV4);
const validateSchemaV5 = validator.compile<ProjectDocumentV5>(projectSchemaV5);
const validateSchemaV6 = validator.compile<ProjectDocumentV6>(projectSchemaV6);
const validateSchemaV7 = validator.compile<ProjectDocument>(projectSchema);

function migrateV4ProjectToV6(project: ProjectDocumentV4): ProjectDocumentV6 {
  const projectV5 = migrateV4ToV5(project);
  if (!validateSchemaV5(projectV5)) {
    const issues = (validateSchemaV5.errors ?? []).map((error) => ({
      path: error.instancePath || "/",
      message: error.message ?? "Value does not match the project schema.",
    }));
    throw new ProjectValidationError(issues);
  }
  return migrateV5ToV6(projectV5);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateReferences(project: ProjectDocument): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const entityIds = new Map<string, string>();
  const deviceById = new Map(project.devices.map((device) => [device.id, device]));
  const interfaceByDeviceAndId = new Map<string, Map<string, ProjectDocument["devices"][number]["interfaces"][number]>>();
  const macAddressPaths = new Map<string, string>();
  const ipv4AddressPaths = new Map<string, string>();
  const connectedPorts = new Map<string, string>();
  const rackById = new Map(project.physical.racks.map((rack) => [rack.id, rack]));

  const addId = (id: string, path: string) => {
    const firstPath = entityIds.get(id);
    if (firstPath) {
      issues.push({ path, message: `Duplicate ID also used at ${firstPath}.` });
      return;
    }
    entityIds.set(id, path);
  };

  project.devices.forEach((device, deviceIndex) => {
    const devicePath = `/devices/${deviceIndex}`;
    addId(device.id, `${devicePath}/id`);

    const ports = new Map(device.ports.map((port) => [port.id, port]));
    const interfaces = new Map(device.interfaces.map((networkInterface) => [networkInterface.id, networkInterface]));
    interfaceByDeviceAndId.set(device.id, interfaces);

    const slotById = new Map(device.hardware.slots.map((slot) => [slot.id, slot]));
    const moduleById = new Map(device.hardware.modules.map((module) => [module.id, module]));
    const modulesBySlot = new Set<string>();

    device.ports.forEach((port, portIndex) => {
      const path = `${devicePath}/ports/${portIndex}`;
      addId(port.id, `${path}/id`);
      const networkInterface = interfaces.get(port.interfaceId);
      if (!networkInterface) {
        issues.push({
          path: `${path}/interfaceId`,
          message: `Interface "${port.interfaceId}" does not exist on device "${device.id}".`,
        });
      } else if (networkInterface.physicalPortId !== port.id) {
        issues.push({
          path: `${path}/interfaceId`,
          message: `Interface "${port.interfaceId}" points to a different physical port.`,
        });
      }
      if (port.moduleInstanceId && !moduleById.has(port.moduleInstanceId)) {
        issues.push({
          path: `${path}/moduleInstanceId`,
          message: `Module "${port.moduleInstanceId}" does not exist on device "${device.id}".`,
        });
      }
    });

    device.interfaces.forEach((networkInterface, interfaceIndex) => {
      const path = `${devicePath}/interfaces/${interfaceIndex}`;
      addId(networkInterface.id, `${path}/id`);
      if (!ports.has(networkInterface.physicalPortId)) {
        issues.push({
          path: `${path}/physicalPortId`,
          message: `Physical port "${networkInterface.physicalPortId}" does not exist on device "${device.id}".`,
        });
      }
      if (networkInterface.moduleInstanceId && !moduleById.has(networkInterface.moduleInstanceId)) {
        issues.push({
          path: `${path}/moduleInstanceId`,
          message: `Module "${networkInterface.moduleInstanceId}" does not exist on device "${device.id}".`,
        });
      }

      if (networkInterface.macAddress) {
        const previousMacPath = macAddressPaths.get(networkInterface.macAddress);
        if (previousMacPath) {
          issues.push({
            path: `${path}/macAddress`,
            message: `Duplicate MAC address also used at ${previousMacPath}.`,
          });
        } else {
          macAddressPaths.set(networkInterface.macAddress, `${path}/macAddress`);
        }
      }

      if (networkInterface.ipv4) {
        const ipv4Issue = validateIpv4Configuration(networkInterface.ipv4);
        if (ipv4Issue) {
          issues.push({
            path: `${path}/ipv4`,
            message: ipv4Issue,
          });
        }
        const previousAddressPath = ipv4AddressPaths.get(networkInterface.ipv4.address);
        if (previousAddressPath) {
          issues.push({
            path: `${path}/ipv4/address`,
            message: `IPv4 address is already assigned at ${previousAddressPath}.`,
          });
        } else {
          ipv4AddressPaths.set(networkInterface.ipv4.address, `${path}/ipv4/address`);
        }
      }
    });

    device.hardware.slots.forEach((slot, slotIndex) => {
      addId(slot.id, `${devicePath}/hardware/slots/${slotIndex}/id`);
    });
    device.hardware.modules.forEach((module, moduleIndex) => {
      const path = `${devicePath}/hardware/modules/${moduleIndex}`;
      addId(module.id, `${path}/id`);
      if (!slotById.has(module.slotId)) {
        issues.push({
          path: `${path}/slotId`,
          message: `Hardware slot "${module.slotId}" does not exist on device "${device.id}".`,
        });
      }
      if (modulesBySlot.has(module.slotId)) {
        issues.push({
          path: `${path}/slotId`,
          message: `Hardware slot "${module.slotId}" already contains a module.`,
        });
      }
      modulesBySlot.add(module.slotId);
      if (!slotById.get(module.slotId)?.compatibleModuleIds.includes(module.modelId)) {
        issues.push({
          path: `${path}/modelId`,
          message: `Module "${module.modelId}" is not compatible with slot "${module.slotId}".`,
        });
      }
    });

    if (device.rackPlacement) {
      const rack = rackById.get(device.rackPlacement.rackId);
      const path = `${devicePath}/rackPlacement`;
      if (!rack) {
        issues.push({
          path: `${path}/rackId`,
          message: `Rack "${device.rackPlacement.rackId}" does not exist.`,
        });
      } else if (device.rackPlacement.startU + device.rackPlacement.heightU - 1 > rack.units) {
        issues.push({
          path: `${path}/heightU`,
          message: `Placement exceeds the ${rack.units}U capacity of rack "${rack.id}".`,
        });
      }
    }
  });

  project.connections.forEach((connection, connectionIndex) => {
    const path = `/connections/${connectionIndex}`;
    const resolvedPorts: NetworkPort[] = [];
    addId(connection.id, `${path}/id`);
    if (connection.endpointA.deviceId === connection.endpointB.deviceId) {
      issues.push({
        path: `${path}/endpointB/deviceId`,
        message: "A connection must join two different devices.",
      });
    }

    for (const endpointName of ["endpointA", "endpointB"] as const) {
      const endpoint = connection[endpointName];
      const endpointPath = `${path}/${endpointName}`;
      const device = deviceById.get(endpoint.deviceId);
      if (!device) {
        issues.push({
          path: `${endpointPath}/deviceId`,
          message: `Device "${endpoint.deviceId}" does not exist.`,
        });
        continue;
      }

      const networkInterface = interfaceByDeviceAndId.get(endpoint.deviceId)?.get(endpoint.interfaceId);
      if (!networkInterface) {
        issues.push({
          path: `${endpointPath}/interfaceId`,
          message: `Interface "${endpoint.interfaceId}" does not exist on device "${endpoint.deviceId}".`,
        });
      } else {
        const port = device.ports.find((candidate) => candidate.id === networkInterface.physicalPortId);
        if (port) {
          resolvedPorts.push(port);
        }
        if (port && networkInterface.interfaceType !== port.media) {
          issues.push({
            path: `${endpointPath}/interfaceId`,
            message: "Interface type does not match its physical port.",
          });
        }
      }

      const portKey = `${endpoint.deviceId}/${endpoint.interfaceId}`;
      const previousConnection = connectedPorts.get(portKey);
      if (previousConnection) {
        issues.push({
          path: `${endpointPath}/interfaceId`,
          message: `Interface is already connected by ${previousConnection}.`,
        });
      } else {
        connectedPorts.set(portKey, `${path}/${endpointName}`);
      }
    }

    const cable = findCableDefinition(connection.cableTypeId);
    if (!cable) {
      issues.push({
        path: `${path}/cableTypeId`,
        message: `Unknown cable type "${connection.cableTypeId}".`,
      });
    } else {
      if (connection.medium !== cable.medium) {
        issues.push({
          path: `${path}/medium`,
          message: `Cable medium "${cable.medium}" does not match persisted connection medium "${connection.medium}".`,
        });
      }
      if (resolvedPorts[0] && connection.media !== resolvedPorts[0].media) {
        issues.push({
          path: `${path}/media`,
          message: "Connection protocol does not match its source interface.",
        });
      }
    }

    if (resolvedPorts.length === 2 && cable) {
      const incompatibility = getCableIncompatibility(
        cable,
        resolvedPorts[0],
        resolvedPorts[1],
        connection.lengthMeters,
      );
      if (incompatibility) {
        issues.push({
          path: `${path}/endpointB/interfaceId`,
          message: incompatibility,
        });
      }
      const dceEndpoint = resolvedPorts[0].role === "dce"
        ? "endpointA"
        : resolvedPorts[1].role === "dce"
          ? "endpointB"
          : undefined;
      if (connection.dceEndpoint !== dceEndpoint) {
        issues.push({
          path: `${path}/dceEndpoint`,
          message: "Persisted DCE endpoint does not match the connected serial interfaces.",
        });
      }
    }
  });

  const positionKeys = Object.keys(project.presentation.devicePositions);
  for (const deviceId of positionKeys) {
    if (!deviceById.has(deviceId)) {
      issues.push({
        path: `/presentation/devicePositions/${deviceId}`,
        message: `Position references unknown device "${deviceId}".`,
      });
    }
  }

  const occupiedRackUnits = new Map<string, Array<{ startU: number; endU: number; path: string }>>();
  project.devices.forEach((device, deviceIndex) => {
    const placement = device.rackPlacement;
    if (!placement || !rackById.has(placement.rackId)) {
      return;
    }
    const path = `/devices/${deviceIndex}/rackPlacement`;
    const range = {
      startU: placement.startU,
      endU: placement.startU + placement.heightU - 1,
      path,
    };
    const occupied = occupiedRackUnits.get(placement.rackId) ?? [];
    for (const existing of occupied) {
      if (range.startU <= existing.endU && existing.startU <= range.endU) {
        issues.push({
          path,
          message: `Rack placement overlaps the device at ${existing.path}.`,
        });
      }
    }
    occupied.push(range);
    occupiedRackUnits.set(placement.rackId, occupied);
  });

  project.physical.racks.forEach((rack, rackIndex) => addId(rack.id, `/physical/racks/${rackIndex}/id`));
  return issues;
}

export function validateProjectDocument(candidate: unknown): ProjectDocument {
  if (!isRecord(candidate)) {
    throw new ProjectValidationError([{ path: "/", message: "Expected a project object." }]);
  }

  const schemaVersion = candidate.schemaVersion;
  if (typeof schemaVersion !== "number") {
    throw new ProjectDocumentError("Project is missing a numeric schemaVersion.");
  }
  if (
    schemaVersion !== 1 &&
    schemaVersion !== 2 &&
    schemaVersion !== 3 &&
    schemaVersion !== 4 &&
    schemaVersion !== 5 &&
    schemaVersion !== 6 &&
    schemaVersion !== CURRENT_SCHEMA_VERSION
  ) {
    throw new ProjectDocumentError(
      `Unsupported project schema version ${schemaVersion}; this application supports version ${CURRENT_SCHEMA_VERSION}.`,
    );
  }

  let project: ProjectDocument | ProjectDocumentV6;
  if (schemaVersion === 1) {
    if (!validateSchemaV1(candidate)) {
      const issues = (validateSchemaV1.errors ?? []).map((error) => ({
        path: error.instancePath || "/",
        message: error.message ?? "Value does not match the project schema.",
      }));
      throw new ProjectValidationError(issues);
    }
    const version2Project = migrateV1ToV2(candidate);
    if (!validateSchemaV2(version2Project)) {
      const issues = (validateSchemaV2.errors ?? []).map((error) => ({
        path: error.instancePath || "/",
        message: error.message ?? "Value does not match the project schema.",
      }));
      throw new ProjectValidationError(issues);
    }
    const version3Project = migrateV2ToV3(version2Project);
    if (!validateSchemaV3(version3Project)) {
      const issues = (validateSchemaV3.errors ?? []).map((error) => ({
        path: error.instancePath || "/",
        message: error.message ?? "Value does not match the project schema.",
      }));
      throw new ProjectValidationError(issues);
    }
    const version4Project = migrateV3ToV4(version3Project);
    if (!validateSchemaV4(version4Project)) {
      const issues = (validateSchemaV4.errors ?? []).map((error) => ({
        path: error.instancePath || "/",
        message: error.message ?? "Value does not match the project schema.",
      }));
      throw new ProjectValidationError(issues);
    }
    project = migrateV4ProjectToV6(version4Project);
  } else if (schemaVersion === 2) {
    if (!validateSchemaV2(candidate)) {
      const issues = (validateSchemaV2.errors ?? []).map((error) => ({
        path: error.instancePath || "/",
        message: error.message ?? "Value does not match the project schema.",
      }));
      throw new ProjectValidationError(issues);
    }
    const version3Project = migrateV2ToV3(candidate);
    if (!validateSchemaV3(version3Project)) {
      const issues = (validateSchemaV3.errors ?? []).map((error) => ({
        path: error.instancePath || "/",
        message: error.message ?? "Value does not match the project schema.",
      }));
      throw new ProjectValidationError(issues);
    }
    const version4Project = migrateV3ToV4(version3Project);
    if (!validateSchemaV4(version4Project)) {
      const issues = (validateSchemaV4.errors ?? []).map((error) => ({
        path: error.instancePath || "/",
        message: error.message ?? "Value does not match the project schema.",
      }));
      throw new ProjectValidationError(issues);
    }
    project = migrateV4ProjectToV6(version4Project);
  } else if (schemaVersion === 3) {
    if (!validateSchemaV3(candidate)) {
      const issues = (validateSchemaV3.errors ?? []).map((error) => ({
        path: error.instancePath || "/",
        message: error.message ?? "Value does not match the project schema.",
      }));
      throw new ProjectValidationError(issues);
    }
    const version4Project = migrateV3ToV4(candidate);
    if (!validateSchemaV4(version4Project)) {
      const issues = (validateSchemaV4.errors ?? []).map((error) => ({
        path: error.instancePath || "/",
        message: error.message ?? "Value does not match the project schema.",
      }));
      throw new ProjectValidationError(issues);
    }
    project = migrateV4ProjectToV6(version4Project);
  } else if (schemaVersion === 4) {
    if (!validateSchemaV4(candidate)) {
      const issues = (validateSchemaV4.errors ?? []).map((error) => ({
        path: error.instancePath || "/",
        message: error.message ?? "Value does not match the project schema.",
      }));
      throw new ProjectValidationError(issues);
    }
    project = migrateV4ProjectToV6(candidate);
  } else if (schemaVersion === 5) {
    if (!validateSchemaV5(candidate)) {
      const issues = (validateSchemaV5.errors ?? []).map((error) => ({
        path: error.instancePath || "/",
        message: error.message ?? "Value does not match the project schema.",
      }));
      throw new ProjectValidationError(issues);
    }
    project = migrateV5ToV6(candidate);
  } else if (schemaVersion === 6) {
    if (!validateSchemaV6(candidate)) {
      const issues = (validateSchemaV6.errors ?? []).map((error) => ({
        path: error.instancePath || "/",
        message: error.message ?? "Value does not match the project schema.",
      }));
      throw new ProjectValidationError(issues);
    }
    project = migrateV6ToV7(candidate);
  } else {
    if (!validateSchemaV7(candidate)) {
      const issues = (validateSchemaV7.errors ?? []).map((error) => ({
        path: error.instancePath || "/",
        message: error.message ?? "Value does not match the project schema.",
      }));
      throw new ProjectValidationError(issues);
    }
    project = candidate;
  }
  const currentProject = project.schemaVersion === 6 ? migrateV6ToV7(project) : project;
  if (!validateSchemaV7(currentProject)) {
    const issues = (validateSchemaV7.errors ?? []).map((error) => ({
      path: error.instancePath || "/",
      message: error.message ?? "Value does not match the project schema.",
    }));
    throw new ProjectValidationError(issues);
  }

  const referenceIssues = validateReferences(currentProject);
  const hardwareIssues = currentProject.devices.flatMap((device, index) => validateDeviceHardware(device, index));
  const issues = [...referenceIssues, ...hardwareIssues];
  if (issues.length > 0) {
    throw new ProjectValidationError(issues);
  }
  return currentProject;
}
