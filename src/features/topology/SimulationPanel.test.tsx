// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createConnectionCommand,
  createDeviceCommand,
  installModuleCommand,
  setDevicePowerCommand,
  setInterfaceIpv4Command,
} from "../../domain/commands/projectCommands";
import { createProjectDocument } from "../../features/projects/projectLifecycle";
import type { ProjectDocument } from "../../domain/project/types";
import { useProjectStore } from "../../state/projectStore";
import { useSimulationStore } from "../../state/simulationStore";
import { InterfaceIpv4Editor } from "./InterfaceIpv4Editor";
import { SimulationPanel } from "./SimulationPanel";

function createNetwork() {
  let project: ProjectDocument = createProjectDocument("Panel test", "", "panel-test-project");
  let id = 0;
  const nextId = () => `panel-test-${++id}`;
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
  const switchPorts = installedSwitch.interfaces.filter((networkInterface) => networkInterface.moduleInstanceId);
  project = createConnectionCommand(
    project,
    { deviceId: pcA.id, interfaceId: pcA.interfaces[0].id },
    { deviceId: switchDevice.id, interfaceId: switchPorts[0].id },
    nextId,
  );
  project = createConnectionCommand(
    project,
    { deviceId: pcB.id, interfaceId: pcB.interfaces[0].id },
    { deviceId: switchDevice.id, interfaceId: switchPorts[1].id },
    nextId,
  );
  project = setInterfaceIpv4Command(project, pcA.id, pcA.interfaces[0].id, {
    address: "192.0.2.10",
    prefixLength: 24,
  });
  project = setInterfaceIpv4Command(project, pcB.id, pcB.interfaces[0].id, {
    address: "192.0.2.20",
    prefixLength: 24,
  });
  return project;
}

afterEach(() => {
  cleanup();
  useProjectStore.getState().closeProject();
  vi.useRealTimers();
});

