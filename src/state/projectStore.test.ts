import { afterEach, describe, expect, it } from "vitest";
import exampleProjectJson from "../../examples/first-network-scenario.json";
import { parseProjectDocumentWithMigration } from "../domain/project/projectSerialization";
import {
  createDeviceCommand,
  deleteConnectionCommand,
  setDevicePowerCommand,
  setInterfaceAdminStateCommand,
} from "../domain/commands/projectCommands";
import { createProjectDocument } from "../features/projects/projectLifecycle";
import { useProjectStore } from "./projectStore";

afterEach(() => {
  useProjectStore.getState().closeProject();
});

describe("project store", () => {
  it("tracks edits and preserves exact project identities through undo and redo", () => {
    const project = createProjectDocument("Store test", "", "project-store-test");
    const store = useProjectStore.getState();
    store.createProject(project);
    const initial = useProjectStore.getState().project;
    if (!initial) {
      throw new Error("Project creation did not populate the store.");
    }

    useProjectStore.getState().updateProject((current) => ({
      ...current,
      metadata: { ...current.metadata, name: "Renamed" },
    }));
    expect(useProjectStore.getState().isDirty).toBe(true);
    useProjectStore.getState().undo();
    expect(useProjectStore.getState().project).toEqual(initial);
    expect(useProjectStore.getState().isDirty).toBe(true);
    useProjectStore.getState().redo();
    expect(useProjectStore.getState().project?.metadata.name).toBe("Renamed");
    expect(useProjectStore.getState().isDirty).toBe(true);
  });

  it("restores device, interface, and MAC identities when a topology command is redone", () => {
    const project = createProjectDocument("Undo test", "", "project-undo-test");
    useProjectStore.getState().createProject(project);
    useProjectStore.getState().executeProjectCommand((current) =>
      createDeviceCommand(current, "router-basic-v1", { x: 24, y: 48 }, {
        idGenerator: (() => {
          let id = 0;
          return () => `undo-${++id}`;
        })(),
      }),
    );
    const created = useProjectStore.getState().project?.devices[0];
    if (!created) {
      throw new Error("The topology command did not create its device.");
    }

    useProjectStore.getState().undo();
    expect(useProjectStore.getState().project?.devices).toHaveLength(0);
    useProjectStore.getState().redo();
    const redone = useProjectStore.getState().project?.devices[0];
    expect(redone?.id).toBe(created.id);
    expect(redone?.interfaces.map((networkInterface) => networkInterface.id)).toEqual(
      created.interfaces.map((networkInterface) => networkInterface.id),
    );
    expect(redone?.interfaces.map((networkInterface) => networkInterface.macAddress)).toEqual(
      created.interfaces.map((networkInterface) => networkInterface.macAddress),
    );
  });

  it("tracks power changes as undoable project edits", () => {
    const project = createProjectDocument("Power undo", "", "project-power-undo");
    const deviceProject = createDeviceCommand(project, "router-basic-v1", { x: 0, y: 0 }, {
      idGenerator: (() => {
        let id = 0;
        return () => `power-${++id}`;
      })(),
    });
    useProjectStore.getState().createProject(deviceProject);
    const deviceId = deviceProject.devices[0].id;

    useProjectStore.getState().executeProjectCommand((current) =>
      setDevicePowerCommand(current, deviceId, false),
    );
    expect(useProjectStore.getState().project?.devices[0].hardware.poweredOn).toBe(false);
    useProjectStore.getState().undo();
    expect(useProjectStore.getState().project?.devices[0].hardware.poweredOn).toBe(true);
    useProjectStore.getState().redo();
    expect(useProjectStore.getState().project?.devices[0].hardware.poweredOn).toBe(false);
  });

  it("recomputes physical state through administrative changes, power, undo, and redo", () => {
    const parsed = parseProjectDocumentWithMigration(JSON.stringify(exampleProjectJson));
    useProjectStore.getState().createProject(parsed.project);
    const connection = parsed.project.connections[0];
    const endpoint = parsed.project.devices.find((device) =>
      device.id === connection.endpointA.deviceId,
    );
    if (!endpoint) {
      throw new Error("The physical link endpoint is missing.");
    }

    expect(useProjectStore.getState().physicalNetwork.connections.get(connection.id)?.physicalLinkState)
      .toBe("connected");
    useProjectStore.getState().executeProjectCommand((current) =>
      setInterfaceAdminStateCommand(
        current,
        endpoint.id,
        connection.endpointA.interfaceId,
        false,
      ),
    );
    expect(useProjectStore.getState().physicalNetwork.connections.get(connection.id)?.physicalLinkState)
      .toBe("failed");
    useProjectStore.getState().undo();
    expect(useProjectStore.getState().physicalNetwork.connections.get(connection.id)?.physicalLinkState)
      .toBe("connected");
    useProjectStore.getState().redo();
    expect(useProjectStore.getState().physicalNetwork.connections.get(connection.id)?.physicalLinkState)
      .toBe("failed");

    useProjectStore.getState().undo();
    useProjectStore.getState().executeProjectCommand((current) =>
      setDevicePowerCommand(current, endpoint.id, false),
    );
    expect(useProjectStore.getState().physicalNetwork.connections.get(connection.id)?.physicalLinkState)
      .toBe("failed");
    useProjectStore.getState().undo();
    expect(useProjectStore.getState().physicalNetwork.connections.get(connection.id)?.physicalLinkState)
      .toBe("connected");
  });

  it("disconnects both interface states and restores the link through undo and redo", () => {
    const parsed = parseProjectDocumentWithMigration(JSON.stringify(exampleProjectJson));
    useProjectStore.getState().createProject(parsed.project);
    const connection = parsed.project.connections[0];
    const endpointA = connection.endpointA.interfaceId;
    const endpointB = connection.endpointB.interfaceId;

    useProjectStore.getState().executeProjectCommand((current) =>
      deleteConnectionCommand(current, connection.id),
    );
    expect(useProjectStore.getState().physicalNetwork.connections.has(connection.id)).toBe(false);
    expect(useProjectStore.getState().physicalNetwork.interfaces.get(endpointA)).toMatchObject({
      physicalLink: "disconnected",
      operational: "down",
      connectionId: null,
    });
    expect(useProjectStore.getState().physicalNetwork.interfaces.get(endpointB)).toMatchObject({
      physicalLink: "disconnected",
      operational: "down",
      connectionId: null,
    });

    useProjectStore.getState().undo();
    expect(useProjectStore.getState().physicalNetwork.connections.get(connection.id)?.physicalLinkState)
      .toBe("connected");
    useProjectStore.getState().redo();
    expect(useProjectStore.getState().physicalNetwork.interfaces.get(endpointA)?.physicalLink)
      .toBe("disconnected");
    expect(useProjectStore.getState().physicalNetwork.interfaces.get(endpointB)?.physicalLink)
      .toBe("disconnected");
  });

  it("invalidates redo history after a non-history presentation edit", () => {
    const project = createProjectDocument("Redo test", "", "project-redo-test");
    useProjectStore.getState().createProject(project);
    useProjectStore.getState().executeProjectCommand((current) =>
      createDeviceCommand(current, "router-basic-v1", { x: 24, y: 48 }, {
        idGenerator: (() => {
          let id = 0;
          return () => `redo-${++id}`;
        })(),
      }),
    );
    useProjectStore.getState().updateProject((current) => ({
      ...current,
      devices: current.devices.map((device) => ({ ...device, name: "Renamed" })),
    }));
    useProjectStore.getState().undo();
    expect(useProjectStore.getState().canRedo).toBe(true);

    useProjectStore.getState().setViewport({ x: 24, y: 48, zoom: 1.2 });
    useProjectStore.getState().redo();

    expect(useProjectStore.getState().canRedo).toBe(false);
    expect(useProjectStore.getState().project?.devices[0].name).not.toBe("Renamed");
    expect(useProjectStore.getState().project?.presentation.viewport).toEqual({ x: 24, y: 48, zoom: 1.2 });
  });

  it("marks migrated projects dirty until their v5 document is saved", () => {
    const project = useProjectStore.getState();
    const migrated = createProjectDocument("Migration", "", "project-migration-store");
    project.openProject(migrated, "C:\\project.netlab", true);
    expect(useProjectStore.getState().isDirty).toBe(true);
    useProjectStore.getState().markSaved(migrated, "C:\\project.netlab");
    expect(useProjectStore.getState().isDirty).toBe(false);
  });

  it("preserves edits made while an earlier project snapshot is being saved", () => {
    const project = createProjectDocument("Save race", "", "project-save-race");
    useProjectStore.getState().createProject(project);
    useProjectStore.getState().updateProject((current) => ({
      ...current,
      metadata: { ...current.metadata, name: "Snapshot being saved" },
    }));
    const saveSnapshot = useProjectStore.getState().project;
    if (!saveSnapshot) {
      throw new Error("The project snapshot was not available.");
    }

    useProjectStore.getState().updateProject((current) => ({
      ...current,
      metadata: { ...current.metadata, name: "Newer unsaved edit" },
    }));
    useProjectStore.getState().markSaved({
      ...saveSnapshot,
      metadata: {
        ...saveSnapshot.metadata,
        updatedAt: "2026-11-30T15:00:00.000Z",
      },
    }, "C:\\save-race.netlab");

    expect(useProjectStore.getState().project?.metadata.name).toBe("Newer unsaved edit");
    expect(useProjectStore.getState().savedProject?.metadata.name).toBe("Snapshot being saved");
    expect(useProjectStore.getState().isDirty).toBe(true);
    expect(useProjectStore.getState().projectPath).toBe("C:\\save-race.netlab");

    useProjectStore.getState().undo();
    expect(useProjectStore.getState().project?.metadata.name).toBe("Snapshot being saved");
    expect(useProjectStore.getState().isDirty).toBe(false);
  });

  it("reopens the migrated fixture as a v6 document without changing persisted MACs", () => {
    const parsed = parseProjectDocumentWithMigration(JSON.stringify(exampleProjectJson));
    useProjectStore.getState().openProject(parsed.project, "C:\\example.netlab", parsed.wasMigrated);
    expect(useProjectStore.getState().project?.schemaVersion).toBe(7);
    expect(useProjectStore.getState().project?.devices[0].interfaces[0].macAddress).toBe("02:BF:0E:14:D9:4B");
    expect(useProjectStore.getState().isDirty).toBe(true);
  });
});
