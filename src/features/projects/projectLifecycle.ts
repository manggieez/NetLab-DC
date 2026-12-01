import {
  parseProjectDocumentWithMigration,
  serializeProjectDocument,
} from "../../domain/project/projectSerialization";
import { validateProjectDocument } from "../../domain/project/projectValidation";
import type { ProjectDocument } from "../../domain/project/types";

export interface ProjectFileAdapter {
  chooseOpenFile(): Promise<string | null>;
  chooseSaveFile(suggestedName: string): Promise<string | null>;
  readFile(path: string): Promise<string>;
  writeFile(path: string, contents: string): Promise<void>;
}

export interface OpenProjectResult {
  project: ProjectDocument;
  filePath: string;
  wasMigrated: boolean;
}

export interface SaveProjectResult {
  project: ProjectDocument;
  filePath: string;
}

export function createProjectDocument(
  name: string,
  description = "",
  projectId: string = globalThis.crypto.randomUUID(),
  now = new Date(),
): ProjectDocument {
  const timestamp = now.toISOString();
  return validateProjectDocument({
    format: "netlab-dc-project",
    schemaVersion: 7,
    metadata: {
      projectId,
      name: name.trim(),
      createdAt: timestamp,
      updatedAt: timestamp,
      ...(description.trim() ? { description: description.trim() } : {}),
    },
    devices: [],
    connections: [],
    presentation: {
      devicePositions: {},
    },
    physical: {
      racks: [],
    },
    simulation: {
      seed: 1,
      realtimeDisplayRate: 1,
    },
  });
}

export async function openProjectDocument(
  adapter: ProjectFileAdapter,
): Promise<OpenProjectResult | null> {
  const filePath = await adapter.chooseOpenFile();
  if (!filePath) {
    return null;
  }
  const parsed = parseProjectDocumentWithMigration(await adapter.readFile(filePath));
  return { ...parsed, filePath };
}

export async function saveProjectDocument(
  adapter: ProjectFileAdapter,
  project: ProjectDocument,
  currentPath: string | null,
  now = new Date(),
): Promise<SaveProjectResult | null> {
  const filePath = currentPath ?? (await adapter.chooseSaveFile(project.metadata.name));
  if (!filePath) {
    return null;
  }
  return saveToPath(adapter, project, filePath, now);
}

export async function saveProjectAsDocument(
  adapter: ProjectFileAdapter,
  project: ProjectDocument,
  now = new Date(),
): Promise<SaveProjectResult | null> {
  const filePath = await adapter.chooseSaveFile(project.metadata.name);
  if (!filePath) {
    return null;
  }
  return saveToPath(adapter, project, filePath, now);
}

function saveToPath(
  adapter: ProjectFileAdapter,
  project: ProjectDocument,
  filePath: string,
  now: Date,
): Promise<SaveProjectResult> {
  const destination = ensureNetlabExtension(filePath);
  const updatedProject: ProjectDocument = {
    ...project,
    metadata: {
      ...project.metadata,
      updatedAt: now.toISOString(),
    },
  };
  const serialized = serializeProjectDocument(updatedProject);
  return adapter.writeFile(destination, serialized).then(() => ({
    project: updatedProject,
    filePath: destination,
  }));
}

function ensureNetlabExtension(filePath: string): string {
  const filename = filePath.split(/[\\/]/).pop() ?? "";
  if (filename.toLowerCase().endsWith(".netlab")) {
    return filePath;
  }
  if (!filename.includes(".")) {
    return `${filePath}.netlab`;
  }
  throw new Error("NETLAB DC projects must use the .netlab file extension.");
}
