import { describe, expect, it } from "vitest";
import {
  createConnectionCommand,
  createDeviceCommand,
  installModuleCommand,
  setDevicePowerCommand,
  setInterfaceIpv4Command,
} from "../commands/projectCommands";
import { evaluatePhysicalNetwork } from "../network/physicalNetworkEngine";
import { evaluateCableStatuses, evaluateDeviceStatuses } from "../network/cableStatus";
import { createProjectDocument } from "../../features/projects/projectLifecycle";
import { parseProjectDocumentWithMigration, serializeProjectDocument } from "../project/projectSerialization";
import type { ProjectDocument } from "../project/types";
import { SimulationEngine } from "./simulationEngine";
import { getSimulationCableTelemetry } from "./simulationTelemetry";

function createPcSwitchPcNetwork() {
  let project: ProjectDocument = createProjectDocument("Ping test network", "", "ping-test-project");
  let next = 0;
  const nextId = () => `sim-test-${++next}`;
  project = createDeviceCommand(project, "pc-basic-v1", { x: 0, y: 0 }, { name: "PC-A", idGenerator: nextId });
  project = createDeviceCommand(project, "switch-l2-basic-v1", { x: 250, y: 0 }, { name: "Switch-1", idGenerator: nextId });
  project = createDeviceCommand(project, "pc-basic-v1", { x: 500, y: 0 }, { name: "PC-B", idGenerator: nextId });
  const pcA = project.devices[0];
  const switchDevice = project.devices[1];
  const pcB = project.devices[2];

  project = setDevicePowerCommand(project, switchDevice.id, false);
  project = installModuleCommand(project, switchDevice.id, switchDevice.hardware.slots[0].id, "sfp-1g-base-t", nextId);
  project = installModuleCommand(project, switchDevice.id, switchDevice.hardware.slots[1].id, "sfp-1g-base-t", nextId);
  project = setDevicePowerCommand(project, switchDevice.id, true);

  const installedSwitch = project.devices.find((device) => device.id === switchDevice.id)!;
  const switchInterfaceA = installedSwitch.interfaces.find((networkInterface) =>
    networkInterface.moduleInstanceId === installedSwitch.hardware.modules[0].id,
  )!;
  const switchInterfaceB = installedSwitch.interfaces.find((networkInterface) =>
    networkInterface.moduleInstanceId === installedSwitch.hardware.modules[1].id,
  )!;
  const pcAInterface = pcA.interfaces[0];
  const pcBInterface = pcB.interfaces[0];
  project = createConnectionCommand(
    project,
    { deviceId: pcA.id, interfaceId: pcAInterface.id },
    { deviceId: installedSwitch.id, interfaceId: switchInterfaceA.id },
    nextId,
  );
  project = createConnectionCommand(
    project,
    { deviceId: pcB.id, interfaceId: pcBInterface.id },
    { deviceId: installedSwitch.id, interfaceId: switchInterfaceB.id },
    nextId,
  );
  project = setInterfaceIpv4Command(project, pcA.id, pcAInterface.id, {
    address: "192.0.2.10",
    prefixLength: 24,
  });
  project = setInterfaceIpv4Command(project, pcB.id, pcBInterface.id, {
    address: "192.0.2.20",
    prefixLength: 24,
  });
  return {
    project,
    pcA: project.devices.find((device) => device.id === pcA.id)!,
    pcB: project.devices.find((device) => device.id === pcB.id)!,
    switchDevice: project.devices.find((device) => device.id === switchDevice.id)!,
    pcAInterface: project.devices.find((device) => device.id === pcA.id)!.interfaces[0],
    pcBInterface: project.devices.find((device) => device.id === pcB.id)!.interfaces[0],
  };
}

