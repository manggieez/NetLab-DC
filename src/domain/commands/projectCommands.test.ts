import { describe, expect, it } from "vitest";
import { createProjectDocument } from "../../features/projects/projectLifecycle";
import type { ProjectDocument } from "../project/types";
import {
  createAutomaticConnectionCommand,
  createConnectionCommand,
  createDeviceCommand,
  deleteDeviceCommand,
  installModuleCommand,
  moveDeviceCommand,
  removeModuleCommand,
  renameDeviceCommand,
  setDevicePowerCommand,
  setInterfaceIpv4Command,
  setSimulationDisplayRateCommand,
} from "./projectCommands";

function makeIds() {
  let next = 0;
  return () => `test-${++next}`;
}

function addDevices() {
  const idGenerator = makeIds();
  let project: ProjectDocument = createProjectDocument("Commands", "", "project-commands");
  project = createDeviceCommand(project, "router-basic-v1", { x: 0, y: 0 }, { idGenerator });
  project = createDeviceCommand(project, "pc-basic-v1", { x: 300, y: 0 }, { idGenerator });
  const router = project.devices[0];
  project = setDevicePowerCommand(project, router.id, false);
  project = installModuleCommand(
    project,
    router.id,
    router.hardware.slots[0].id,
    "sfp-1g-base-t",
    idGenerator,
  );
  project = setDevicePowerCommand(project, router.id, true);
  return {
    project,
    idGenerator,
    routerInterface: project.devices[0].interfaces.find((networkInterface) =>
      networkInterface.moduleInstanceId === project.devices[0].hardware.modules[0].id,
    )!,
  };
}

