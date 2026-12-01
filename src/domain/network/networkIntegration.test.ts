import { describe, expect, it } from "vitest";
import {
  createConnectionCommand,
  createDeviceCommand,
  installModuleCommand,
  setDevicePowerCommand,
} from "../commands/projectCommands";
import { parseProjectDocument, serializeProjectDocument } from "../project/projectSerialization";
import { createProjectDocument } from "../../features/projects/projectLifecycle";
import type { NetworkDevice, NetworkInterface, ProjectDocument } from "../project/types";
import { evaluateCableStatus } from "./cableStatus";
import { getCableDefinition } from "./cableCatalog";
import { PhysicalNetworkEngine } from "./physicalNetworkEngine";

function createNetworkFixture() {
  let project: ProjectDocument = createProjectDocument("Integration network", "", "integration-network");
  let nextId = 0;
  const idGenerator = () => `integration-${++nextId}`;

  function addDevice(modelId: string): NetworkDevice {
    project = createDeviceCommand(project, modelId, { x: nextId * 24, y: 0 }, { idGenerator });
    const device = project.devices[project.devices.length - 1];
    if (!device) {
      throw new Error(`Failed to create device model "${modelId}".`);
    }
    return device;
  }

  function install(deviceId: string, moduleModelId: string): string {
    const device = getDevice(deviceId);
    const slot = device.hardware.slots.find((candidate) =>
      candidate.compatibleModuleIds.includes(moduleModelId) &&
      !device.hardware.modules.some((module) => module.slotId === candidate.id),
    );
    if (!slot) {
      throw new Error(`No empty compatible slot for "${moduleModelId}" on "${device.name}".`);
    }
    project = setDevicePowerCommand(project, deviceId, false);
    project = installModuleCommand(project, deviceId, slot.id, moduleModelId, idGenerator);
    project = setDevicePowerCommand(project, deviceId, true);
    const installedModule = getDevice(deviceId).hardware.modules.find((module) => module.slotId === slot.id);
    if (!installedModule) {
      throw new Error(`Module "${moduleModelId}" was not installed.`);
    }
    return installedModule.id;
  }

  function getDevice(deviceId: string): NetworkDevice {
    const device = project.devices.find((candidate) => candidate.id === deviceId);
    if (!device) {
      throw new Error(`Device "${deviceId}" does not exist in the fixture.`);
    }
    return device;
  }

  function getInterface(deviceId: string, interfaceName: string): NetworkInterface {
    const networkInterface = getDevice(deviceId).interfaces.find((candidate) => candidate.name === interfaceName);
    if (!networkInterface) {
      throw new Error(`Interface "${interfaceName}" does not exist on "${getDevice(deviceId).name}".`);
    }
    return networkInterface;
  }

  function getModuleInterface(deviceId: string, moduleInstanceId: string): NetworkInterface {
    const networkInterface = getDevice(deviceId).interfaces.find((candidate) =>
      candidate.moduleInstanceId === moduleInstanceId,
    );
    if (!networkInterface) {
      throw new Error(`Module "${moduleInstanceId}" did not generate an interface.`);
    }
    return networkInterface;
  }

  function connect(
    deviceAId: string,
    interfaceA: NetworkInterface,
    deviceBId: string,
    interfaceB: NetworkInterface,
    cableTypeId?: string,
  ) {
    project = createConnectionCommand(
      project,
      { deviceId: deviceAId, interfaceId: interfaceA.id },
      { deviceId: deviceBId, interfaceId: interfaceB.id },
      idGenerator,
      cableTypeId ? { cableTypeId, lengthMeters: 2 } : {},
    );
    return project.connections[project.connections.length - 1];
  }

  return {
    addDevice,
    connect,
    getDevice,
    getInterface,
    getModuleInterface,
    install,
    get project() {
      return project;
    },
    set project(value: ProjectDocument) {
      project = value;
    },
  };
}

