// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import exampleProjectJson from "../../../examples/first-network-scenario.json";
import {
  createDeviceCommand,
  installModuleCommand,
  setDevicePowerCommand,
} from "../../domain/commands/projectCommands";
import { createProjectDocument } from "../../features/projects/projectLifecycle";
import { parseProjectDocument } from "../../domain/project/projectSerialization";
import { useProjectStore } from "../../state/projectStore";
import { TopologyWorkspace } from "./TopologyWorkspace";
import { TopologyInspector } from "./TopologyInspector";
import { projectTopologyEdges } from "./topologyProjection";

class TestResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function makeDataTransfer() {
  const values = new Map<string, string>();
  return {
    effectAllowed: "all",
    dropEffect: "none",
    setData: (type: string, value: string) => values.set(type, value),
    getData: (type: string) => values.get(type) ?? "",
  } as unknown as DataTransfer;
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", TestResizeObserver);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => window.setTimeout(() => callback(Date.now()), 0));
  vi.stubGlobal("cancelAnimationFrame", (id: number) => window.clearTimeout(id));
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => ({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 1000,
    bottom: 700,
    width: 1000,
    height: 700,
    toJSON: () => ({}),
  }));
  useProjectStore.getState().createProject(createProjectDocument("Workspace test", "", "project-workspace-test"));
});

