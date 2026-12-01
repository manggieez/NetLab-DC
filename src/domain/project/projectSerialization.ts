import { ProjectDocumentError, validateProjectDocument } from "./projectValidation";
import type { ProjectDocument } from "./types";

export interface ParsedProjectDocument {
  project: ProjectDocument;
  wasMigrated: boolean;
}

export function parseProjectDocument(contents: string): ProjectDocument {
  return parseProjectDocumentWithMigration(contents).project;
}

export function parseProjectDocumentWithMigration(contents: string): ParsedProjectDocument {
  let candidate: unknown;
  try {
    candidate = JSON.parse(contents);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid JSON syntax.";
    throw new ProjectDocumentError(`Unable to parse project JSON: ${message}`);
  }
  const wasMigrated =
    typeof candidate === "object" &&
    candidate !== null &&
    !Array.isArray(candidate) &&
    "schemaVersion" in candidate &&
    (
      candidate.schemaVersion === 1 ||
      candidate.schemaVersion === 2 ||
      candidate.schemaVersion === 3 ||
      candidate.schemaVersion === 4 ||
      candidate.schemaVersion === 5 ||
      candidate.schemaVersion === 6
    );
  return { project: validateProjectDocument(candidate), wasMigrated };
}

export function serializeProjectDocument(project: ProjectDocument): string {
  const validated = validateProjectDocument(project);
  return `${JSON.stringify(validated, null, 2)}\n`;
}