describe("network subsystem integration", () => {
  it("builds and round-trips LAN, routed, fiber, and auxiliary cable topologies", () => {
    const fixture = createNetworkFixture();

    const pcA = fixture.addDevice("pc-basic-v1");
    const pcB = fixture.addDevice("pc-basic-v1");
    const lanSwitch = fixture.addDevice("switch-l2-basic-v1");
    const lanCopperA = fixture.install(lanSwitch.id, "sfp-1g-base-t");
    const lanCopperB = fixture.install(lanSwitch.id, "sfp-1g-base-t");
    const lanLinkA = fixture.connect(
      pcA.id,
      fixture.getInterface(pcA.id, "Ethernet0"),
      lanSwitch.id,
      fixture.getModuleInterface(lanSwitch.id, lanCopperA),
    );
    const lanLinkB = fixture.connect(
      pcB.id,
      fixture.getInterface(pcB.id, "Ethernet0"),
      lanSwitch.id,
      fixture.getModuleInterface(lanSwitch.id, lanCopperB),
    );

    const router = fixture.addDevice("router-basic-v1");
    const routerCopper = fixture.install(router.id, "sfp-1g-base-t");
    const routedPc = fixture.addDevice("pc-basic-v1");
    const routerPcLink = fixture.connect(
      router.id,
      fixture.getModuleInterface(router.id, routerCopper),
      routedPc.id,
      fixture.getInterface(routedPc.id, "Ethernet0"),
    );
    expect(evaluateCableStatus(fixture.project, routerPcLink)).toMatchObject({
      health: "warning",
      physicalLink: "up",
      operational: "up",
      configuration: "incomplete",
      reachability: "unknown",
      traffic: null,
    });

    const fiberRouter = fixture.addDevice("router-basic-v1");
    const routerSx = fixture.install(fiberRouter.id, "sfp-1g-sx");
    const fiberSwitch = fixture.addDevice("switch-l3-basic-v1");
    const switchSx = fixture.install(fiberSwitch.id, "sfp-1g-sx");
    const switchSr = fixture.install(fiberSwitch.id, "sfp-plus-10g-sr");
    const server = fixture.addDevice("server-basic-v1");
    const serverFiberNic = fixture.install(server.id, "nic-10g-fiber-dual");
    const routerFiberLink = fixture.connect(
      fiberRouter.id,
      fixture.getModuleInterface(fiberRouter.id, routerSx),
      fiberSwitch.id,
      fixture.getModuleInterface(fiberSwitch.id, switchSx),
    );
    const serverFiberLink = fixture.connect(
      fiberSwitch.id,
      fixture.getModuleInterface(fiberSwitch.id, switchSr),
      server.id,
      fixture.getModuleInterface(server.id, serverFiberNic),
    );

    const phone = fixture.addDevice("analog-phone-basic-v1");
    const telephoneSocket = fixture.addDevice("telephone-socket-basic-v1");
    const telephoneLink = fixture.connect(
      phone.id,
      fixture.getInterface(phone.id, "Line 1"),
      telephoneSocket.id,
      fixture.getInterface(telephoneSocket.id, "Line 1"),
    );

    const consoleRouter = fixture.addDevice("router-basic-v1");
    const terminal = fixture.addDevice("console-terminal-basic-v1");
    const consoleLink = fixture.connect(
      consoleRouter.id,
      fixture.getInterface(consoleRouter.id, "Console RJ45"),
      terminal.id,
      fixture.getInterface(terminal.id, "Serial DTE"),
    );
    const usbLink = fixture.connect(
      terminal.id,
      fixture.getInterface(terminal.id, "USB-A"),
      consoleRouter.id,
      fixture.getInterface(consoleRouter.id, "USB-C Console"),
      "usb-a-usb-c",
    );
    const serialRouter = fixture.addDevice("router-basic-v1");
    const serialTerminal = fixture.addDevice("console-terminal-basic-v1");
    const serialLink = fixture.connect(
      serialRouter.id,
      fixture.getInterface(serialRouter.id, "Serial DCE"),
      serialTerminal.id,
      fixture.getInterface(serialTerminal.id, "Serial DTE"),
    );

    const modem = fixture.addDevice("cable-modem-basic-v1");
    const coaxOutlet = fixture.addDevice("coax-outlet-basic-v1");
    const coaxLink = fixture.connect(
      modem.id,
      fixture.getInterface(modem.id, "Coax"),
      coaxOutlet.id,
      fixture.getInterface(coaxOutlet.id, "Coax"),
    );

    const dacRouter = fixture.addDevice("router-basic-v1");
    const dacSwitch = fixture.addDevice("switch-l2-basic-v1");
    const dacRouterModule = fixture.install(dacRouter.id, "sfp-plus-10g-dac");
    const dacSwitchModule = fixture.install(dacSwitch.id, "sfp-plus-10g-dac");
    const dacLink = fixture.connect(
      dacRouter.id,
      fixture.getModuleInterface(dacRouter.id, dacRouterModule),
      dacSwitch.id,
      fixture.getModuleInterface(dacSwitch.id, dacSwitchModule),
    );

    const aocRouter = fixture.addDevice("router-basic-v1");
    const aocSwitch = fixture.addDevice("switch-l2-basic-v1");
    const aocRouterModule = fixture.install(aocRouter.id, "sfp-plus-10g-aoc");
    const aocSwitchModule = fixture.install(aocSwitch.id, "sfp-plus-10g-aoc");
    const aocLink = fixture.connect(
      aocRouter.id,
      fixture.getModuleInterface(aocRouter.id, aocRouterModule),
      aocSwitch.id,
      fixture.getModuleInterface(aocSwitch.id, aocSwitchModule),
    );

    const links = [
      lanLinkA,
      lanLinkB,
      routerPcLink,
      routerFiberLink,
      serverFiberLink,
      telephoneLink,
      consoleLink,
      serialLink,
      coaxLink,
      usbLink,
      dacLink,
      aocLink,
    ];
    const categories = new Set(links.map((link) => getCableDefinition(link.cableTypeId).category));
    expect([...categories].sort()).toEqual([
      "coaxial",
      "console",
      "ethernet-copper",
      "fiber-optic",
      "other",
      "serial",
      "telephone",
      "usb",
    ]);

    const beforeRoundTrip = fixture.project;
    const beforeNetworkState = new PhysicalNetworkEngine().update(beforeRoundTrip);
    for (const link of links.filter((connection) => connection.media === "ethernet")) {
      expect(beforeNetworkState.connections.get(link.id)).toMatchObject({
        physicalLinkState: "connected",
        operationalState: "up",
        negotiation: getCableDefinition(link.cableTypeId).category === "ethernet-copper"
          ? "auto-mdi-x"
          : "fixed-profile",
      });
    }
    for (const link of links.filter((connection) => connection.media !== "ethernet")) {
      expect(beforeNetworkState.connections.get(link.id)).toMatchObject({
        physicalLinkState: "connected",
        operationalState: "unknown",
        negotiation: "not-modeled",
      });
    }
    const reopened = parseProjectDocument(serializeProjectDocument(beforeRoundTrip));
    expect(reopened.devices).toEqual(beforeRoundTrip.devices);
    expect(reopened.connections).toEqual(beforeRoundTrip.connections);
    expect(reopened.devices.every((device) =>
      device.ports.every((port) =>
        device.interfaces.some((networkInterface) =>
          networkInterface.id === port.interfaceId &&
          networkInterface.physicalPortId === port.id,
        ),
      ),
    )).toBe(true);
    const reopenedNetworkState = new PhysicalNetworkEngine().update(reopened);
    for (const link of links) {
      expect(reopenedNetworkState.connections.get(link.id)).toEqual(beforeNetworkState.connections.get(link.id));
    }

    fixture.project = reopened;
    const poweredOff = setDevicePowerCommand(fixture.project, fiberRouter.id, false);
    const failedLink = evaluateCableStatus(
      poweredOff,
      poweredOff.connections.find((connection) => connection.id === routerFiberLink.id)!,
    );
    expect(failedLink.health).toBe("down");
    const recovered = setDevicePowerCommand(poweredOff, fiberRouter.id, true);
    expect(evaluateCableStatus(
      recovered,
      recovered.connections.find((connection) => connection.id === routerFiberLink.id)!,
    ).health).toBe("warning");
  });
});
