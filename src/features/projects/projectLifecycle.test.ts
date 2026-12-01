import { describe, expect, it } from "vitest";
import exampleProjectJson from "../../../examples/first-network-scenario.json";
import { parseProjectDocument } from "../../domain/project/projectSerialization";
import { migrateV1ToV2 } from "../../domain/project/projectMigration";
import type { LegacyProjectDocument } from "../../domain/project/types";
import type { ProjectDocument } from "../../domain/project/types";
import {
  createConnectionCommand,
  createDeviceCommand,
  installModuleCommand,
  setDevicePowerCommand,
  setInterfaceIpv4Command,
  setInterfaceIpv4ModeCommand,
} from "../../domain/commands/projectCommands";
import {
  createProjectDocument,
  openProjectDocument,
  saveProjectAsDocument,
  saveProjectDocument,
  type ProjectFileAdapter,
} from "./projectLifecycle";

class MemoryProjectFiles implements ProjectFileAdapter {
  files = new Map<string, string>();
  openPath: string | null = null;
  savePath: string | null = null;
  writes = 0;

  async chooseOpenFile() {
    return this.openPath;
  }

  async chooseSaveFile() {
    return this.savePath;
  }

  async readFile(path: string) {
    const contents = this.files.get(path);
    if (contents === undefined) {
      throw new Error(`Missing test file: ${path}`);
    }
    return contents;
  }

  async writeFile(path: string, contents: string) {
    this.files.set(path, contents);
    this.writes += 1;
  }
}

function getExampleProject(): ProjectDocument {
  return parseProjectDocument(JSON.stringify(exampleProjectJson));
}

