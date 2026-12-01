import { describe, expect, it } from "vitest";
import { createProjectDocument } from "../../features/projects/projectLifecycle";
import {
  createDeviceCommand,
  createConnectionCommand,
  installModuleCommand,
  setDevicePowerCommand,
} from "../../domain/commands/projectCommands";
import { projectTopologyEdges, projectTopologyNodes } from "./topologyProjection";

describe("topology projection", () => {
  it("derives node positions and interface-aware edges from project data", () => {
    let project = createProjectDocument("Projection test", "", "project-projection-test");
    project = createDeviceCommand(project, "router-basic-v1", { x: 24, y: 48 }, {
      idGenerator: (() => {
        let id = 0;
        return () => `projection-${++id}`;
      })(),
    });
    project = createDeviceCommand(project, "pc-basic-v1", { x: 360, y: 48 }, {
      idGenerator: (() => {
        let id = 100;
        return () => `projection-${++id}`;
      })(),
    });
    const routerBeforeInstall = project.devices[0];
    project = installModuleCommand(
      setDevicePowerCommand(project, routerBeforeInstall.id, false),
      routerBeforeInstall.id,
      routerBeforeInstall.hardware.slots[0].id,
      "sfp-1g-base-t",
      () => "projection-transceiver",
    );
    project = setDevicePowerCommand(project, routerBeforeInstall.id, true);
    const [router, pc] = project.devices;
    const ethernetInterface = router.interfaces.find((networkInterface) =>
      networkInterface.moduleInstanceId === router.hardware.modules[0].id,
    );
    if (!ethernetInterface) {
      throw new Error("The router transceiver interface was not generated.");
    }
    project = createConnectionCommand(project, {
      deviceId: router.id,
      interfaceId: ethernetInterface.id,
    }, {
      deviceId: pc.id,
      interfaceId: pc.interfaces[0].id,
    }, () => "projection-cable");

    const nodes = projectTopologyNodes(project);
    const edges = projectTopologyEdges(project);

    expect(nodes.map((node) => [node.id, node.position])).toEqual([
      [router.id, { x: 24, y: 48 }],
      [pc.id, { x: 360, y: 48 }],
    ]);
    expect(nodes[0].data.status).toMatchObject({
      health: "warning",
      connectionCount: 1,
      warningCount: 1,
    });
    expect(edges[0]).toMatchObject({
      id: project.connections[0].id,
      sourceHandle: `source-${ethernetInterface.id}`,
      targetHandle: `target-${pc.interfaces[0].id}`,
      type: "statusConnection",
    });
    expect(edges[0].data?.status.health).toBe("warning");
  });
});