function createDirectPcNetwork() {
  let project: ProjectDocument = createProjectDocument("Direct PC ping", "", "direct-pc-ping-test");
  let next = 0;
  const nextId = () => `direct-sim-${++next}`;
  project = createDeviceCommand(project, "pc-basic-v1", { x: 0, y: 0 }, { name: "PC-A", idGenerator: nextId });
  project = createDeviceCommand(project, "pc-basic-v1", { x: 300, y: 0 }, { name: "PC-B", idGenerator: nextId });
  const pcA = project.devices[0];
  const pcB = project.devices[1];
  const interfaceA = pcA.interfaces[0];
  const interfaceB = pcB.interfaces[0];
  project = createConnectionCommand(
    project,
    { deviceId: pcA.id, interfaceId: interfaceA.id },
    { deviceId: pcB.id, interfaceId: interfaceB.id },
    nextId,
  );
  project = setInterfaceIpv4Command(project, pcA.id, interfaceA.id, {
    address: "192.168.1.1",
    prefixLength: 24,
  });
  project = setInterfaceIpv4Command(project, pcB.id, interfaceB.id, {
    address: "192.168.1.2",
    prefixLength: 24,
  });
  return {
    project,
    pcA,
    pcB,
    interfaceA,
    interfaceB,
    connection: project.connections[0],
  };
}

