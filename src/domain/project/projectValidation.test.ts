import { describe, expect, it } from "vitest";
import exampleProjectJson from "../../../examples/first-network-scenario.json";
import {
  ProjectDocumentError,
  ProjectValidationError,
  validateProjectDocument,
} from "./projectValidation";
import {
  parseProjectDocument,
  parseProjectDocumentWithMigration,
  serializeProjectDocument,
} from "./projectSerialization";
import {
  migrateV1ToV2,
  migrateV2ToV3,
  migrateV3ToV4,
  migrateV4ToV5,
} from "./projectMigration";
import type { LegacyProjectDocument, ProjectDocumentV4, ProjectDocumentV6 } from "./types";
import { generateMacAddress } from "../network/macAddress";

describe("NETLAB DC project validation", () => {
  it("migrates the approved v1 example without changing network identities", () => {
    const migrated = validateProjectDocument(exampleProjectJson);
    expect(migrated.schemaVersion).toBe(7);
    expect(migrated.devices[0].interfaces[0].ipv4Mode).toBe("static");
    expect(migrated.devices).toHaveLength(3);
    expect(migrated.devices.map(({ id }) => id)).toEqual(["device-pc-a", "device-switch-1", "device-pc-b"]);
    exampleProjectJson.devices.forEach((legacyDevice, index) => {
      const currentInterfaces = new Map(migrated.devices[index].interfaces.map((networkInterface) => [
        networkInterface.id,
        networkInterface,
      ]));
      legacyDevice.interfaces.forEach((legacyInterface) => {
        expect(currentInterfaces.get(legacyInterface.id)?.macAddress).toBe(legacyInterface.macAddress);
      });
    });
    expect(migrated.devices[0].interfaces[0].macAddress).toBe("02:BF:0E:14:D9:4B");
    expect(migrated.connections.map(({ id }) => id)).toEqual(exampleProjectJson.connections.map(({ id }) => id));
    expect(migrated.connections[0].endpointA.interfaceId).toBe("if-pc-a-eth0");
    expect(migrated.presentation.devicePositions).toEqual(exampleProjectJson.presentation.devicePositions);
    expect(migrated.presentation.viewport).toEqual(exampleProjectJson.presentation.viewport);
    expect(migrated.devices.every(({ hardware }) => hardware.poweredOn)).toBe(true);
  });

  it("migrates v2 projects to v7 without changing topology identities", () => {
    const projectV2 = migrateV1ToV2(exampleProjectJson as LegacyProjectDocument);

    const migrated = validateProjectDocument(projectV2);

    expect(migrated.schemaVersion).toBe(7);
    expect(migrated.devices.map(({ id }) => id)).toEqual(projectV2.devices.map(({ id }) => id));
    projectV2.devices.forEach((legacyDevice, index) => {
      const currentInterfaces = new Map(migrated.devices[index].interfaces.map((networkInterface) => [
        networkInterface.id,
        networkInterface,
      ]));
      legacyDevice.interfaces.forEach((legacyInterface) => {
        expect(currentInterfaces.get(legacyInterface.id)?.macAddress).toBe(legacyInterface.macAddress);
      });
    });
    expect(migrated.connections.map(({ id, endpointA, endpointB }) => ({ id, endpointA, endpointB })))
      .toEqual(projectV2.connections.map(({ id, endpointA, endpointB }) => ({ id, endpointA, endpointB })));
    expect(migrated.presentation).toEqual(projectV2.presentation);
    expect(migrated.devices.every(({ hardware }) => hardware.poweredOn)).toBe(true);
  });

  it("migrates v4 fixed network positions into installed transceivers without changing cables or interface identities", () => {
    const version2 = migrateV1ToV2(exampleProjectJson as LegacyProjectDocument);
    const version3 = migrateV2ToV3(version2);
    const legacyV4 = migrateV3ToV4(version3);
    const switchDevice = legacyV4.devices.find((device) => device.kind === "ethernet-switch");
    const pcDevice = legacyV4.devices.find((device) => device.kind === "pc");
    if (!switchDevice || !pcDevice) {
      throw new Error("Migration fixture is missing the expected switch or PC.");
    }

    const oldSfpSlot = switchDevice.hardware.slots[0];
    const addedPortId = "port-v4-sfp-existing";
    const addedInterfaceId = "if-v4-sfp-existing";
    const addedModuleId = "module-v4-sfp-existing";
    const version4: ProjectDocumentV4 = {
      ...legacyV4,
      devices: legacyV4.devices.map((device) => device.id !== switchDevice.id ? device : ({
        ...device,
        ports: [...device.ports, {
          id: addedPortId,
          label: "SFP 1/1 LC Duplex",
          media: "ethernet",
          connector: "lc",
          medium: "fiber",
          fiberMode: "multimode",
          speedMbps: 1000,
          interfaceId: addedInterfaceId,
          moduleInstanceId: addedModuleId,
        }],
        interfaces: [...device.interfaces, {
          id: addedInterfaceId,
          name: "SFP 1/1 LC Duplex",
          physicalPortId: addedPortId,
          macAddress: generateMacAddress(legacyV4.metadata.projectId, addedInterfaceId),
          adminEnabled: true,
          ipv4: null,
          moduleInstanceId: addedModuleId,
        }],
        hardware: {
          ...device.hardware,
          modules: [...device.hardware.modules, {
            id: addedModuleId,
            modelId: "sfp-1g-fiber-single",
            slotId: oldSfpSlot.id,
          }],
        },
      })),
    };

    const migrated = validateProjectDocument(version4);
    const migratedFromV5 = validateProjectDocument(migrateV4ToV5(version4));
    const parsedV4 = parseProjectDocumentWithMigration(JSON.stringify(version4));
    const migratedSwitch = migrated.devices.find((device) => device.id === switchDevice.id);
    const migratedPc = migrated.devices.find((device) => device.id === pcDevice.id);

    expect(migrated.schemaVersion).toBe(7);
    expect(parsedV4.wasMigrated).toBe(true);
    expect(parsedV4.project).toEqual(migrated);
    version4.devices.forEach((legacyDevice, index) => {
      const currentInterfaces = new Map(migrated.devices[index].interfaces.map((networkInterface) => [
        networkInterface.id,
        networkInterface,
      ]));
      legacyDevice.interfaces.forEach((legacyInterface) => {
        expect(currentInterfaces.get(legacyInterface.id)?.macAddress).toBe(legacyInterface.macAddress);
      });
    });
    expect(migratedSwitch?.hardware.slots.filter((slot) => slot.slotType === "sfp")).toHaveLength(12);
    expect(migratedSwitch?.hardware.slots.filter((slot) => slot.slotType === "sfp-plus")).toHaveLength(4);
    expect(migratedSwitch?.hardware.modules.find(({ id }) => id === addedModuleId))
      .toMatchObject({ modelId: "sfp-1g-sx", slotId: oldSfpSlot.id });
    expect(migratedSwitch?.ports.find(({ id }) => id === addedPortId)?.moduleInstanceId).toBe(addedModuleId);
    expect(migratedPc?.hardware.modules[0].modelId).toBe("nic-1g-rj45-single");
    expect(migrated.connections.map(({ id, endpointA, endpointB }) => ({ id, endpointA, endpointB })))
      .toEqual(version4.connections.map(({ id, endpointA, endpointB }) => ({ id, endpointA, endpointB })));
    expect(migratedFromV5).toEqual(migrated);
    expect(migrated.presentation).toEqual(version4.presentation);
    expect(migrated.devices.every(({ hardware }) => hardware.poweredOn)).toBe(true);
  });

  it("migrates v6 IPv4 settings to static mode without changing their values", () => {
    const currentProject = parseProjectDocument(JSON.stringify(exampleProjectJson));
    const projectV6 = {
      ...currentProject,
      schemaVersion: 6 as const,
      devices: currentProject.devices.map((device) => ({
        ...device,
        interfaces: device.interfaces.map((networkInterface) => {
          const legacyInterface = { ...networkInterface };
          delete legacyInterface.ipv4Mode;
          return legacyInterface;
        }),
      })),
    } satisfies ProjectDocumentV6;

    const migrated = validateProjectDocument(projectV6);

    expect(migrated.schemaVersion).toBe(7);
    expect(migrated.devices[0].interfaces[0].ipv4Mode).toBe("static");
    expect(migrated.devices[0].interfaces[0].ipv4).toEqual(currentProject.devices[0].interfaces[0].ipv4);
  });

  it("rejects malformed MAC addresses with a schema path", () => {
    const project = parseProjectDocument(JSON.stringify(exampleProjectJson));
    project.devices[0].interfaces[0].macAddress = "02:00:00:00:00:0g";

    expect(() => validateProjectDocument(project)).toThrow(ProjectValidationError);
    expect(() => validateProjectDocument(project)).toThrow("/devices/0/interfaces/0/macAddress");
  });

  it("rejects duplicate interface MAC addresses across devices", () => {
    const project = parseProjectDocument(JSON.stringify(exampleProjectJson));
    project.devices[1].interfaces[0].macAddress = project.devices[0].interfaces[0].macAddress;

    expect(() => validateProjectDocument(project)).toThrow(/Duplicate MAC address/);
  });

  it("rejects duplicate configured IPv4 interface addresses", () => {
    const project = parseProjectDocument(JSON.stringify(exampleProjectJson));
    const secondPc = project.devices[2];
    const firstPc = project.devices[0];
    if (
      secondPc.kind !== "pc" ||
      secondPc.interfaces[0].ipv4 === null ||
      firstPc.kind !== "pc" ||
      firstPc.interfaces[0].ipv4 === null
    ) {
      throw new Error("Example project PC interface configuration is missing.");
    }
    secondPc.interfaces[0].ipv4.address = firstPc.interfaces[0].ipv4.address;

    expect(() => validateProjectDocument(project)).toThrow(/IPv4 address is already assigned/);
  });

  it("rejects IPv4 network and broadcast addresses in persisted interface configuration", () => {
    const project = parseProjectDocument(JSON.stringify(exampleProjectJson));
    const networkInterface = project.devices[0].interfaces[0];
    if (!networkInterface.ipv4) {
      throw new Error("Example project PC interface configuration is missing.");
    }
    networkInterface.ipv4 = {
      ...networkInterface.ipv4,
      address: "192.0.2.0",
      prefixLength: 24,
    };

    expect(() => validateProjectDocument(project)).toThrow(/network or broadcast address/);
  });

  it("rejects connections that reference an unknown interface", () => {
    const project = parseProjectDocument(JSON.stringify(exampleProjectJson));
    project.connections[0].endpointA.interfaceId = "missing-interface";

    expect(() => validateProjectDocument(project)).toThrow(/Interface "missing-interface" does not exist/);
  });

  it("preserves existing cables when an interface is administratively disabled", () => {
    const project = parseProjectDocument(JSON.stringify(exampleProjectJson));
    project.devices[0].interfaces[0].adminEnabled = false;

    const validated = validateProjectDocument(project);

    expect(validated.devices[0].interfaces[0].adminEnabled).toBe(false);
    expect(validated.connections).toEqual(project.connections);
  });

  it("rejects a physical port used by more than one connection", () => {
    const project = parseProjectDocument(JSON.stringify(exampleProjectJson));
    project.connections[1].endpointA = { ...project.connections[0].endpointB };

    expect(() => validateProjectDocument(project)).toThrow(/Interface is already connected/);
  });

  it("reports unsupported schema versions instead of treating them as version 3", () => {
    const futureProject = { ...exampleProjectJson, schemaVersion: 99 };

    expect(() => validateProjectDocument(futureProject)).toThrow(ProjectDocumentError);
    expect(() => validateProjectDocument(futureProject)).toThrow(/supports version 7/);
  });

  it("rejects malformed JSON and preserves complete configuration through serialization", () => {
    expect(() => parseProjectDocument("{")).toThrow(/Unable to parse project JSON/);

    const original = parseProjectDocument(JSON.stringify(exampleProjectJson));
    original.devices[0].hardware.poweredOn = false;
    const restored = parseProjectDocument(serializeProjectDocument(original));
    expect(restored).toEqual(original);
    expect(restored.devices[1].configuration).toEqual(original.devices[1].configuration);
    expect(restored.devices[0].interfaces[0].macAddress).toBe(original.devices[0].interfaces[0].macAddress);
    expect(restored.devices[0].hardware.poweredOn).toBe(false);
  });
});