describe("topology domain commands", () => {
  it("moves and renames a device without changing interface MAC identities", () => {
    const { project } = addDevices();
    const device = project.devices[0];
    const macAddresses = device.interfaces.map((networkInterface) => networkInterface.macAddress);

    const moved = moveDeviceCommand(project, device.id, { x: 40, y: 80 });
    const renamed = renameDeviceCommand(moved, device.id, "Core Router");

    expect(renamed.presentation.devicePositions[device.id]).toEqual({ x: 40, y: 80 });
    expect(renamed.devices[0].name).toBe("Core Router");
    expect(renamed.devices[0].interfaces.map((networkInterface) => networkInterface.macAddress)).toEqual(macAddresses);
  });

  it("persists power changes and requires devices to be off for module changes", () => {
    const { project, idGenerator } = addDevices();
    const router = project.devices[0];
    expect(() => installModuleCommand(
      project,
      router.id,
      router.hardware.slots[1].id,
      "sfp-1g-base-t",
      idGenerator,
    )).toThrow(/Power off device/);

    const poweredOff = setDevicePowerCommand(project, router.id, false);
    expect(poweredOff.devices[0].hardware.poweredOn).toBe(false);
    const installed = installModuleCommand(
      poweredOff,
      router.id,
      router.hardware.slots[1].id,
      "sfp-1g-base-t",
      idGenerator,
    );
    expect(installed.devices[0].hardware.modules).toHaveLength(2);
    const poweredOnWithModule = setDevicePowerCommand(installed, router.id, true);
    expect(() => removeModuleCommand(
      poweredOnWithModule,
      router.id,
      poweredOnWithModule.devices[0].hardware.modules[0].id,
    )).toThrow(/Power off device/);
    expect(() => setDevicePowerCommand(project, "missing-device", false)).toThrow(/does not exist/);
    expect(setDevicePowerCommand(poweredOff, router.id, false)).toBe(poweredOff);
  });

  it("configures and clears interface IPv4 settings without changing interface identity", () => {
    const { project } = addDevices();
    const pc = project.devices[1];
    const networkInterface = pc.interfaces[0];
    const configured = setInterfaceIpv4Command(project, pc.id, networkInterface.id, {
      address: "192.0.2.10",
      prefixLength: 24,
      defaultGateway: "192.0.2.1",
    });
    expect(configured.devices[1].interfaces[0]).toMatchObject({
      id: networkInterface.id,
      macAddress: networkInterface.macAddress,
      ipv4: { address: "192.0.2.10", prefixLength: 24, defaultGateway: "192.0.2.1" },
    });
    expect(() => setInterfaceIpv4Command(configured, pc.id, networkInterface.id, {
      address: "192.0.2.255",
      prefixLength: 24,
    })).toThrow(/network or broadcast/);
    expect(() => setInterfaceIpv4Command(configured, pc.id, networkInterface.id, {
      address: "192.0.2.10",
      prefixLength: 24,
      defaultGateway: "192.0.3.1",
    })).toThrow(/default gateway must be in/);
    expect(setInterfaceIpv4Command(configured, pc.id, networkInterface.id, null).devices[1].interfaces[0].ipv4)
      .toBeNull();
  });

  it("persists only valid simulation event rates", () => {
    const { project } = addDevices();
    expect(setSimulationDisplayRateCommand(project, 20).simulation.realtimeDisplayRate).toBe(20);
    expect(() => setSimulationDisplayRateCommand(project, 0)).toThrow(/greater than 0/);
    expect(() => setSimulationDisplayRateCommand(project, 101)).toThrow(/no more than 100/);
  });

  it("creates interface-addressed connections and rejects invalid or occupied endpoints", () => {
    const { project, idGenerator, routerInterface } = addDevices();
    const router = project.devices[0];
    const pc = project.devices[1];
    const endpoints = [
      { deviceId: router.id, interfaceId: routerInterface.id },
      { deviceId: pc.id, interfaceId: pc.interfaces[0].id },
    ] as const;
    const connected = createConnectionCommand(project, endpoints[0], endpoints[1], idGenerator);

    expect(connected.connections[0].endpointA.interfaceId).toBe(routerInterface.id);
    expect(() => createConnectionCommand(project, endpoints[0], endpoints[0], idGenerator)).toThrow(/different devices/);
    expect(() => createConnectionCommand(connected, endpoints[0], endpoints[1], idGenerator)).toThrow(/already connected/);
    const disabledPc = {
      ...pc,
      interfaces: pc.interfaces.map((networkInterface) => ({ ...networkInterface, adminEnabled: false })),
    };
    const disabledProject = {
      ...project,
      devices: [router, disabledPc],
    };
    expect(() => createConnectionCommand(disabledProject, endpoints[0], endpoints[1], idGenerator))
      .toThrow(/Administratively disabled/);
  });

  it("automatically selects a free Ethernet pair and the standard straight-through cable", () => {
    const { project, idGenerator } = addDevices();
    const router = project.devices[0];
    const pc = project.devices[1];
    const connected = createAutomaticConnectionCommand(project, router.id, pc.id, idGenerator);

    expect(connected.connections).toHaveLength(1);
    expect(connected.connections[0]).toMatchObject({
      cableTypeId: "copper-straight-through",
      endpointA: { deviceId: router.id },
      endpointB: { deviceId: pc.id },
    });
    expect(() => createAutomaticConnectionCommand(connected, router.id, pc.id, idGenerator))
      .toThrow(/No compatible, available interface pair/);
  });

  it("blocks removal of connected/configured module interfaces and allows clean removal", () => {
    const { project, idGenerator } = addDevices();
    const router = project.devices[0];
    let updated = installModuleCommand(
      setDevicePowerCommand(project, router.id, false),
      router.id,
      router.hardware.slots[1].id,
      "sfp-1g-base-t",
      idGenerator,
    );
    const installedRouter = updated.devices[0];
    const module = installedRouter.hardware.modules[1];
    const pc = updated.devices[1];
    updated = createConnectionCommand(
      updated,
      {
        deviceId: installedRouter.id,
        interfaceId: installedRouter.interfaces.find((networkInterface) =>
          networkInterface.moduleInstanceId === module.id,
        )!.id,
      },
      { deviceId: pc.id, interfaceId: pc.interfaces[0].id },
      idGenerator,
    );
    expect(() => removeModuleCommand(updated, installedRouter.id, module.id)).toThrow(/remove its cables/);

    updated = {
      ...updated,
      connections: [],
      devices: updated.devices.map((device) =>
        device.id === installedRouter.id
          ? {
              ...device,
              interfaces: device.interfaces.map((networkInterface) =>
                networkInterface.moduleInstanceId === module.id
                  ? { ...networkInterface, adminEnabled: false }
                  : networkInterface,
              ),
            }
          : device,
      ),
    };
    expect(() => removeModuleCommand(updated, installedRouter.id, module.id)).toThrow(/configuration/);

    updated = {
      ...updated,
      devices: updated.devices.map((device) =>
        device.id === installedRouter.id
          ? {
              ...device,
              interfaces: device.interfaces.map((networkInterface) =>
                networkInterface.moduleInstanceId === module.id
                  ? {
                      ...networkInterface,
                      adminEnabled: true,
                      ipv4: { address: "192.0.2.10", prefixLength: 24 },
                    }
                  : networkInterface,
              ),
            }
          : device,
      ),
    };
    expect(() => removeModuleCommand(updated, installedRouter.id, module.id)).toThrow(/configuration/);

    updated = {
      ...updated,
      devices: updated.devices.map((device) =>
        device.id === installedRouter.id
          ? {
              ...device,
              interfaces: device.interfaces.map((networkInterface) =>
                networkInterface.moduleInstanceId === module.id
                  ? { ...networkInterface, ipv4: null }
                  : networkInterface,
              ),
            }
          : device,
      ),
    };
    const removed = removeModuleCommand(updated, installedRouter.id, module.id);
    expect(removed.devices[0].ports).toHaveLength(router.ports.length);
    expect(removed.devices[0].interfaces).toHaveLength(router.interfaces.length);
    expect(removed.devices[0].hardware.modules).toHaveLength(1);

    const reinstalled = installModuleCommand(
      removed,
      installedRouter.id,
      installedRouter.hardware.slots[1].id,
      "sfp-1g-base-t",
      idGenerator,
    );
    const priorModuleInterface = installedRouter.interfaces.find((networkInterface) =>
      networkInterface.moduleInstanceId === module.id,
    )!;
    const reinstalledModuleInterface = reinstalled.devices[0].interfaces.find((networkInterface) =>
      networkInterface.moduleInstanceId === reinstalled.devices[0].hardware.modules[1].id,
    )!;
    expect(reinstalledModuleInterface.id).not.toBe(priorModuleInterface.id);
    expect(reinstalledModuleInterface.macAddress).not.toBe(priorModuleInterface.macAddress);
  });

  it("allows clean NIC replacement and allocates new interface identities", () => {
    const { project, idGenerator } = addDevices();
    const pc = project.devices[1];
    const poweredOff = setDevicePowerCommand(project, pc.id, false);
    const defaultModule = pc.hardware.modules[0];
    const removed = removeModuleCommand(poweredOff, pc.id, defaultModule.id);
    expect(removed.devices[1].interfaces).toHaveLength(0);

    const replacement = installModuleCommand(
      removed,
      pc.id,
      pc.hardware.slots[0].id,
      "nic-1g-rj45-quad",
      idGenerator,
    );
    const replacementPc = replacement.devices[1];
    expect(replacementPc.interfaces).toHaveLength(4);
    expect(replacementPc.interfaces.map(({ id }) => id)).not.toContain(pc.interfaces[0].id);
    expect(replacementPc.interfaces.map(({ macAddress }) => macAddress)).not.toContain(pc.interfaces[0].macAddress);
  });

  it("rejects incompatible media and modules on devices without compatible slots", () => {
    const { project, idGenerator } = addDevices();
    const router = project.devices[0];
    const pc = project.devices[1];
    const poweredOffProject = setDevicePowerCommand(project, router.id, false);
    const fiberRouter = installModuleCommand(
      poweredOffProject,
      router.id,
      router.hardware.slots[1].id,
      "sfp-1g-sx",
      idGenerator,
    );
    const moduleInterface = fiberRouter.devices[0].interfaces.find((networkInterface) =>
      networkInterface.moduleInstanceId === fiberRouter.devices[0].hardware.modules[1].id,
    )!;
    expect(() => createConnectionCommand(
      fiberRouter,
      { deviceId: router.id, interfaceId: moduleInterface.id },
      { deviceId: pc.id, interfaceId: pc.interfaces[0].id },
      idGenerator,
    )).toThrow(/Incompatible interfaces/);
    const poweredOffPcProject = setDevicePowerCommand(project, pc.id, false);
    expect(() => installModuleCommand(
      poweredOffPcProject,
      pc.id,
      "missing-slot",
      "sfp-1g-base-t",
      idGenerator,
    )).toThrow(/does not exist/);

    const incompatibleRouter = {
      ...router,
      hardware: {
        ...router.hardware,
        poweredOn: false,
        slots: router.hardware.slots.map((slot) => ({
          ...slot,
          compatibleModuleIds: [],
        })),
      },
    };
    const incompatibleProject = {
      ...project,
      devices: [incompatibleRouter, pc],
    };
    expect(() => installModuleCommand(
      incompatibleProject,
      router.id,
      router.hardware.slots[1].id,
      "sfp-1g-base-t",
      idGenerator,
    )).toThrow(/not compatible/);
  });

  it("requires explicit connection cleanup before deleting a device", () => {
    const { project, idGenerator, routerInterface } = addDevices();
    const router = project.devices[0];
    const pc = project.devices[1];
    const connected = createConnectionCommand(
      project,
      { deviceId: router.id, interfaceId: routerInterface.id },
      { deviceId: pc.id, interfaceId: pc.interfaces[0].id },
      idGenerator,
    );

    expect(() => deleteDeviceCommand(connected, router.id)).toThrow(/confirm removal/);
    const deleted = deleteDeviceCommand(connected, router.id, true);
    expect(deleted.devices.map((device) => device.id)).toEqual([pc.id]);
    expect(deleted.connections).toEqual([]);
    expect(deleted.presentation.devicePositions[router.id]).toBeUndefined();
  });
});
