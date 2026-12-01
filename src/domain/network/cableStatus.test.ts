import { describe, expect, it } from "vitest";
import exampleProjectJson from "../../../examples/first-network-scenario.json";
import { createProjectDocument } from "../../features/projects/projectLifecycle";
import {
  createConnectionCommand,
  createDeviceCommand,
  installModuleCommand,
  setDevicePowerCommand,
} from "../commands/projectCommands";
import { parseProjectDocument } from "../project/projectSerialization";
import type { ProjectDocument } from "../project/types";
import {
  evaluateCableStatus,
  evaluateDeviceStatuses,
  getCableDiagnosticSummary,
  getCableStatusGuidance,
} from "./cableStatus";

function getProject() {
  return parseProjectDocument(JSON.stringify(exampleProjectJson));
}

function makeRouterPcConnection() {
  let nextId = 0;
  const idGenerator = () => `status-${++nextId}`;
  let project: ProjectDocument = createProjectDocument("Router and PC", "", "project-router-pc-status");
  project = createDeviceCommand(project, "router-basic-v1", { x: 0, y: 0 }, { idGenerator });
  project = createDeviceCommand(project, "pc-basic-v1", { x: 300, y: 0 }, { idGenerator });

  const router = project.devices[0];
  const pc = project.devices[1];
  project = setDevicePowerCommand(project, router.id, false);
  project = installModuleCommand(
    project,
    router.id,
    router.hardware.slots[0].id,
    "sfp-1g-base-t",
    idGenerator,
  );
  project = setDevicePowerCommand(project, router.id, true);

  const installedRouter = project.devices[0];
  const routerInterface = installedRouter.interfaces.find((networkInterface) =>
    networkInterface.moduleInstanceId === installedRouter.hardware.modules[0].id,
  );
  if (!routerInterface) {
    throw new Error("The installed SFP transceiver did not create its network interface.");
  }
  const pcInterface = project.devices[1].interfaces[0];
  project = createConnectionCommand(
    project,
    { deviceId: installedRouter.id, interfaceId: routerInterface.id },
    { deviceId: pc.id, interfaceId: pcInterface.id },
    idGenerator,
  );
  return {
    project,
    connection: project.connections[0],
    router: installedRouter,
    pc: project.devices[1],
    routerInterface,
    pcInterface,
  };
}

function configureRouterPc(project: ProjectDocument, connection: ProjectDocument["connections"][number]) {
  return {
    ...project,
    devices: project.devices.map((device) => ({
      ...device,
      interfaces: device.interfaces.map((networkInterface) => {
        if (networkInterface.id === connection.endpointA.interfaceId) {
          return { ...networkInterface, ipv4: { address: "192.0.2.1", prefixLength: 24 } };
        }
        if (networkInterface.id === connection.endpointB.interfaceId) {
          return {
            ...networkInterface,
            ipv4: { address: "192.0.2.2", prefixLength: 24, defaultGateway: "192.0.2.1" },
          };
        }
        return networkInterface;
      }),
    })),
  };
}