describe("deterministic Ethernet simulation engine", () => {
  it("exchanges Ethernet frames directly between PCs, resolves ARP, and completes same-subnet ping", () => {
    const fixture = createDirectPcNetwork();
    expect(fixture.connection.cableTypeId).toBe("copper-straight-through");
    expect(fixture.interfaceA.ipv4?.defaultGateway).toBeUndefined();
    expect(fixture.interfaceB.ipv4?.defaultGateway).toBeUndefined();
    const physicalNetwork = evaluatePhysicalNetwork(fixture.project);
    expect(physicalNetwork.connections.get(fixture.connection.id)).toMatchObject({
      physicalLinkState: "connected",
      operationalState: "up",
    });

    const engine = new SimulationEngine(fixture.project, physicalNetwork);
    const pingId = engine.sendPing({
      sourceDeviceId: fixture.pcA.id,
      sourceInterfaceId: fixture.interfaceA.id,
      destinationIPv4: "192.168.1.2",
      count: 1,
    });
    const result = engine.runUntilIdle();

    expect(result.pingResults.find((ping) => ping.id === pingId)).toMatchObject({
      status: "completed",
      receivedCount: 1,
      attempts: [{ status: "success", errorCode: null }],
    });
    expect(result.events).toEqual(expect.arrayContaining([
      expect.objectContaining({
        type: "ethernet.frame.transmitted",
        connectionId: fixture.connection.id,
        sourceDeviceId: fixture.pcA.id,
        destinationDeviceId: fixture.pcB.id,
      }),
      expect.objectContaining({
        type: "ethernet.frame.received",
        connectionId: fixture.connection.id,
        sourceDeviceId: fixture.pcA.id,
        destinationDeviceId: fixture.pcB.id,
      }),
      expect.objectContaining({ type: "arp.resolution.completed" }),
      expect.objectContaining({ type: "icmp.echo-reply.received" }),
    ]));
    const protocolSequence = [
      "arp.request.sent",
      "arp.resolution.completed",
      "icmp.echo-request.sent",
      "icmp.echo-reply.received",
    ].map((type) => result.events.findIndex((event) => event.type === type));
    expect(protocolSequence.every((index) => index >= 0)).toBe(true);
    expect(protocolSequence).toEqual([...protocolSequence].sort((a, b) => a - b));
    expect(result.frames.some((frame) =>
      frame.payload.protocol === "arp" && frame.payload.operation === "request" && frame.state === "received",
    )).toBe(true);
    expect(result.frames.some((frame) =>
      frame.payload.protocol === "icmp" && frame.payload.type === "echo-reply" && frame.state === "received",
    )).toBe(true);
    expect(result.interfaceCounters.find((counter) => counter.interfaceId === fixture.interfaceA.id)).toMatchObject({
      transmittedFrames: 2,
      receivedFrames: 2,
    });
    expect(result.interfaceCounters.find((counter) => counter.interfaceId === fixture.interfaceB.id)).toMatchObject({
      transmittedFrames: 2,
      receivedFrames: 2,
    });
    expect(getSimulationCableTelemetry(result)[fixture.connection.id]).toMatchObject({
      reachability: "reachable",
    });
    expect(evaluateCableStatuses(
      fixture.project,
      getSimulationCableTelemetry(result),
      physicalNetwork,
    ).get(fixture.connection.id)?.health).toBe("healthy");
    expect(evaluateDeviceStatuses(
      fixture.project,
      getSimulationCableTelemetry(result),
      physicalNetwork,
    ).get(fixture.pcA.id)?.health).toBe("healthy");

    const wrongSubnetEngine = new SimulationEngine(fixture.project, physicalNetwork);
    const wrongSubnetPingId = wrongSubnetEngine.sendPing({
      sourceDeviceId: fixture.pcA.id,
      sourceInterfaceId: fixture.interfaceA.id,
      destinationIPv4: "198.51.2.2",
      count: 1,
    });
    expect(wrongSubnetEngine.getSnapshot().pingResults.find((ping) => ping.id === wrongSubnetPingId)?.attempts[0])
      .toMatchObject({ status: "failed", errorCode: "NO_DEFAULT_GATEWAY" });
    expect(wrongSubnetEngine.getSnapshot().frames).toHaveLength(0);
  });

  it("does not simulate a direct PC ping when an endpoint is disabled, powered off, or disconnected", () => {
    const fixture = createDirectPcNetwork();
    const commands = [
      {
        project: {
          ...fixture.project,
          devices: fixture.project.devices.map((device) =>
            device.id === fixture.pcA.id
              ? {
                  ...device,
                  interfaces: device.interfaces.map((networkInterface) =>
                    networkInterface.id === fixture.interfaceA.id
                      ? { ...networkInterface, adminEnabled: false }
                      : networkInterface,
                  ),
                }
              : device,
          ),
        },
        errorCode: "SOURCE_INTERFACE_DISABLED",
      },
      {
        project: setDevicePowerCommand(fixture.project, fixture.pcA.id, false),
        errorCode: "SOURCE_DEVICE_POWERED_OFF",
      },
      {
        project: { ...fixture.project, connections: [] },
        errorCode: "SOURCE_PHYSICAL_LINK_DOWN",
      },
    ];

    for (const scenario of commands) {
      const engine = new SimulationEngine(scenario.project, evaluatePhysicalNetwork(scenario.project));
      const pingId = engine.sendPing({
        sourceDeviceId: fixture.pcA.id,
        sourceInterfaceId: fixture.interfaceA.id,
        destinationIPv4: "192.0.2.20",
        count: 1,
      });
      const result = engine.getSnapshot();
      expect(result.pingResults.find((ping) => ping.id === pingId)?.attempts[0]).toMatchObject({
        status: "failed",
        errorCode: scenario.errorCode,
      });
      expect(result.events.some((event) => event.type === "ethernet.frame.transmitted")).toBe(false);
    }
  });

  it("completes same-subnet PC-to-PC ping through a learning switch", () => {
    const fixture = createPcSwitchPcNetwork();
    const engine = new SimulationEngine(fixture.project, evaluatePhysicalNetwork(fixture.project));
    const pingId = engine.sendPing({
      sourceDeviceId: fixture.pcA.id,
      sourceInterfaceId: fixture.pcAInterface.id,
      destinationIPv4: "192.0.2.20",
      count: 1,
    });
    const result = engine.runUntilIdle();
    const ping = result.pingResults.find((candidate) => candidate.id === pingId);
    const cableTelemetry = getSimulationCableTelemetry(result);
    const cableStatuses = evaluateCableStatuses(
      fixture.project,
      cableTelemetry,
      evaluatePhysicalNetwork(fixture.project),
    );
    const switchEntries = result.macTable.filter((entry) => entry.switchDeviceId === fixture.switchDevice.id);

    expect(ping).toMatchObject({
      status: "completed",
      attemptCount: 1,
      receivedCount: 1,
      attempts: [{ status: "success", errorCode: null }],
    });
    expect(ping?.attempts[0].rttMs).toBeGreaterThan(0);
    expect(result.events.map((event) => event.type)).toEqual(expect.arrayContaining([
      "arp.request.sent",
      "arp.reply.sent",
      "arp.resolution.completed",
      "switch.mac.learned",
      "switch.frame.forwarded",
      "icmp.echo-request.received",
      "icmp.echo-reply.received",
      "ping.completed",
    ]));
    expect(switchEntries).toEqual(expect.arrayContaining([
      expect.objectContaining({ macAddress: fixture.pcAInterface.macAddress, interfaceId: expect.any(String) }),
      expect.objectContaining({ macAddress: fixture.pcBInterface.macAddress, interfaceId: expect.any(String) }),
    ]));
    expect(result.arpCache).toContainEqual(expect.objectContaining({
      deviceId: fixture.pcA.id,
      ipv4Address: "192.0.2.20",
      macAddress: fixture.pcBInterface.macAddress,
    }));
    expect(result.interfaceCounters.find((counter) => counter.interfaceId === fixture.pcAInterface.id)?.transmittedFrames)
      .toBeGreaterThan(0);
    expect(result.activeTransmissions).toHaveLength(0);
    expect([...cableStatuses.values()].map((status) => status.health)).toEqual(["healthy", "healthy"]);
  });

  it("reports an unavailable source interface without fabricating a frame", () => {
    const fixture = createPcSwitchPcNetwork();
    const disabledProject: ProjectDocument = {
      ...fixture.project,
      devices: fixture.project.devices.map((device) =>
        device.id === fixture.pcA.id
          ? {
              ...device,
              interfaces: device.interfaces.map((networkInterface) =>
                networkInterface.id === fixture.pcAInterface.id
                  ? { ...networkInterface, adminEnabled: false }
                  : networkInterface,
              ),
            }
          : device,
      ),
    };
    const engine = new SimulationEngine(disabledProject, evaluatePhysicalNetwork(disabledProject));
    const pingId = engine.sendPing({
      sourceDeviceId: fixture.pcA.id,
      sourceInterfaceId: fixture.pcAInterface.id,
      destinationIPv4: "192.0.2.20",
      count: 1,
    });
    const result = engine.getSnapshot();

    expect(result.pingResults.find((candidate) => candidate.id === pingId)?.attempts[0]).toMatchObject({
      status: "failed",
      errorCode: "SOURCE_INTERFACE_DISABLED",
    });
    expect(result.events.some((event) => event.type === "ethernet.frame.transmitted")).toBe(false);
  });

  it("retries unresolved ARP without inventing a reply", () => {
    const fixture = createPcSwitchPcNetwork();
    const engine = new SimulationEngine(fixture.project, evaluatePhysicalNetwork(fixture.project));
    const pingId = engine.sendPing({
      sourceDeviceId: fixture.pcA.id,
      sourceInterfaceId: fixture.pcAInterface.id,
      destinationIPv4: "192.0.2.99",
      count: 1,
      timeoutMs: 10000,
    });
    const result = engine.runUntilIdle();

    expect(result.pingResults.find((candidate) => candidate.id === pingId)?.attempts[0]).toMatchObject({
      status: "failed",
      errorCode: "ARP_RESOLUTION_TIMEOUT",
    });
    expect(result.events.filter((event) => event.type === "arp.request.sent")).toHaveLength(3);
    expect(result.events.some((event) => event.type === "arp.reply.sent")).toBe(false);
    expect(getSimulationCableTelemetry(result)).toEqual({});
  });

  it("rejects off-subnet pings without a gateway and unsupported or oversized Ethernet frames", () => {
    const fixture = createPcSwitchPcNetwork();
    const engine = new SimulationEngine(fixture.project, evaluatePhysicalNetwork(fixture.project));
    const pingId = engine.sendPing({
      sourceDeviceId: fixture.pcA.id,
      sourceInterfaceId: fixture.pcAInterface.id,
      destinationIPv4: "198.51.100.20",
      count: 1,
    });
    const unsupportedFrame = engine.sendEthernetFrame({
      sourceDeviceId: fixture.pcA.id,
      sourceInterfaceId: fixture.pcAInterface.id,
      destinationMac: fixture.pcBInterface.macAddress!,
      etherType: 0x86dd,
    });
    const oversizedFrame = engine.sendEthernetFrame({
      sourceDeviceId: fixture.pcA.id,
      sourceInterfaceId: fixture.pcAInterface.id,
      destinationMac: fixture.pcBInterface.macAddress!,
      etherType: 0x0800,
      payloadSizeBytes: 1501,
    });
    const result = engine.getSnapshot();

    expect(result.pingResults.find((candidate) => candidate.id === pingId)?.attempts[0].errorCode)
      .toBe("NO_DEFAULT_GATEWAY");
    expect(result.frames.find((frame) => frame.id === unsupportedFrame)?.dropReason).toMatch(/EtherType.*not supported/);
    expect(result.frames.find((frame) => frame.id === oversizedFrame)?.dropReason).toMatch(/1500-byte Ethernet MTU/);
  });

  it("does not claim routed reachability merely because a default gateway is configured", () => {
    const fixture = createPcSwitchPcNetwork();
    const configuredProject = setInterfaceIpv4Command(
      fixture.project,
      fixture.pcA.id,
      fixture.pcAInterface.id,
      {
        address: "192.0.2.10",
        prefixLength: 24,
        defaultGateway: "192.0.2.1",
      },
    );
    const engine = new SimulationEngine(configuredProject, evaluatePhysicalNetwork(configuredProject));
    const pingId = engine.sendPing({
      sourceDeviceId: fixture.pcA.id,
      sourceInterfaceId: fixture.pcAInterface.id,
      destinationIPv4: "198.51.100.20",
      count: 1,
    });

    expect(engine.getSnapshot().pingResults.find((candidate) => candidate.id === pingId)?.attempts[0]).toMatchObject({
      status: "failed",
      errorCode: "ROUTING_NOT_IMPLEMENTED",
    });
    expect(engine.getSnapshot().events.some((event) => event.type === "ethernet.frame.transmitted")).toBe(false);
  });

  it("ages switch and ARP entries and reconstructs transient state after project reopen", () => {
    const fixture = createPcSwitchPcNetwork();
    const engine = new SimulationEngine(fixture.project, evaluatePhysicalNetwork(fixture.project));
    engine.sendPing({
      sourceDeviceId: fixture.pcA.id,
      sourceInterfaceId: fixture.pcAInterface.id,
      destinationIPv4: "192.0.2.20",
      count: 1,
    });
    const initialRun = engine.runUntilIdle();
    expect(initialRun.macTable.length).toBeGreaterThan(0);
    expect(initialRun.arpCache.length).toBeGreaterThan(0);

    const expired = engine.advanceTime(300_000_000);
    expect(expired.macTable).toHaveLength(0);
    expect(expired.arpCache).toHaveLength(0);
    expect(expired.events.some((event) => event.type === "switch.mac.aged")).toBe(true);
    expect(expired.events.some((event) => event.type === "arp.cache.expired")).toBe(true);

    const reopenedProject = parseProjectDocumentWithMigration(serializeProjectDocument(fixture.project)).project;
    const reopenedEngine = new SimulationEngine(reopenedProject, evaluatePhysicalNetwork(reopenedProject));
    expect(reopenedEngine.getSnapshot()).toMatchObject({
      status: "idle",
      events: [],
      macTable: [],
      arpCache: [],
    });
    const reopenedPing = reopenedEngine.sendPing({
      sourceDeviceId: fixture.pcA.id,
      sourceInterfaceId: fixture.pcAInterface.id,
      destinationIPv4: "192.0.2.20",
      count: 1,
    });
    expect(reopenedEngine.runUntilIdle().pingResults.find((candidate) => candidate.id === reopenedPing)?.receivedCount).toBe(1);
  });

  it("supports deterministic start, pause, resume, and single-event stepping", () => {
    const fixture = createPcSwitchPcNetwork();
    const engine = new SimulationEngine(fixture.project, evaluatePhysicalNetwork(fixture.project));
    engine.sendPing({
      sourceDeviceId: fixture.pcA.id,
      sourceInterfaceId: fixture.pcAInterface.id,
      destinationIPv4: "192.0.2.20",
      count: 1,
    });
    engine.start();
    expect(engine.advanceOneEvent().status).toBe("running");
    engine.pause();
    const paused = engine.getSnapshot();
    expect(paused.status).toBe("paused");
    expect(engine.advanceOneEvent().nowUs).toBe(paused.nowUs);
    const stepped = engine.step();
    expect(stepped.status).toBe("paused");
    expect(stepped.activeTransmissions).toHaveLength(1);
    expect(engine.step().activeTransmissions[0].progress).toBe(0.2);
    engine.resume();
    expect(engine.runUntilIdle().pingResults[0].receivedCount).toBe(1);
  });
});