describe("simulation workspace panel", () => {
  it("queues and runs a real same-subnet ping and inspects event details", () => {
    vi.useFakeTimers();
    useProjectStore.getState().createProject(createNetwork());
    useSimulationStore.getState().setDisplayRate(100);
    render(<SimulationPanel />);

    fireEvent.change(screen.getByLabelText("Ping destination IPv4"), { target: { value: "192.0.2.20" } });
    fireEvent.change(screen.getByLabelText("Ping count"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Queue ping" }));
    expect(useSimulationStore.getState().snapshot.pingResults[0]).toMatchObject({
      destinationIPv4: "192.0.2.20",
      status: "pending",
      attemptCount: 1,
    });

    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(screen.getByText("1/1 replies · completed")).toBeTruthy();
    const replyEvent = useSimulationStore.getState().snapshot.events.find((event) =>
      event.type === "icmp.echo-reply.received",
    );
    expect(replyEvent).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`Inspect ${replyEvent?.type}`) }));
    expect(screen.getByText("icmp.echo-reply.received")).toBeTruthy();
    expect(screen.getByText("FRAME INSPECTION")).toBeTruthy();
    expect(screen.getByText("echo-reply")).toBeTruthy();
    expect(useSimulationStore.getState().snapshot.activeTransmissions).toHaveLength(0);
  });

  it("applies static IPv4 and DNS settings and does not invent a DHCP lease", () => {
    const project = createNetwork();
    useProjectStore.getState().createProject(project);
    const pcA = project.devices[0];
    render(<InterfaceIpv4Editor deviceId={pcA.id} networkInterface={pcA.interfaces[0]} />);

    fireEvent.change(screen.getByLabelText("IPv4 address for Ethernet0"), { target: { value: "192.0.2.11" } });
    fireEvent.change(screen.getByLabelText("IPv4 prefix length for Ethernet0"), { target: { value: "24" } });
    fireEvent.change(screen.getByLabelText("IPv4 DNS server for Ethernet0"), { target: { value: "192.0.2.53" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply IPv4" }));

    expect(useProjectStore.getState().project?.devices[0].interfaces[0].ipv4).toEqual({
      address: "192.0.2.11",
      prefixLength: 24,
      dnsServer: "192.0.2.53",
    });
    expect(useProjectStore.getState().project?.devices[0].interfaces[0].ipv4Mode).toBe("static");
    fireEvent.change(screen.getByLabelText("IPv4 default gateway for Ethernet0"), { target: { value: "192.0.3.1" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply IPv4" }));
    expect(screen.getByRole("alert").textContent).toMatch(/default gateway must be in/);
    expect(useProjectStore.getState().project?.devices[0].interfaces[0].ipv4?.defaultGateway).toBeUndefined();

    fireEvent.change(screen.getByLabelText("IPv4 addressing mode for Ethernet0"), { target: { value: "dhcp" } });
    expect(useProjectStore.getState().project?.devices[0].interfaces[0]).toMatchObject({
      ipv4Mode: "dhcp",
      ipv4: null,
    });
    expect(screen.getByRole("status").textContent).toMatch(/Waiting for a DHCP server/);
    expect((screen.getByLabelText("IPv4 address for Ethernet0") as HTMLInputElement).disabled).toBe(true);
  });

  it("pauses on queued events and reset clears runtime state without changing the project", () => {
    vi.useFakeTimers();
    const project = createNetwork();
    useProjectStore.getState().createProject(project);
    useSimulationStore.getState().setDisplayRate(100);
    render(<SimulationPanel />);
    fireEvent.change(screen.getByLabelText("Ping destination IPv4"), { target: { value: "192.0.2.20" } });
    fireEvent.change(screen.getByLabelText("Ping count"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Queue ping" }));
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    act(() => {
      vi.advanceTimersByTime(10);
    });
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));

    const paused = useSimulationStore.getState().snapshot;
    expect(paused.status).toBe("paused");
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(useSimulationStore.getState().snapshot.nowUs).toBe(paused.nowUs);

    fireEvent.click(screen.getByRole("button", { name: "Step" }));
    expect(useSimulationStore.getState().snapshot.status).toBe("paused");
    expect(useSimulationStore.getState().snapshot.activeTransmissions).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Reset simulation" }));

    expect(useSimulationStore.getState().snapshot).toMatchObject({
      status: "idle",
      events: [],
      activeTransmissions: [],
      pingResults: [],
    });
    expect(useProjectStore.getState().project?.connections).toHaveLength(2);
    expect(useProjectStore.getState().project?.devices[0].interfaces[0].ipv4?.address).toBe("192.0.2.10");
  });

  it("rebuilds transient state on relevant project edits and undo", () => {
    const project = createNetwork();
    useProjectStore.getState().createProject(project);
    const pcA = project.devices[0];
    const interfaceA = pcA.interfaces[0];
    useSimulationStore.getState().sendPing({
      sourceDeviceId: pcA.id,
      sourceInterfaceId: interfaceA.id,
      destinationIPv4: "192.0.2.20",
      count: 1,
    });
    useSimulationStore.getState().step();
    useSimulationStore.getState().step();
    expect(useSimulationStore.getState().snapshot.activeTransmissions).toHaveLength(1);

    useProjectStore.getState().executeProjectCommand((current) =>
      setInterfaceIpv4Command(current, pcA.id, interfaceA.id, {
        address: "192.0.2.11",
        prefixLength: 24,
      }),
    );
    expect(useSimulationStore.getState().snapshot).toMatchObject({
      status: "idle",
      events: [],
      activeTransmissions: [],
    });
    useProjectStore.getState().undo();
    expect(useProjectStore.getState().project?.devices[0].interfaces[0].ipv4?.address).toBe("192.0.2.10");
    expect(useSimulationStore.getState().snapshot).toMatchObject({
      status: "idle",
      events: [],
      activeTransmissions: [],
    });
  });

  it("clears transient simulation state when a project closes and reopens", () => {
    const project = createNetwork();
    useProjectStore.getState().createProject(project);
    const pcA = project.devices[0];
    useSimulationStore.getState().sendPing({
      sourceDeviceId: pcA.id,
      sourceInterfaceId: pcA.interfaces[0].id,
      destinationIPv4: "192.0.2.20",
      count: 1,
    });
    useSimulationStore.getState().step();
    expect(useSimulationStore.getState().snapshot.events.length).toBeGreaterThan(0);

    useProjectStore.getState().closeProject();
    expect(useSimulationStore.getState().snapshot).toMatchObject({
      status: "idle",
      events: [],
      frames: [],
      activeTransmissions: [],
      pingResults: [],
    });

    useProjectStore.getState().createProject(project);
    expect(useSimulationStore.getState().snapshot).toMatchObject({
      status: "idle",
      events: [],
      frames: [],
      activeTransmissions: [],
      pingResults: [],
    });
  });
});
