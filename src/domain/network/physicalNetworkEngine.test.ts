import { describe, expect, it } from "vitest";
import {
  createConnectionCommand,
  createDeviceCommand,
  installModuleCommand,
  setDevicePowerCommand,
  setInterfaceAdminStateCommand,
} from "../commands/projectCommands";
import { createProjectDocument } from "../../features/projects/projectLifecycle";
import { parseProjectDocument, serializeProjectDocument } from "../project/projectSerialization";
import type { NetworkConnection, ProjectDocument } from "../project/types";
import { evaluateCableStatus } from "./cableStatus";
import { cableCatalog, getCableDefinition } from "./cableCatalog";
import { getEndpointCableIncompatibility } from "./connectionCompatibility";
import { PhysicalNetworkEngine } from "./physicalNetworkEngine";

function createRouterPcLink(projectId = "physical-link-test") {
  let project: ProjectDocument = createProjectDocument("Physical link test", "", projectId);
  let id = 0;
  const nextId = () => `physical-${++id}`;
  project = createDeviceCommand(project, "router-basic-v1", { x: 0, y: 0 }, { idGenerator: nextId });
  project = createDeviceCommand(project, "pc-basic-v1", { x: 300, y: 0 }, { idGenerator: nextId });
  const router = project.devices[0];
  const pc = project.devices[1];
  project = setDevicePowerCommand(project, router.id, false);
  project = installModuleCommand(
    project,
    router.id,
    router.hardware.slots[0].id,
    "sfp-1g-base-t",
    nextId,
  );
  project = setDevicePowerCommand(project, router.id, true);
  const installedRouter = project.devices.find((device) => device.id === router.id)!;
  const routerInterface = installedRouter.interfaces.find((networkInterface) =>
    networkInterface.moduleInstanceId === installedRouter.hardware.modules[0].id,
  )!;
  const pcInterface = pc.interfaces[0];
  project = createConnectionCommand(
    project,
    { deviceId: router.id, interfaceId: routerInterface.id },
    { deviceId: pc.id, interfaceId: pcInterface.id },
    nextId,
  );
  return {
    project,
    router: installedRouter,
    pc,
    routerInterface,
    pcInterface,
    connection: project.connections[0],
  };
}

function createPcPcLink() {
  let project: ProjectDocument = createProjectDocument("Direct PC link", "", "direct-pc-link-test");
  let id = 0;
  const nextId = () => `direct-pc-${++id}`;
  project = createDeviceCommand(project, "pc-basic-v1", { x: 0, y: 0 }, { name: "PC-A", idGenerator: nextId });
  project = createDeviceCommand(project, "pc-basic-v1", { x: 300, y: 0 }, { name: "PC-B", idGenerator: nextId });
  const pcA = project.devices[0];
  const pcB = project.devices[1];
  project = createConnectionCommand(
    project,
    { deviceId: pcA.id, interfaceId: pcA.interfaces[0].id },
    { deviceId: pcB.id, interfaceId: pcB.interfaces[0].id },
    nextId,
  );
  return {
    project,
    pcA,
    pcB,
    interfaceA: pcA.interfaces[0],
    interfaceB: pcB.interfaces[0],
    connection: project.connections[0],
  };
}

function addRouterPcPair(project: ProjectDocument, nextId: () => string) {
  project = createDeviceCommand(project, "router-basic-v1", { x: 0, y: 0 }, { idGenerator: nextId });
  project = createDeviceCommand(project, "pc-basic-v1", { x: 300, y: 0 }, { idGenerator: nextId });
  const router = project.devices[project.devices.length - 2];
  const pc = project.devices[project.devices.length - 1];
  project = setDevicePowerCommand(project, router.id, false);
  project = installModuleCommand(project, router.id, router.hardware.slots[0].id, "sfp-1g-base-t", nextId);
  project = setDevicePowerCommand(project, router.id, true);
  const installedRouter = project.devices.find((device) => device.id === router.id)!;
  const routerInterface = installedRouter.interfaces.find((networkInterface) =>
    networkInterface.moduleInstanceId === installedRouter.hardware.modules[0].id,
  )!;
  project = createConnectionCommand(
    project,
    { deviceId: router.id, interfaceId: routerInterface.id },
    { deviceId: pc.id, interfaceId: pc.interfaces[0].id },
    nextId,
  );
  return {
    project,
    router: installedRouter,
    pc,
    connection: project.connections[project.connections.length - 1],
  };
}