describe("cable status evaluation", () => {
  it("keeps a physically established but unconfigured SFP-to-PC connection orange", () => {
    const { project, connection, router, pc, routerInterface, pcInterface } = makeRouterPcConnection();
    const status = evaluateCableStatus(project, connection, {
      configuration: "incomplete",
      reachability: "unknown",
    });

    expect(router.hardware.poweredOn).toBe(true);
    expect(pc.hardware.poweredOn).toBe(true);
    expect(routerInterface.adminEnabled).toBe(true);
    expect(routerInterface.ipv4).toBeNull();
    expect(pcInterface.ipv4).toBeNull();
    expect(connection.endpointA.interfaceId).toBe(routerInterface.id);
    expect(connection.endpointB.interfaceId).toBe(pcInterface.id);
    expect(status.endpointA.networkInterface?.id).toBe(routerInterface.id);
    expect(status.endpointA.port?.interfaceId).toBe(routerInterface.id);
    expect(status).toMatchObject({
      health: "warning",
      connectionPresent: true,
      administrative: "up",
      physicalLink: "up",
      operational: "up",
      configuration: "incomplete",
    });
  });

  it("keeps reachability unknown while reporting the evaluated physical link", () => {
    const { project, connection } = makeRouterPcConnection();
    const status = evaluateCableStatus(project, connection);

    expect(status).toMatchObject({
      health: "warning",
      connectionPresent: true,
      administrative: "up",
      physicalLink: "up",
      operational: "up",
      configuration: "incomplete",
      reachability: "unknown",
    });
  });

  it("reports incomplete internet or upstream connectivity as orange", () => {
    const { project, connection } = makeRouterPcConnection();
    const configuredProject = configureRouterPc(project, connection);
    const status = evaluateCableStatus(configuredProject, connection, {
      configuration: "complete",
      reachability: "unreachable",
      uplink: "down",
      downlink: "up",
    });

    expect(status.health).toBe("warning");
    expect(status.physicalLink).toBe("up");
    expect(status.reachability).toBe("unreachable");
    expect(status.uplink).toBe("down");
  });

  it("reports a missing gateway as orange when the physical link is up", () => {
    const { project, connection } = makeRouterPcConnection();
    const configuredProject = configureRouterPc(project, connection);
    const withoutGateway = {
      ...configuredProject,
      devices: configuredProject.devices.map((device) => ({
        ...device,
        interfaces: device.interfaces.map((networkInterface) =>
          networkInterface.id === connection.endpointB.interfaceId && networkInterface.ipv4
            ? {
                ...networkInterface,
                ipv4: {
                  address: networkInterface.ipv4.address,
                  prefixLength: networkInterface.ipv4.prefixLength,
                },
              }
            : networkInterface,
        ),
      })),
    };
    const status = evaluateCableStatus(withoutGateway, connection, {
      configuration: "incomplete",
      reachability: "unknown",
    });

    expect(status.health).toBe("warning");
    expect(status.physicalLink).toBe("up");
  });

  it("shows green only after the configured intended destination is verified", () => {
    const { project, connection } = makeRouterPcConnection();
    const configuredProject = configureRouterPc(project, connection);
    const status = evaluateCableStatus(configuredProject, connection, {
      configuration: "complete",
      reachability: "reachable",
      uplink: "up",
      downlink: "up",
    });

    expect(status.health).toBe("healthy");
  });

  it("keeps a powered-off device red without conflating power and admin state", () => {
    const { project, connection, router } = makeRouterPcConnection();
    const poweredOff = setDevicePowerCommand(project, router.id, false);
    const status = evaluateCableStatus(poweredOff, connection, {
      configuration: "complete",
      reachability: "reachable",
    });

    expect(status.health).toBe("down");
    expect(status.endpointA.poweredOn).toBe(false);
    expect(status.endpointA.administrative).toBe("up");
    expect(status.endpointA.operational).toBe("down");
  });

  it("reports a missing installed transceiver mapping as an unavailable endpoint", () => {
    const { project, connection, router } = makeRouterPcConnection();
    const withoutInstalledModule = {
      ...project,
      devices: project.devices.map((device) =>
        device.id === router.id
          ? { ...device, hardware: { ...device.hardware, modules: [] } }
          : device,
      ),
    };
    const status = evaluateCableStatus(withoutInstalledModule, connection, {
      configuration: "complete",
      reachability: "reachable",
    });

    expect(status.connectionPresent).toBe(false);
    expect(status.endpointA.mappingValid).toBe(false);
    expect(status.health).toBe("down");
  });

  it("rejects a physical link when endpoint port speeds cannot negotiate", () => {
    const { project, connection, router } = makeRouterPcConnection();
    const poweredOff = setDevicePowerCommand(project, router.id, false);
    const currentRouter = poweredOff.devices.find((device) => device.id === router.id);
    const sfpPlusSlot = currentRouter?.hardware.slots.find((slot) => slot.slotType === "sfp-plus");
    if (!currentRouter || !sfpPlusSlot) {
      throw new Error("The router has no available SFP+ slot.");
    }
    let moduleId = 0;
    const withTenGigabitModule = installModuleCommand(
      poweredOff,
      router.id,
      sfpPlusSlot.id,
      "sfp-plus-10g-base-t",
      () => `status-10g-${++moduleId}`,
    );
    const poweredOn = setDevicePowerCommand(withTenGigabitModule, router.id, true);
    const tenGigabitModule = poweredOn.devices
      .find((device) => device.id === router.id)
      ?.hardware.modules.find((module) => module.modelId === "sfp-plus-10g-base-t");
    const tenGigabitInterface = poweredOn.devices
      .find((device) => device.id === router.id)
      ?.interfaces.find((networkInterface) => networkInterface.moduleInstanceId === tenGigabitModule?.id);
    if (!tenGigabitInterface) {
      throw new Error("The 10G transceiver did not create its interface.");
    }
    const mismatchedConnection = {
      ...connection,
      cableTypeId: "cat6a-ethernet",
      endpointA: { deviceId: router.id, interfaceId: tenGigabitInterface.id },
    };
    const mismatchedSpeedProject = {
      ...poweredOn,
      connections: [mismatchedConnection],
    };
    const status = evaluateCableStatus(mismatchedSpeedProject, mismatchedConnection, {
      configuration: "complete",
      reachability: "reachable",
    });

    expect(status.connectionPresent).toBe(true);
    expect(status.compatibilityIssue).toMatch(/speeds .* do not match/i);
    expect(status.physicalLink).toBe("down");
    expect(status.health).toBe("down");
  });

  it("keeps an administratively disabled interface red", () => {
    const { project, connection, routerInterface } = makeRouterPcConnection();
    const disabled = {
      ...project,
      devices: project.devices.map((device) => ({
        ...device,
        interfaces: device.interfaces.map((networkInterface) =>
          networkInterface.id === routerInterface.id
            ? { ...networkInterface, adminEnabled: false }
            : networkInterface,
        ),
      })),
    };

    expect(evaluateCableStatus(disabled, connection, {
      configuration: "complete",
      reachability: "reachable",
    }).health).toBe("down");
  });

  it("reports a physically disconnected cable as red", () => {
    const { project, connection } = makeRouterPcConnection();
    const disconnectedProject = { ...project, connections: [] };
    const status = evaluateCableStatus(disconnectedProject, connection, {
      configuration: "incomplete",
      reachability: "unknown",
    });

    expect(status.health).toBe("down");
    expect(status.physicalLink).toBe("down");
  });

  it("reports active physical Ethernet links as warnings until reachability is verified", () => {
    const project = getProject();
    const connection = project.connections[0];
    const status = evaluateCableStatus(project, connection);

    expect(status.connectionPresent).toBe(true);
    expect(status.administrative).toBe("up");
    expect(status.physicalLink).toBe("up");
    expect(status.operational).toBe("up");
    expect(status.reachability).toBe("unknown");
    expect(status.health).toBe("warning");
    expect(status.reasons.join(" ")).toMatch(/not been verified by a simulation/i);
  });

  it("reports disabled interfaces and powered-off devices as down", () => {
    const project = getProject();
    const connection = project.connections[0];
    const disabledEndpointId = connection.endpointA.interfaceId;
    const disabledProject = {
      ...project,
      devices: project.devices.map((device) => ({
        ...device,
        interfaces: device.interfaces.map((networkInterface) =>
          networkInterface.id === disabledEndpointId
            ? { ...networkInterface, adminEnabled: false }
            : networkInterface,
        ),
      })),
    };
    expect(evaluateCableStatus(disabledProject, connection)).toMatchObject({
      health: "down",
      administrative: "down",
      operational: "down",
    });

    const poweredOffProject = {
      ...project,
      devices: project.devices.map((device) =>
        device.id === connection.endpointB.deviceId
          ? { ...device, hardware: { ...device.hardware, poweredOn: false } }
          : device,
      ),
    };
    expect(evaluateCableStatus(poweredOffProject, connection)).toMatchObject({
      health: "down",
      administrative: "up",
    });
    expect(getCableDiagnosticSummary(evaluateCableStatus(poweredOffProject, connection)))
      .toContain("powered off");
    expect(evaluateDeviceStatuses(poweredOffProject).get(connection.endpointB.deviceId)?.diagnosticSummary)
      .toContain("powered off");
    expect(getCableStatusGuidance(evaluateCableStatus(poweredOffProject, connection)))
      .not.toContain("powered off");
  });

  it("reports unreachable configured destinations as warnings, not physical failures", () => {
    const project = getProject();
    const status = evaluateCableStatus(project, project.connections[0], {
      configuration: "complete",
      reachability: "unreachable",
    });

    expect(status.health).toBe("warning");
    expect(status.physicalLink).toBe("up");
    expect(status.reachability).toBe("unreachable");
  });

  it("reports incomplete configuration as a warning", () => {
    const project = getProject();
    const status = evaluateCableStatus(project, project.connections[0], {
      configuration: "incomplete",
      reachability: "unknown",
    });

    expect(status.health).toBe("warning");
    expect(status.physicalLink).toBe("up");
    expect(status.reasons.join(" ")).toMatch(/configuration is incomplete/i);
  });

  it("reports a cable with a missing endpoint as down", () => {
    const project = getProject();
    const connection = project.connections[0];
    const incompleteProject = {
      ...project,
      devices: project.devices.filter((device) => device.id !== connection.endpointB.deviceId),
    };

    expect(evaluateCableStatus(incompleteProject, connection)).toMatchObject({
      health: "down",
      connectionPresent: false,
      physicalLink: "down",
    });
  });

  it("requires verified link, configuration, and intended reachability before showing healthy", () => {
    const project = getProject();
    const connection = project.connections[0];
    const healthyRuntime = {
      configuration: "complete" as const,
      reachability: "reachable" as const,
      uplink: "up" as const,
      downlink: "up" as const,
      traffic: {
        source: "simulation" as const,
        aToBPacketsPerSecond: 12,
        bToAPacketsPerSecond: 0,
        aToBPackets: 24,
        bToAPackets: 0,
        linkSpeedMbps: 1000,
        utilizationPercent: 0.4,
      },
    };

    const status = evaluateCableStatus(project, connection, healthyRuntime);
    expect(status.health).toBe("healthy");
    expect(status.traffic?.aToBPacketsPerSecond).toBe(12);
    expect(status.traffic?.bToAPacketsPerSecond).toBe(0);

    const poweredOff = setDevicePowerCommand(project, connection.endpointA.deviceId, false);
    expect(evaluateCableStatus(poweredOff, connection, healthyRuntime).health).toBe("down");
  });

  it("keeps a reachable local LAN healthy without requiring internet reachability", () => {
    const project = getProject();
    const status = evaluateCableStatus(project, project.connections[0], {
      configuration: "complete",
      reachability: "reachable",
      uplink: "up",
      downlink: "up",
    });

    expect(status.health).toBe("healthy");
    expect(status.reachability).toBe("reachable");
  });

  it("summarizes all device connections so a healthy link cannot hide a failed one", () => {
    const project = getProject();
    const [healthyConnection, downConnection] = project.connections;
    const healthyRuntime = {
      configuration: "complete" as const,
      reachability: "reachable" as const,
      uplink: "up" as const,
      downlink: "up" as const,
    };
    const sharedDeviceId = healthyConnection.endpointB.deviceId;
    const failedDeviceId = downConnection.endpointA.deviceId === sharedDeviceId
      ? downConnection.endpointB.deviceId
      : downConnection.endpointA.deviceId;
    const failedProject = setDevicePowerCommand(project, failedDeviceId, false);
    const statuses = evaluateDeviceStatuses(failedProject, {
      [healthyConnection.id]: healthyRuntime,
      [downConnection.id]: healthyRuntime,
    });
    const summary = statuses.get(sharedDeviceId);

    expect(summary).toMatchObject({
      health: "down",
      connectionCount: 2,
      healthyCount: 1,
      warningCount: 0,
      downCount: 1,
    });
    expect(summary?.diagnosticSummary).toBe("A connected physical interface is unavailable.");
  });
});