afterEach(() => {
  cleanup();
  useProjectStore.getState().closeProject();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("topology workspace interaction", () => {
  it("places a catalog device by click-to-place and supports undo", async () => {
    render(
      <TopologyWorkspace
        onMetadataChange={vi.fn()}
        onSave={vi.fn()}
        onSaveAs={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /PC 1 default interface/ }));
    const pane = document.querySelector(".react-flow__pane");
    expect(pane).not.toBeNull();
    if (!pane) {
      throw new Error("React Flow pane was not rendered.");
    }
    fireEvent.click(pane, { clientX: 220, clientY: 180 });

    await waitFor(() => {
      expect(useProjectStore.getState().project?.devices).toHaveLength(1);
    });
    expect(useProjectStore.getState().project?.devices[0].modelId).toBe("pc-basic-v1");
    expect(await screen.findByText("PC-1")).toBeTruthy();
    expect(screen.getByTestId(/^topology-device-/).getAttribute("title"))
      .toContain("Connections: No connections");

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => {
      expect(useProjectStore.getState().project?.devices).toHaveLength(0);
    });
  });

  it("installs a NIC from its physical slot using the visual hardware picker", async () => {
    let project = useProjectStore.getState().project;
    if (!project) {
      throw new Error("The workspace project was not initialized.");
    }
    project = createDeviceCommand(project, "pc-basic-v1", { x: 200, y: 180 });
    useProjectStore.getState().createProject(project);

    render(
      <TopologyWorkspace
        onMetadataChange={vi.fn()}
        onSave={vi.fn()}
        onSaveAs={vi.fn()}
      />,
    );

    fireEvent.doubleClick(screen.getByText("PC-1"));
    const dialog = await screen.findByRole("dialog", { name: "PC-1" });
    fireEvent.click(within(dialog).getByRole("switch", { name: "PC-1 power switch" }));
    await waitFor(() => {
      expect(useProjectStore.getState().project?.devices[0].hardware.poweredOn).toBe(false);
    });

    fireEvent.click(within(dialog).getByRole("button", {
      name: "Remove 1-Port Gigabit Ethernet NIC from NIC Slot 1",
    }));
    await waitFor(() => {
      expect(useProjectStore.getState().project?.devices[0].interfaces).toHaveLength(0);
    });
    fireEvent.click(within(dialog).getByRole("button", {
      name: "Install a NIC in empty NIC Slot 2 slot",
    }));
    const picker = await within(dialog).findByRole("region", {
      name: "Available modules for NIC Slot 2",
    });
    fireEvent.click(within(picker).getByRole("button", {
      name: "Install 4-Port Gigabit Ethernet NIC in NIC Slot 2",
    }));

    await waitFor(() => {
      const pc = useProjectStore.getState().project?.devices[0];
      expect(pc?.interfaces.map(({ name }) => name)).toEqual(["Ethernet0", "Ethernet1", "Ethernet2", "Ethernet3"]);
      expect(pc?.hardware.modules.map(({ modelId }) => modelId)).toEqual(["nic-1g-rj45-quad"]);
    });
  });

  it("toggles the visible grid and snapping controls", () => {
    render(
      <TopologyWorkspace
        onMetadataChange={vi.fn()}
        onSave={vi.fn()}
        onSaveAs={vi.fn()}
      />,
    );
    const gridButton = screen.getByRole("button", { name: "Grid" });
    const snapButton = screen.getByRole("button", { name: "Snap to grid" });
    expect(gridButton.getAttribute("aria-pressed")).toBe("true");
    expect(snapButton.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(gridButton);
    fireEvent.click(snapButton);
    expect(gridButton.getAttribute("aria-pressed")).toBe("false");
    expect(snapButton.getAttribute("aria-pressed")).toBe("false");
  });

  it("automatically connects two devices using free compatible interfaces", async () => {
    let project = useProjectStore.getState().project;
    if (!project) {
      throw new Error("The workspace project was not initialized.");
    }
    let nextId = 0;
    const idGenerator = () => `automatic-${++nextId}`;
    project = createDeviceCommand(
      project,
      "pc-basic-v1",
      { x: 120, y: 120 },
      { name: "PC-A", idGenerator },
    );
    project = createDeviceCommand(
      project,
      "pc-basic-v1",
      { x: 420, y: 120 },
      { name: "PC-B", idGenerator },
    );
    useProjectStore.getState().createProject(project);

    render(
      <TopologyWorkspace
        onMetadataChange={vi.fn()}
        onSave={vi.fn()}
        onSaveAs={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Automatic connection" }));
    fireEvent.click(screen.getByText("PC-A"));
    fireEvent.click(screen.getByText("PC-B"));

    await waitFor(() => {
      expect(useProjectStore.getState().project?.connections).toHaveLength(1);
    });

    expect(useProjectStore.getState().project?.connections[0]).toMatchObject({
      cableTypeId: "copper-straight-through",
      endpointA: { deviceId: project.devices[0].id },
      endpointB: { deviceId: project.devices[1].id },
    });
    expect(screen.getByText(/Automatically connected/)).toBeTruthy();
  });

  it("offers Copper Straight-Through and omits Copper Cross-Over from new cable choices", () => {
    render(
      <TopologyWorkspace
        onMetadataChange={vi.fn()}
        onSave={vi.fn()}
        onSaveAs={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cable tool" }));

    expect(screen.getByRole("button", { name: /Copper Straight-Through/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Copper Cross-Over/ })).toBeNull();
  });

  it("persists the reset viewport in canonical project state", async () => {
    useProjectStore.getState().setViewport({ x: 160, y: -80, zoom: 1.5 });
    render(
      <TopologyWorkspace
        onMetadataChange={vi.fn()}
        onSave={vi.fn()}
        onSaveAs={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Reset view" }));

    await waitFor(() => {
      expect(useProjectStore.getState().project?.presentation.viewport).toEqual({
        x: 0,
        y: 0,
        zoom: 1,
      });
    });
  });

  it("keeps physical hardware off the canvas and opens it in the device details window", async () => {
    let project = useProjectStore.getState().project;
    if (!project) {
      throw new Error("The workspace project was not initialized.");
    }
    let nextId = 0;
    const idGenerator = () => `art-${++nextId}`;
    const modelIds = [
      "router-basic-v1",
      "switch-l2-basic-v1",
      "switch-l3-basic-v1",
      "pc-basic-v1",
      "server-basic-v1",
    ];
    for (const [index, modelId] of modelIds.entries()) {
      project = createDeviceCommand(project, modelId, { x: index * 430, y: 120 }, { idGenerator });
    }
    useProjectStore.getState().createProject(project);

    const { container } = render(
      <TopologyWorkspace
        onMetadataChange={vi.fn()}
        onSave={vi.fn()}
        onSaveAs={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(container.querySelectorAll(".topology-device-symbol")).toHaveLength(5);
    });
    expect(container.querySelectorAll(".device-port-visual")).toHaveLength(0);
    expect(container.querySelectorAll(".device-artwork")).toHaveLength(0);
    const connectionHandles = [...container.querySelectorAll<HTMLElement>(".topology-port-handle")];
    expect(connectionHandles).toHaveLength(26);
    expect(connectionHandles.every((handle) => handle.style.opacity === "0")).toBe(true);

    fireEvent.doubleClick(screen.getByText("Router-1"));
    const dialog = await screen.findByRole("dialog", { name: "Router-1" });
    expect(dialog.textContent).toContain("Physical");
    expect(dialog.textContent).toContain("Physical");
    expect((useProjectStore.getState().project?.devices[0].hardware.poweredOn)).toBe(true);
    const powerSwitch = within(dialog).getByRole("switch", { name: "Router-1 power switch" });
    expect(powerSwitch.getAttribute("aria-checked")).toBe("true");
    expect(powerSwitch.classList.contains("is-on")).toBe(true);
    expect(
      within(dialog).getByRole("img", { name: "Router-1 power LED on" }).classList.contains("is-lit"),
    ).toBe(true);
    fireEvent.click(powerSwitch);
    await waitFor(() => {
      expect(useProjectStore.getState().project?.devices[0].hardware.poweredOn).toBe(false);
      expect(powerSwitch.getAttribute("aria-checked")).toBe("false");
      expect(powerSwitch.classList.contains("is-off")).toBe(true);
      expect(
        within(dialog).getByRole("img", { name: "Router-1 power LED off" }).classList.contains("is-unlit"),
      ).toBe(true);
    });
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => {
      expect(useProjectStore.getState().project?.devices[0].hardware.poweredOn).toBe(true);
      expect(powerSwitch.getAttribute("aria-checked")).toBe("true");
      expect(powerSwitch.classList.contains("is-on")).toBe(true);
      expect(
        within(dialog).getByRole("img", { name: "Router-1 power LED on" }).classList.contains("is-lit"),
      ).toBe(true);
    });
    fireEvent.click(screen.getByRole("button", { name: "Redo" }));
    await waitFor(() => {
      expect(useProjectStore.getState().project?.devices[0].hardware.poweredOn).toBe(false);
      expect(powerSwitch.getAttribute("aria-checked")).toBe("false");
      expect(powerSwitch.classList.contains("is-off")).toBe(true);
      expect(
        within(dialog).getByRole("img", { name: "Router-1 power LED off" }).classList.contains("is-unlit"),
      ).toBe(true);
    });

    fireEvent.click(within(dialog).getByRole("tab", { name: "Interface Details" }));
    expect(dialog.textContent).toContain("Interfaces");
    expect(useProjectStore.getState().project?.devices[0].interfaces).toHaveLength(4);

    const header = dialog.querySelector(".device-window-header");
    const footer = dialog.querySelector(".device-window-footer");
    expect(header?.textContent).toContain("Router-1");
    expect(header?.textContent).toContain(useProjectStore.getState().project?.devices[0].hardware.chassisModelId);
    expect(footer).not.toBeNull();
    fireEvent.click(within(dialog).getByRole("tab", { name: "Config" }));
    expect(within(dialog).getByRole("tabpanel").textContent).toContain("Network Configuration");
    expect(within(dialog).getByRole("tabpanel").textContent)
      .toContain("This device has no configurable Ethernet interfaces.");
    expect(dialog.querySelector(".device-window-header")).toBe(header);
    expect(dialog.querySelector(".device-window-footer")).toBe(footer);
    fireEvent.click(within(dialog).getByRole("tab", { name: "Interface Details" }));
    expect(within(dialog).queryByRole("button", { name: "Apply IPv4" })).toBeNull();
    expect(dialog.querySelector(".device-window-header")).toBe(header);
    expect(dialog.querySelector(".device-window-footer")).toBe(footer);

    fireEvent.click(within(dialog).getByRole("tab", { name: "Physical" }));
    expect(dialog.querySelector(".device-window-header")).toBe(header);
    expect(dialog.querySelector(".device-window-footer")).toBe(footer);
    fireEvent.click(within(dialog).getByRole("button", { name: "Install a transceiver in empty SFP 1 slot" }));
    const modulePicker = await within(dialog).findByRole("region", { name: "Available modules for SFP 1" });
    expect(modulePicker.textContent).toContain("RJ45 copper");
    expect(modulePicker.textContent).toContain("1 Gbps");
    expect(modulePicker.textContent).toContain("One 1 Gbps RJ45 copper interface");
    expect(within(dialog).queryByRole("combobox")).toBeNull();
    const moduleCard = within(modulePicker).getByRole("button", {
      name: "Install 1000BASE-T SFP in SFP 1",
    });
    const installTransfer = makeDataTransfer();
    fireEvent.dragStart(moduleCard, { dataTransfer: installTransfer });
    const emptySlot = within(dialog).getByRole("region", { name: "SFP 1 empty expansion slot" });
    fireEvent.dragOver(emptySlot, { dataTransfer: installTransfer });
    fireEvent.drop(emptySlot, { dataTransfer: installTransfer });

    await waitFor(() => {
      expect(dialog.textContent).toContain("SFP 1/1 RJ45");
    });
    expect(dialog.textContent).not.toContain("SFP 1/2 RJ45");
    expect(dialog.textContent).toContain("1000BASE-T SFP");
    const installedRouter = useProjectStore.getState().project?.devices[0];
    expect(installedRouter?.interfaces).toHaveLength(5);
    expect(installedRouter?.hardware.modules).toHaveLength(1);
    expect(container.querySelectorAll(".device-hardware-port")).toHaveLength(5);
    expect(container.querySelectorAll(".device-port-visual")).toHaveLength(0);

    const addedInterface = installedRouter?.interfaces.find((networkInterface) =>
      networkInterface.name === "SFP 1/1 RJ45",
    );
    if (!addedInterface) {
      throw new Error("The selected module interface was not generated.");
    }
    fireEvent.click(within(dialog).getByRole("tab", { name: "Config" }));
    fireEvent.change(within(dialog).getByLabelText(`IPv4 address for ${addedInterface.name}`), {
      target: { value: "198.51.100.10" },
    });
    fireEvent.change(within(dialog).getByLabelText(`IPv4 prefix length for ${addedInterface.name}`), {
      target: { value: "24" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Apply IPv4" }));
    expect(useProjectStore.getState().project?.devices[0].interfaces.find(
      (networkInterface) => networkInterface.id === addedInterface.id,
    )?.ipv4).toMatchObject({ address: "198.51.100.10", prefixLength: 24 });
    fireEvent.click(within(dialog).getByRole("tab", { name: "Interface Details" }));
    expect(within(dialog).getByRole("tabpanel").textContent).toContain("198.51.100.10/24");
    expect(within(dialog).queryByLabelText(`IPv4 address for ${addedInterface.name}`)).toBeNull();
    expect(within(dialog).queryByRole("button", { name: "Apply IPv4" })).toBeNull();
    fireEvent.click(within(dialog).getByRole("tab", { name: "Config" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Clear" }));
    expect(useProjectStore.getState().project?.devices[0].interfaces.find(
      (networkInterface) => networkInterface.id === addedInterface.id,
    )?.ipv4).toBeNull();
    fireEvent.click(within(dialog).getByRole("tab", { name: "Physical" }));
    fireEvent.click(within(dialog).getByRole("button", {
      name: /SFP 1\/1 RJ45, RJ45 copper/,
    }));
    expect(within(dialog).getByTestId(`interface-details-${addedInterface.id}`).getAttribute("aria-current")).toBe("true");
    const administrativeSwitch = within(dialog).getByRole("switch", {
      name: `${addedInterface.name} administrative state`,
    });
    fireEvent.click(administrativeSwitch);
    await waitFor(() => {
      expect(useProjectStore.getState().project?.devices[0].interfaces.find(
        (networkInterface) => networkInterface.id === addedInterface.id,
      )?.adminEnabled).toBe(false);
      expect(useProjectStore.getState().physicalNetwork.interfaces.get(addedInterface.id)?.administrative)
        .toBe("disabled");
    });
    fireEvent.click(administrativeSwitch);
    await waitFor(() => {
      expect(useProjectStore.getState().project?.devices[0].interfaces.find(
        (networkInterface) => networkInterface.id === addedInterface.id,
      )?.adminEnabled).toBe(true);
    });

    fireEvent.click(within(dialog).getByRole("tab", { name: "Physical" }));
    const installedModuleButton = within(dialog).getByRole("button", {
      name: "Remove 1000BASE-T SFP from SFP 1",
    });
    const restoredPowerSwitch = within(dialog).getByRole("switch", { name: "Router-1 power switch" });
    fireEvent.click(restoredPowerSwitch);
    await waitFor(() => {
      expect(useProjectStore.getState().project?.devices[0].hardware.poweredOn).toBe(true);
      expect(restoredPowerSwitch.getAttribute("aria-checked")).toBe("true");
      expect(restoredPowerSwitch.classList.contains("is-on")).toBe(true);
    });
    expect((installedModuleButton as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(dialog).getByRole("switch", { name: "Router-1 power switch" }));
    await waitFor(() => {
      expect(useProjectStore.getState().project?.devices[0].hardware.poweredOn).toBe(false);
    });
    const transfer = makeDataTransfer();
    fireEvent.dragStart(installedModuleButton, { dataTransfer: transfer });
    const removalTarget = within(dialog).getByRole("region", { name: "Module removal drop target" });
    fireEvent.dragOver(removalTarget, { dataTransfer: transfer });
    fireEvent.drop(removalTarget, { dataTransfer: transfer });
    await waitFor(() => {
      expect(useProjectStore.getState().project?.devices[0].hardware.modules).toHaveLength(0);
    });
    expect(useProjectStore.getState().project?.devices[0].interfaces).toHaveLength(4);
    expect(container.querySelectorAll(".device-hardware-port")).toHaveLength(4);
  });

  it("creates a cable only after explicit source and destination interface selection", async () => {
    let project = useProjectStore.getState().project;
    if (!project) {
      throw new Error("The workspace project was not initialized.");
    }
    let nextId = 0;
    const idGenerator = () => `cable-${++nextId}`;
    project = createDeviceCommand(project, "router-basic-v1", { x: 120, y: 120 }, { idGenerator });
    project = createDeviceCommand(project, "pc-basic-v1", { x: 420, y: 120 }, { idGenerator });
    const routerBeforeInstall = project.devices[0];
    const pc = project.devices[1];
    project = installModuleCommand(
      setDevicePowerCommand(project, routerBeforeInstall.id, false),
      routerBeforeInstall.id,
      routerBeforeInstall.hardware.slots[0].id,
      "sfp-1g-base-t",
      idGenerator,
    );
    project = setDevicePowerCommand(project, routerBeforeInstall.id, true);
    const router = project.devices[0];
    useProjectStore.getState().createProject(project);

    render(
      <TopologyWorkspace
        onMetadataChange={vi.fn()}
        onSave={vi.fn()}
        onSaveAs={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Cable tool" }));
    fireEvent.click(screen.getByRole("button", { name: /Category 5e/ }));
    fireEvent.click(screen.getByTestId(`topology-device-${router.id}`));
    const sourceChoice = await screen.findByRole("button", { name: /SFP 1\/1 RJ45/ });
    fireEvent.click(sourceChoice);
    expect(await screen.findByText(/click a different destination device/)).toBeTruthy();

    fireEvent.click(screen.getByTestId(`topology-device-${router.id}`));
    expect((await screen.findByRole("alert")).textContent).toContain("Choose a different destination device.");

    fireEvent.click(screen.getByTestId(`topology-device-${pc.id}`));
    fireEvent.click(await screen.findByRole("button", { name: /Ethernet0/ }));
    fireEvent.click(screen.getByRole("button", { name: "Create cable" }));

    await waitFor(() => {
      expect(useProjectStore.getState().project?.connections).toHaveLength(1);
    });
    const connection = useProjectStore.getState().project?.connections[0];
    const sourceInterface = router.interfaces.find((networkInterface) =>
      networkInterface.moduleInstanceId === router.hardware.modules[0].id,
    );
    if (!sourceInterface) {
      throw new Error("The router transceiver interface was not generated.");
    }
    expect(connection?.endpointA).toEqual({ deviceId: router.id, interfaceId: sourceInterface.id });
    expect(connection?.endpointB).toEqual({ deviceId: pc.id, interfaceId: pc.interfaces[0].id });
    const connectedProject = useProjectStore.getState().project;
    if (!connectedProject) {
      throw new Error("The project closed during cable creation.");
    }
    const projectedEdge = projectTopologyEdges(connectedProject)[0];
    expect(projectedEdge.sourceHandle).toBe(`source-${sourceInterface.id}`);
    expect(projectedEdge.targetHandle).toBe(`target-${pc.interfaces[0].id}`);
    expect(projectedEdge.data?.connection.id).toBe(connection?.id);
    expect((await screen.findByRole("status")).textContent).toContain("Cable created");
  });

  it("explains incompatible media in the destination interface selector", async () => {
    let project = useProjectStore.getState().project;
    if (!project) {
      throw new Error("The workspace project was not initialized.");
    }
    let nextId = 0;
    const idGenerator = () => `media-${++nextId}`;
    project = createDeviceCommand(project, "router-basic-v1", { x: 120, y: 120 }, { idGenerator });
    project = createDeviceCommand(project, "pc-basic-v1", { x: 420, y: 120 }, { idGenerator });
    const router = project.devices[0];
    const pc = project.devices[1];
    const slot = router.hardware.slots[0];
    project = installModuleCommand(
      setDevicePowerCommand(project, router.id, false),
      router.id,
      slot.id,
      "sfp-1g-sx",
      idGenerator,
    );
    const installedRouter = project.devices[0];
    const fiberInterface = installedRouter.interfaces.find((networkInterface) =>
      networkInterface.moduleInstanceId === installedRouter.hardware.modules[0].id,
    );
    if (!fiberInterface) {
      throw new Error("The fiber module interface was not created.");
    }
    useProjectStore.getState().createProject(project);

    render(
      <TopologyWorkspace
        onMetadataChange={vi.fn()}
        onSave={vi.fn()}
        onSaveAs={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Cable tool" }));
    fireEvent.click(screen.getByRole("button", { name: /OM3 LC Duplex/ }));
    fireEvent.click(screen.getByTestId(`topology-device-${router.id}`));
    fireEvent.click(await screen.findByRole("button", { name: /SFP 1\/1 LC Duplex/ }));
    fireEvent.click(screen.getByTestId(`topology-device-${pc.id}`));
    expect(await screen.findByText(/No compatible, available interfaces/)).toBeTruthy();
    const incompatibleInterface = await screen.findByRole("button", { name: /Ethernet0/ });
    expect((incompatibleInterface as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Create cable" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("guides cable troubleshooting without exposing the exact failure", async () => {
    const project = parseProjectDocument(JSON.stringify(exampleProjectJson));
    const connection = project.connections[0];
    useProjectStore.getState().createProject(project);
    render(
      <TopologyInspector
        deviceId={null}
        connectionId={connection.id}
        hoveredConnectionId={null}
        onMetadataChange={vi.fn()}
        onOpenDeviceDetails={vi.fn()}
      />,
    );

    const details = await screen.findByRole("complementary", { name: "Connection details" });
    expect(details.textContent).not.toContain("Transmitted packets");
    expect(screen.queryByRole("region", { name: "Guided troubleshooting" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Troubleshoot" }));
    const guide = screen.getByRole("region", { name: "Guided troubleshooting" });
    expect(guide.textContent).toContain("Suggested checks");
    expect(guide.textContent).toContain("Inspect the cable and its connectors.");
    const cableCheck = screen.getByRole("checkbox", { name: "Inspect the cable and its connectors." });
    expect((cableCheck as HTMLInputElement).checked).toBe(false);
    fireEvent.click(cableCheck);
    expect((cableCheck as HTMLInputElement).checked).toBe(true);
    expect(guide.textContent).toContain("Level 1 hint");
    fireEvent.click(screen.getByRole("button", { name: "Get another hint" }));
    expect(guide.textContent).toContain("Level 2 hint");
    expect(details.textContent).toContain("Warning");
    expect(details.textContent).not.toContain("Healthy");

    useProjectStore.getState().updateProject((current) => ({
      ...current,
      devices: current.devices.map((device) => ({
        ...device,
        interfaces: device.interfaces.map((networkInterface) =>
          networkInterface.id === connection.endpointA.interfaceId
            ? { ...networkInterface, adminEnabled: false }
            : networkInterface,
        ),
      })),
    }));
    await waitFor(() => {
      expect(details.textContent).toContain("Down");
    });
    expect(details.textContent).toContain("Connection unavailable");
    expect(details.textContent).not.toMatch(/administratively disabled|powered off/i);
  });

  it("keeps the troubleshooting action available for a hovered cable inspector", async () => {
    const project = parseProjectDocument(JSON.stringify(exampleProjectJson));
    const connection = project.connections[0];
    useProjectStore.getState().createProject(project);
    const onInspectorEnter = vi.fn();
    const onInspectorLeave = vi.fn();
    render(
      <TopologyInspector
        deviceId={null}
        connectionId={null}
        hoveredConnectionId={connection.id}
        onCableInspectorMouseEnter={onInspectorEnter}
        onCableInspectorMouseLeave={onInspectorLeave}
        onMetadataChange={vi.fn()}
        onOpenDeviceDetails={vi.fn()}
      />,
    );

    const details = screen.getByRole("complementary", { name: "Connection details" });
    fireEvent.mouseEnter(details);
    fireEvent.mouseLeave(details);
    expect(onInspectorEnter).toHaveBeenCalledOnce();
    expect(onInspectorLeave).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Troubleshoot" }));

    expect(screen.getByRole("region", { name: "Guided troubleshooting" })).toBeTruthy();
  });

  it("keeps missing live simulation data distinct from a confirmed cable failure", () => {
    const project = parseProjectDocument(JSON.stringify(exampleProjectJson));
    const connection = project.connections[0];
    useProjectStore.getState().createProject(project);
    render(
      <TopologyInspector
        deviceId={null}
        connectionId={connection.id}
        hoveredConnectionId={null}
        onMetadataChange={vi.fn()}
        onOpenDeviceDetails={vi.fn()}
      />,
    );

    const details = screen.getByRole("complementary", { name: "Connection details" });
    expect(screen.getByRole("status", { name: "Cable status: Warning" })).toBeTruthy();
    expect(details.textContent).toContain("reachability information is not available");
    expect(details.textContent).not.toContain("Unknown (not verified)");
    expect(screen.queryByRole("region", { name: "Guided troubleshooting" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Troubleshoot" }));
    const guide = screen.getByRole("region", { name: "Guided troubleshooting" });
    expect(guide.textContent).toContain("Suggested checks");
    expect(guide.textContent).not.toMatch(/not configured|not simulated|unreachable/i);
  });

  it("does not reveal a powered-off router as the cause in the device UI", async () => {
    let project = useProjectStore.getState().project;
    if (!project) {
      throw new Error("The workspace project was not initialized.");
    }
    project = createDeviceCommand(project, "router-basic-v1", { x: 120, y: 120 });
    const router = project.devices[0];
    project = setDevicePowerCommand(project, router.id, false);
    useProjectStore.getState().createProject(project);

    const { container } = render(
      <TopologyWorkspace
        onMetadataChange={vi.fn()}
        onSave={vi.fn()}
        onSaveAs={vi.fn()}
      />,
    );
    const node = await screen.findByTestId(`topology-device-${router.id}`);
    expect(node.getAttribute("title")).toContain("Status: Down");
    expect(node.getAttribute("title")).not.toMatch(/Power: Off|powered off/i);
    fireEvent.click(node);
    await waitFor(() => {
      expect(container.querySelector(".topology-inspector")?.textContent)
        .toContain("Inspect this device and its connected interfaces");
    });
    expect(container.querySelector(".topology-inspector")?.textContent)
      .not.toMatch(/powered off|Power: Off/i);
  });
});