describe("physical network engine", () => {
  it("establishes a direct compatible PC Ethernet link independently of IP configuration", () => {
    const fixture = createPcPcLink();
    const snapshot = new PhysicalNetworkEngine().update(fixture.project);

    expect(fixture.connection.cableTypeId).toBe("copper-straight-through");
    expect(cableCatalog.some((cable) => cable.id === "copper-crossover")).toBe(false);
    expect(getCableDefinition("copper-crossover").name).toBe("Copper Straight-Through");
    expect(snapshot.connections.get(fixture.connection.id)).toMatchObject({
      physicalLinkState: "connected",
      operationalState: "up",
      negotiation: "auto-mdi-x",
      compatibilityIssue: null,
      endpointA: { available: true, poweredOn: true, administrative: "enabled" },
      endpointB: { available: true, poweredOn: true, administrative: "enabled" },
    });
    expect(snapshot.interfaces.get(fixture.interfaceA.id)).toMatchObject({
      availability: "available",
      operational: "up",
      physicalLink: "connected",
    });
    expect(snapshot.interfaces.get(fixture.interfaceB.id)).toMatchObject({
      availability: "available",
      operational: "up",
      physicalLink: "connected",
    });
    expect(evaluateCableStatus(fixture.project, fixture.connection)).toMatchObject({
      health: "warning",
      physicalLink: "up",
      operational: "up",
      configuration: "incomplete",
      reachability: "unknown",
    });
  });

  it("accepts straight-through links, preserves legacy crossover references, and rejects unsupported Auto-MDI/MDI-X", () => {
    const fixture = createPcPcLink();
    const legacyConnectionProject = {
      ...fixture.project,
      connections: fixture.project.connections.map((connection) => ({
        ...connection,
        cableTypeId: "copper-crossover",
      })),
    };
    const reopenedLegacyProject = parseProjectDocument(serializeProjectDocument(legacyConnectionProject));
    expect(reopenedLegacyProject.connections[0].cableTypeId).toBe("copper-crossover");
    expect(new PhysicalNetworkEngine().update(legacyConnectionProject).connections.get(fixture.connection.id))
      .toMatchObject({ physicalLinkState: "connected", operationalState: "up" });

    const portA = fixture.pcA.ports.find((port) => port.id === fixture.interfaceA.physicalPortId)!;
    const portB = fixture.pcB.ports.find((port) => port.id === fixture.interfaceB.physicalPortId)!;
    expect(getEndpointCableIncompatibility(
      getCableDefinition("copper-straight-through"),
      portA,
      portB,
      2,
      { first: false, second: true },
    )).toMatch(/Auto-MDI\/MDI-X support/);
  });

  it("fails a physical link for a disabled or powered-off endpoint", () => {
    const fixture = createPcPcLink();

    const disabled = setInterfaceAdminStateCommand(
      fixture.project,
      fixture.pcA.id,
      fixture.interfaceA.id,
      false,
    );
    expect(new PhysicalNetworkEngine().update(disabled).connections.get(fixture.connection.id)).toMatchObject({
      physicalLinkState: "failed",
      operationalState: "down",
    });

    const poweredOff = setDevicePowerCommand(fixture.project, fixture.pcB.id, false);
    expect(new PhysicalNetworkEngine().update(poweredOff).connections.get(fixture.connection.id)).toMatchObject({
      physicalLinkState: "failed",
      operationalState: "down",
    });

    const disconnected = { ...fixture.project, connections: [] };
    expect(new PhysicalNetworkEngine().update(disconnected).interfaces.get(fixture.interfaceA.id)).toMatchObject({
      physicalLink: "disconnected",
      operational: "down",
    });
  });

  it("evaluates physical Ethernet state from power, administrative state, hardware, and cable", () => {
    const fixture = createRouterPcLink();
    const engine = new PhysicalNetworkEngine();
    const initial = engine.update(fixture.project);

    expect(initial.connections.get(fixture.connection.id)).toMatchObject({
      physicalLinkState: "connected",
      operationalState: "up",
      negotiation: "auto-mdi-x",
      compatibilityIssue: null,
    });
    expect(initial.interfaces.get(fixture.routerInterface.id)).toMatchObject({
      availability: "available",
      administrative: "enabled",
      operational: "up",
      physicalLink: "connected",
      connectionId: fixture.connection.id,
    });

    const disabled = setInterfaceAdminStateCommand(
      fixture.project,
      fixture.router.id,
      fixture.routerInterface.id,
      false,
    );
    expect(engine.update(disabled).connections.get(fixture.connection.id)).toMatchObject({
      physicalLinkState: "failed",
      operationalState: "down",
    });
    expect(engine.update(disabled).interfaces.get(fixture.routerInterface.id)).toMatchObject({
      administrative: "disabled",
      operational: "down",
    });

    const poweredOff = setDevicePowerCommand(disabled, fixture.router.id, false);
    expect(engine.update(poweredOff).connections.get(fixture.connection.id)?.physicalLinkState).toBe("failed");
    const enabledWhileOff = setInterfaceAdminStateCommand(
      poweredOff,
      fixture.router.id,
      fixture.routerInterface.id,
      true,
    );
    expect(engine.update(enabledWhileOff).interfaces.get(fixture.routerInterface.id)?.operational).toBe("down");
    const recovered = setDevicePowerCommand(enabledWhileOff, fixture.router.id, true);
    expect(engine.update(recovered).connections.get(fixture.connection.id)).toMatchObject({
      physicalLinkState: "connected",
      operationalState: "up",
    });
  });

  it("rejects links whose referenced transceiver hardware is missing", () => {
    const fixture = createRouterPcLink();
    const engine = new PhysicalNetworkEngine();
    engine.update(fixture.project);
    const withoutTransceiver: ProjectDocument = {
      ...fixture.project,
      devices: fixture.project.devices.map((device) =>
        device.id === fixture.router.id
          ? { ...device, hardware: { ...device.hardware, modules: [] } }
          : device,
      ),
    };
    const state = engine.update(withoutTransceiver);

    expect(state.interfaces.get(fixture.routerInterface.id)).toMatchObject({
      availability: "unavailable",
      operational: "down",
      physicalLink: "failed",
    });
    expect(state.connections.get(fixture.connection.id)?.physicalLinkState).toBe("failed");
    expect(evaluateCableStatus(withoutTransceiver, fixture.connection).health).toBe("down");
  });

  it("rejects installed fiber transceivers with incompatible modes", () => {
    let project: ProjectDocument = createProjectDocument("Fiber mismatch", "", "fiber-mismatch-test");
    let id = 0;
    const nextId = () => `fiber-mismatch-${++id}`;
    project = createDeviceCommand(project, "router-basic-v1", { x: 0, y: 0 }, { idGenerator: nextId });
    project = createDeviceCommand(project, "router-basic-v1", { x: 300, y: 0 }, { idGenerator: nextId });
    const firstRouter = project.devices[0];
    const secondRouter = project.devices[1];
    project = setDevicePowerCommand(project, firstRouter.id, false);
    project = installModuleCommand(
      project,
      firstRouter.id,
      firstRouter.hardware.slots[0].id,
      "sfp-1g-sx",
      nextId,
    );
    project = setDevicePowerCommand(project, firstRouter.id, true);
    const withFirstTransceiver = project.devices.find((device) => device.id === firstRouter.id)!;
    const firstModule = withFirstTransceiver.hardware.modules[0];
    const firstInterface = withFirstTransceiver.interfaces.find((candidate) =>
      candidate.moduleInstanceId === firstModule.id,
    )!;

    project = setDevicePowerCommand(project, secondRouter.id, false);
    project = installModuleCommand(
      project,
      secondRouter.id,
      secondRouter.hardware.slots[0].id,
      "sfp-1g-lx",
      nextId,
    );
    project = setDevicePowerCommand(project, secondRouter.id, true);
    const installedSecondRouter = project.devices.find((device) => device.id === secondRouter.id)!;
    const secondModule = installedSecondRouter.hardware.modules[0];
    const secondInterface = installedSecondRouter.interfaces.find((candidate) =>
      candidate.moduleInstanceId === secondModule.id,
    )!;
    const connection: NetworkConnection = {
      id: "incompatible-fiber",
      media: "ethernet",
      medium: "fiber",
      cableTypeId: "os2-lc",
      endpointA: { deviceId: firstRouter.id, interfaceId: firstInterface.id },
      endpointB: { deviceId: secondRouter.id, interfaceId: secondInterface.id },
    };
    const invalidProject = { ...project, connections: [connection] };
    const state = new PhysicalNetworkEngine().update(invalidProject).connections.get(connection.id);

    expect(state).toMatchObject({
      physicalLinkState: "failed",
      operationalState: "down",
      compatibilityIssue: expect.stringMatching(/fiber modes .* do not match/i),
    });
    expect(state?.endpointA.available).toBe(true);
    expect(state?.endpointB.available).toBe(true);
  });

  it("keeps physical attachment separate from unmodeled non-Ethernet operation", () => {
    let project = createProjectDocument("Telephone link", "", "telephone-physical-test");
    let id = 0;
    const nextId = () => `telephone-${++id}`;
    project = createDeviceCommand(project, "analog-phone-basic-v1", { x: 0, y: 0 }, {
      idGenerator: nextId,
    });
    project = createDeviceCommand(project, "telephone-socket-basic-v1", { x: 300, y: 0 }, {
      idGenerator: nextId,
    });
    const phone = project.devices[0];
    const socket = project.devices[1];
    project = createConnectionCommand(
      project,
      { deviceId: phone.id, interfaceId: phone.interfaces[0].id },
      { deviceId: socket.id, interfaceId: socket.interfaces[0].id },
      nextId,
    );
    const connection = project.connections[0];
    const state = new PhysicalNetworkEngine().update(project).connections.get(connection.id);

    expect(state).toMatchObject({
      physicalLinkState: "connected",
      operationalState: "unknown",
      negotiation: "not-modeled",
    });
    expect(evaluateCableStatus(project, connection)).toMatchObject({
      health: "warning",
      physicalLink: "up",
      operational: "unknown",
    });

    const invalidCable: NetworkConnection = {
      ...connection,
      cableTypeId: "cat5e-ethernet",
      medium: "copper",
    };
    const invalidProject = { ...project, connections: [invalidCable] };
    expect(new PhysicalNetworkEngine().update(invalidProject).connections.get(invalidCable.id)).toMatchObject({
      physicalLinkState: "failed",
      compatibilityIssue: expect.stringMatching(/connectors\/protocols do not match/i),
    });
  });

  it("recalculates affected links without replacing an unrelated connection state", () => {
    let project = createProjectDocument("Independent links", "", "independent-physical-links");
    let id = 0;
    const nextId = () => `independent-${++id}`;
    const first = addRouterPcPair(project, nextId);
    project = first.project;
    const second = addRouterPcPair(project, nextId);
    project = second.project;

    const engine = new PhysicalNetworkEngine();
    const initial = engine.update(project);
    const unaffectedState = initial.connections.get(second.connection.id);
    const changedProject = setDevicePowerCommand(project, first.router.id, false);
    const updated = engine.update(changedProject);

    expect(updated.connections.get(first.connection.id)?.physicalLinkState).toBe("failed");
    expect(updated.connections.get(second.connection.id)).toBe(unaffectedState);
  });
});