describe("project lifecycle", () => {
  it("creates an empty version 7 project with stable metadata fields", () => {
    const project = createProjectDocument(
      "  Campus Backbone  ",
      "  Initial engineering workspace  ",
      "project-campus-backbone",
      new Date("2026-02-03T04:05:06.000Z"),
    );

    expect(project.metadata.name).toBe("Campus Backbone");
    expect(project.metadata.description).toBe("Initial engineering workspace");
    expect(project.metadata.createdAt).toBe("2026-02-03T04:05:06.000Z");
    expect(project.devices).toEqual([]);
    expect(project.schemaVersion).toBe(7);
  });

  it("rejects an empty project name", () => {
    expect(() => createProjectDocument("   ")).toThrow(/metadata\/name/);
  });

  it("saves a .netlab file and preserves device configuration when reopened", async () => {
    const files = new MemoryProjectFiles();
    files.savePath = "C:\\projects\\campus-core";
    let project = getExampleProject();
    const pcs = project.devices.filter((device) => device.kind === "pc");
    const pcA = pcs[0];
    const pcB = pcs[1];
    if (!pcA || !pcB) {
      throw new Error("The scenario fixture does not contain two PCs.");
    }
    project = setInterfaceIpv4Command(project, pcA.id, pcA.interfaces[0].id, {
      address: "192.0.2.10",
      prefixLength: 24,
      dnsServer: "192.0.2.53",
    });
    project = setInterfaceIpv4ModeCommand(project, pcB.id, pcB.interfaces[0].id, "dhcp");
    const expectedSaveTime = new Date("2026-02-04T07:08:09.000Z");

    const saved = await saveProjectDocument(files, project, null, expectedSaveTime);
    expect(saved?.filePath).toBe("C:\\projects\\campus-core.netlab");
    expect(files.writes).toBe(1);

    files.openPath = saved?.filePath ?? null;
    const reopened = await openProjectDocument(files);
    expect(reopened?.project.devices).toEqual(project.devices);
    expect(reopened?.project.connections).toEqual(project.connections);
    expect(reopened?.project.devices.find((device) => device.id === pcA.id)?.interfaces[0]).toMatchObject({
      ipv4Mode: "static",
      ipv4: { address: "192.0.2.10", prefixLength: 24, dnsServer: "192.0.2.53" },
    });
    expect(reopened?.project.devices.find((device) => device.id === pcB.id)?.interfaces[0]).toMatchObject({
      ipv4Mode: "dhcp",
      ipv4: null,
    });
    expect(reopened?.project.metadata.updatedAt).toBe(expectedSaveTime.toISOString());
  });

  it("round-trips installed hardware, generated interfaces, MACs, and cables", async () => {
    const files = new MemoryProjectFiles();
    files.savePath = "C:\\projects\\modular-topology.netlab";
    let nextId = 0;
    const idGenerator = () => `roundtrip-${++nextId}`;
    let project = getExampleProject();
    const networkSwitch = project.devices.find((device) => device.kind === "ethernet-switch");
    if (!networkSwitch) {
      throw new Error("The scenario fixture does not contain a switch.");
    }
    project = setDevicePowerCommand(project, networkSwitch.id, false);
    project = installModuleCommand(
      project,
      networkSwitch.id,
      networkSwitch.hardware.slots[12].id,
      "sfp-1g-base-t",
      idGenerator,
    );
    project = createDeviceCommand(project, "server-basic-v1", { x: 1100, y: 240 }, { idGenerator });
    const installedSwitch = project.devices.find((device) => device.id === networkSwitch.id);
    const server = project.devices.find((device) => device.kind === "server");
    if (!installedSwitch || !server) {
      throw new Error("The modular topology fixture is incomplete.");
    }
    project = createConnectionCommand(
      project,
      {
        deviceId: installedSwitch.id,
        interfaceId: installedSwitch.interfaces.find((networkInterface) =>
          networkInterface.moduleInstanceId === installedSwitch.hardware.modules[
            installedSwitch.hardware.modules.length - 1
          ]?.id,
        )!.id,
      },
      { deviceId: server.id, interfaceId: server.interfaces[0].id },
      idGenerator,
    );

    const saved = await saveProjectDocument(files, project, null);
    files.openPath = saved?.filePath ?? null;
    const reopened = await openProjectDocument(files);
    const restoredSwitch = reopened?.project.devices.find((device) => device.id === installedSwitch.id);

    expect(restoredSwitch?.hardware).toEqual(installedSwitch.hardware);
    expect(restoredSwitch?.ports).toEqual(installedSwitch.ports);
    expect(restoredSwitch?.interfaces).toEqual(installedSwitch.interfaces);
    expect(reopened?.project.connections).toEqual(project.connections);
  });

  it("migrates v1 to v7 in memory without modifying the original before save", async () => {
    const files = new MemoryProjectFiles();
    const original = JSON.stringify(exampleProjectJson);
    files.openPath = "C:\\projects\\legacy.netlab";
    files.files.set(files.openPath, original);

    const opened = await openProjectDocument(files);

    expect(opened?.wasMigrated).toBe(true);
    expect(opened?.project.schemaVersion).toBe(7);
    expect(opened?.project.devices.every(({ hardware }) => hardware.poweredOn)).toBe(true);
    expect(opened?.project.devices[0].interfaces[0].macAddress).toBe("02:BF:0E:14:D9:4B");
    expect(opened?.project.connections).toHaveLength(2);
    expect(files.files.get(files.openPath)).toBe(original);
    expect(files.writes).toBe(0);
  });

  it("migrates v2 projects in memory and defaults devices to powered on", async () => {
    const files = new MemoryProjectFiles();
    const currentProject = getExampleProject();
    const version2Project = migrateV1ToV2(exampleProjectJson as LegacyProjectDocument);
    const original = JSON.stringify(version2Project);
    files.openPath = "C:\\projects\\version-two.netlab";
    files.files.set(files.openPath, original);

    const opened = await openProjectDocument(files);

    expect(opened?.wasMigrated).toBe(true);
    expect(opened?.project.schemaVersion).toBe(7);
    expect(opened?.project.devices.every(({ hardware }) => hardware.poweredOn)).toBe(true);
    expect(opened?.project.devices.map(({ interfaces }) => interfaces.map(({ macAddress }) => macAddress)))
      .toEqual(currentProject.devices.map(({ interfaces }) => interfaces.map(({ macAddress }) => macAddress)));
    expect(files.files.get(files.openPath)).toBe(original);
    expect(files.writes).toBe(0);
  });

  it("leaves an invalid v1 source file unchanged when migration fails", async () => {
    const files = new MemoryProjectFiles();
    const original = JSON.stringify(exampleProjectJson).replace(
      '"portId":"port-sw-gi01"',
      '"portId":"missing-port"',
    );
    expect(original).toContain('"portId":"missing-port"');
    files.openPath = "C:\\projects\\invalid-legacy.netlab";
    files.files.set(files.openPath, original);

    await expect(openProjectDocument(files)).rejects.toThrow();
    expect(files.files.get(files.openPath)).toBe(original);
    expect(files.writes).toBe(0);
  });

  it("preserves the previous file when a save write fails", async () => {
    class FailingProjectFiles extends MemoryProjectFiles {
      async writeFile() {
        throw new Error("Simulated write failure");
      }
    }
    const files = new FailingProjectFiles();
    const destination = "C:\\projects\\existing.netlab";
    const original = JSON.stringify(exampleProjectJson);
    files.files.set(destination, original);

    await expect(saveProjectDocument(files, getExampleProject(), destination)).rejects.toThrow(
      "Simulated write failure",
    );
    expect(files.files.get(destination)).toBe(original);
  });

  it("uses a separate destination for Save As without altering the source", async () => {
    const files = new MemoryProjectFiles();
    files.savePath = "D:\\deliverables\\review.netlab";
    const project = getExampleProject();

    const saved = await saveProjectAsDocument(
      files,
      project,
      new Date("2026-03-04T05:06:07.000Z"),
    );

    expect(saved?.filePath).toBe(files.savePath);
    expect(files.files.has(saved?.filePath ?? "")).toBe(true);
    expect(project.metadata.updatedAt).not.toBe(saved?.project.metadata.updatedAt);
  });

  it("does not write invalid projects and rejects non-.netlab destinations", async () => {
    const files = new MemoryProjectFiles();
    const project = getExampleProject();
    project.metadata.name = "";
    files.savePath = "C:\\projects\\invalid.netlab";

    await expect(saveProjectDocument(files, project, null)).rejects.toThrow();
    expect(files.writes).toBe(0);

    const validProject = getExampleProject();
    files.savePath = "C:\\projects\\project.json";
    await expect(saveProjectAsDocument(files, validProject)).rejects.toThrow(".netlab");
    expect(files.writes).toBe(0);
  });

  it("treats a cancelled native file dialog as a no-op", async () => {
    const files = new MemoryProjectFiles();
    const project = getExampleProject();

    expect(await openProjectDocument(files)).toBeNull();
    expect(await saveProjectDocument(files, project, null)).toBeNull();
    expect(files.writes).toBe(0);
  });
});
