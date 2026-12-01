import { describe, expect, it } from "vitest";
import { createProjectDocument } from "../../features/projects/projectLifecycle";
import { createDeviceFromModel } from "./deviceFactory";
import { addHardwareModule } from "./hardwareFactory";
import { generateMacAddress } from "./macAddress";
import { validateProjectDocument } from "../project/projectValidation";

describe("network device factory", () => {
  it("creates the default hardware profiles from the catalog", () => {
    const project = createProjectDocument("Hardware test", "", "project-hardware-test");
    const idGenerator = (() => {
      let id = 0;
      return () => `id-${++id}`;
    })();

    const router = createDeviceFromModel(project, "router-basic-v1", { idGenerator });
    const l2Switch = createDeviceFromModel(project, "switch-l2-basic-v1", { idGenerator });
    const l3Switch = createDeviceFromModel(project, "switch-l3-basic-v1", { idGenerator });
    const pc = createDeviceFromModel(project, "pc-basic-v1", { idGenerator });
    const server = createDeviceFromModel(project, "server-basic-v1", { idGenerator });

    expect([router, l2Switch, l3Switch, pc, server].map((device) => device.ports.length)).toEqual([4, 3, 3, 1, 2]);
    expect(router.hardware.slots.filter((slot) => slot.slotType === "sfp")).toHaveLength(2);
    expect(router.hardware.slots.filter((slot) => slot.slotType === "sfp-plus")).toHaveLength(4);
    expect(l2Switch.hardware.slots.filter((slot) => slot.slotType === "sfp")).toHaveLength(12);
    expect(l2Switch.hardware.slots[0].label).toBe("SFP 1");
    expect(pc.hardware.slots.filter((slot) => slot.slotType === "nic")).toHaveLength(2);
    expect(server.hardware.slots.filter((slot) => slot.slotType === "nic")).toHaveLength(4);
    expect(pc.hardware.modules.map((module) => module.modelId)).toEqual(["nic-1g-rj45-single"]);
    expect(server.hardware.modules.map((module) => module.modelId)).toEqual(["nic-1g-rj45-dual"]);
    expect(pc.interfaces.map(({ name }) => name)).toEqual(["Ethernet0"]);
    expect(server.interfaces.map(({ name }) => name)).toEqual(["Ethernet0", "Ethernet1"]);
    expect([l2Switch.name, l3Switch.name]).toEqual(["Layer 2 Switch-1", "Layer 3 Switch-1"]);
    expect(new Set([router, l2Switch, l3Switch, pc, server].map((device) => device.id)).size).toBe(5);
    const macAddresses = [router, l2Switch, l3Switch, pc, server]
      .flatMap((device) => device.interfaces.flatMap(({ macAddress }) => macAddress ? [macAddress] : []));
    expect(new Set(macAddresses).size).toBe(macAddresses.length);
  });

  it("implements the documented deterministic locally administered MAC vectors", () => {
    expect(generateMacAddress("project-first-ping", "if-pc-a-eth0")).toBe("02:BF:0E:14:D9:4B");
    expect(generateMacAddress("project-first-ping", "if-pc-b-eth0")).toBe("02:28:DC:79:E8:C8");
    expect(
      generateMacAddress("project-first-ping", "collision-test-if", new Set(["02:8C:B5:2B:A0:FB"])),
    ).toBe("02:8C:B5:2B:9F:48");
  });

  it("installs a compatible module and generates persistent interfaces", () => {
    const project = createProjectDocument("Module test", "", "project-module-test");
    const device = createDeviceFromModel(project, "router-basic-v1", {
      idGenerator: (() => {
        let id = 0;
        return () => `device-${++id}`;
      })(),
    });
    const updated = addHardwareModule(
      { ...project, devices: [device] },
      device,
      device.hardware.slots[0].id,
      "sfp-1g-base-t",
      (() => {
        let id = 100;
        return () => `module-${++id}`;
      })(),
    );

    expect(updated.ports).toHaveLength(device.ports.length + 1);
    expect(updated.interfaces).toHaveLength(device.interfaces.length + 1);
    expect(updated.interfaces.find((networkInterface) =>
      networkInterface.moduleInstanceId === updated.hardware.modules[0].id,
    )?.moduleInstanceId).toBe(updated.hardware.modules[0].id);
  });

  it("generates LC fiber and multi-port NIC interfaces from installed hardware profiles", () => {
    const project = createProjectDocument("Generated hardware", "", "project-generated-hardware");
    const idGenerator = (() => {
      let id = 0;
      return () => `generated-${++id}`;
    })();
    const router = createDeviceFromModel(project, "router-basic-v1", { idGenerator });
    const fiberRouter = addHardwareModule(
      { ...project, devices: [router] },
      router,
      router.hardware.slots[0].id,
      "sfp-1g-lx",
      idGenerator,
    );
    expect(fiberRouter.ports.find((port) => port.moduleInstanceId === fiberRouter.hardware.modules[0].id)).toMatchObject({
      connector: "lc",
      medium: "fiber",
      fiberMode: "singlemode",
      speedMbps: 1000,
    });

    const pc = createDeviceFromModel(project, "pc-basic-v1", { idGenerator });
    const expandedPc = addHardwareModule(
      { ...project, devices: [pc] },
      pc,
      pc.hardware.slots[1].id,
      "nic-1g-rj45-quad",
      idGenerator,
    );
    expect(expandedPc.interfaces.map(({ name }) => name)).toEqual([
      "Ethernet0",
      "Ethernet1",
      "Ethernet2",
      "Ethernet3",
      "Ethernet4",
    ]);
    expect(expandedPc.interfaces.map(({ moduleInstanceId }) => moduleInstanceId)).toEqual([
      pc.hardware.modules[0].id,
      expandedPc.hardware.modules[1].id,
      expandedPc.hardware.modules[1].id,
      expandedPc.hardware.modules[1].id,
      expandedPc.hardware.modules[1].id,
    ]);
  });

  it("models 1G SX fiber standards while retaining older v6 module records", () => {
    const project = createProjectDocument("SX compatibility", "", "project-sx-compatibility");
    const idGenerator = (() => {
      let id = 0;
      return () => `sx-${++id}`;
    })();
    const router = createDeviceFromModel(project, "router-basic-v1", { idGenerator });
    const installedRouter = addHardwareModule(
      { ...project, devices: [router] },
      router,
      router.hardware.slots[0].id,
      "sfp-1g-sx",
      idGenerator,
    );
    const sxPort = installedRouter.ports.find((port) =>
      port.moduleInstanceId === installedRouter.hardware.modules[0].id,
    );
    expect(sxPort).toMatchObject({
      fiberMode: "multimode",
      fiberStandards: ["OM1", "OM2", "OM3", "OM4", "OM5"],
      wavelengthNm: 850,
    });

    const legacyPort = { ...sxPort! };
    delete legacyPort.fiberStandards;
    delete legacyPort.wavelengthNm;
    const legacyProject = {
      ...project,
      devices: [{
        ...installedRouter,
        ports: installedRouter.ports.map((port) => port.id === legacyPort.id ? legacyPort : port),
      }],
    };
    expect(validateProjectDocument(legacyProject).devices[0].ports).toContainEqual(legacyPort);
  });

  it("enforces SFP form-factor speeds and generates the selected copper profile", () => {
    const project = createProjectDocument("SFP compatibility", "", "project-sfp-compatibility");
    const idGenerator = (() => {
      let id = 0;
      return () => `sfp-${++id}`;
    })();
    const router = createDeviceFromModel(project, "router-basic-v1", { idGenerator });
    const with10GBaseT = addHardwareModule(
      { ...project, devices: [router] },
      router,
      router.hardware.slots[2].id,
      "sfp-plus-10g-base-t",
      idGenerator,
    );

    expect(with10GBaseT.ports.find((port) => port.moduleInstanceId === with10GBaseT.hardware.modules[0].id)).toMatchObject({
      connector: "rj45",
      medium: "copper",
      speedMbps: 10000,
    });
    expect(with10GBaseT.interfaces.find((networkInterface) =>
      networkInterface.moduleInstanceId === with10GBaseT.hardware.modules[0].id,
    )?.moduleInstanceId).toBe(with10GBaseT.hardware.modules[0].id);
    expect(() => addHardwareModule(
      { ...project, devices: [router] },
      router,
      router.hardware.slots[0].id,
      "sfp-plus-10g-base-t",
      idGenerator,
    )).toThrow(/not compatible/);
  });
});
