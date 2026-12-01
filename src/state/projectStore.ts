import { create } from "zustand";
import { validateProjectDocument } from "../domain/project/projectValidation";
import type { ProjectDocument } from "../domain/project/types";
import {
  EMPTY_PHYSICAL_NETWORK_SNAPSHOT,
  PhysicalNetworkEngine,
  type PhysicalNetworkSnapshot,
} from "../domain/network/physicalNetworkEngine";

const HISTORY_LIMIT = 100;

export interface CanvasViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface ProjectStore {
  project: ProjectDocument | null;
  physicalNetwork: PhysicalNetworkSnapshot;
  projectPath: string | null;
  savedProject: ProjectDocument | null;
  savedProjectPath: string | null;
  isDirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  openProject: (project: ProjectDocument, path: string, wasMigrated?: boolean) => void;
  createProject: (project: ProjectDocument) => void;
  closeProject: () => void;
  discardChanges: () => ProjectDocument | null;
  markSaved: (project: ProjectDocument, path: string) => void;
  updateProject: (update: (project: ProjectDocument) => ProjectDocument) => void;
  executeProjectCommand: (command: (project: ProjectDocument) => ProjectDocument) => void;
  setViewport: (viewport: CanvasViewport) => void;
  undo: () => void;
  redo: () => void;
}

function projectsEqual(left: ProjectDocument | null, right: ProjectDocument | null): boolean {
  if (left === right) {
    return true;
  }
  if (!left || !right) {
    return false;
  }
  const normalizeUpdatedAt = (project: ProjectDocument) => ({
    ...project,
    metadata: { ...project.metadata, updatedAt: "" },
  });
  return JSON.stringify(normalizeUpdatedAt(left)) === JSON.stringify(normalizeUpdatedAt(right));
}

function calculateDirty(
  project: ProjectDocument | null,
  savedProject: ProjectDocument | null,
  migrationPending: boolean,
): boolean {
  return project !== null && (migrationPending || savedProject === null || !projectsEqual(project, savedProject));
}

export const useProjectStore = create<ProjectStore>((set, get) => {
  let migrationPending = false;
  let past: ProjectDocument[] = [];
  let future: ProjectDocument[] = [];
  const physicalNetworkEngine = new PhysicalNetworkEngine();

  const commit = (candidate: ProjectDocument, recordHistory: boolean) => {
    const current = get().project;
    if (!current) {
      throw new Error("Cannot update a project when no project is open.");
    }
    const project = validateProjectDocument(candidate);
    if (projectsEqual(current, project)) {
      return;
    }
    if (recordHistory) {
      past = [...past, current].slice(-HISTORY_LIMIT);
    }
    future = [];
    const savedProject = get().savedProject;
    set({
      project,
      physicalNetwork: physicalNetworkEngine.update(project),
      isDirty: calculateDirty(project, savedProject, migrationPending),
      canUndo: past.length > 0,
      canRedo: future.length > 0,
    });
  };

  const reset = () => {
    migrationPending = false;
    past = [];
    future = [];
    physicalNetworkEngine.reset();
  };

  return {
    project: null,
    physicalNetwork: EMPTY_PHYSICAL_NETWORK_SNAPSHOT,
    projectPath: null,
    savedProject: null,
    savedProjectPath: null,
    isDirty: false,
    canUndo: false,
    canRedo: false,
    openProject: (project, path, wasMigrated = false) => {
      reset();
      migrationPending = wasMigrated;
      const validated = validateProjectDocument(project);
      set({
        project: validated,
        physicalNetwork: physicalNetworkEngine.update(validated),
        projectPath: path,
        savedProject: validated,
        savedProjectPath: path,
        isDirty: wasMigrated,
        canUndo: false,
        canRedo: false,
      });
    },
    createProject: (project) => {
      reset();
      const validated = validateProjectDocument(project);
      set({
        project: validated,
        physicalNetwork: physicalNetworkEngine.update(validated),
        projectPath: null,
        savedProject: null,
        savedProjectPath: null,
        isDirty: true,
        canUndo: false,
        canRedo: false,
      });
    },
    closeProject: () => {
      reset();
      set({
        project: null,
        physicalNetwork: EMPTY_PHYSICAL_NETWORK_SNAPSHOT,
        projectPath: null,
        savedProject: null,
        savedProjectPath: null,
        isDirty: false,
        canUndo: false,
        canRedo: false,
      });
    },
    discardChanges: () => {
      const savedProject = get().savedProject;
      if (!savedProject) {
        get().closeProject();
        return null;
      }
      reset();
      set({
        project: savedProject,
        physicalNetwork: physicalNetworkEngine.update(savedProject),
        projectPath: get().savedProjectPath,
        isDirty: false,
        canUndo: false,
        canRedo: false,
      });
      return savedProject;
    },
    markSaved: (project, path) => {
      const validated = validateProjectDocument(project);
      const currentProject = get().project;
      if (!currentProject) {
        return;
      }
      migrationPending = false;
      const currentWithSavedTimestamp: ProjectDocument = {
        ...currentProject,
        metadata: {
          ...currentProject.metadata,
          updatedAt: validated.metadata.updatedAt,
        },
      };
      set({
        project: currentWithSavedTimestamp,
        projectPath: path,
        savedProject: validated,
        savedProjectPath: path,
        isDirty: calculateDirty(currentWithSavedTimestamp, validated, migrationPending),
      });
    },
    updateProject: (update) => {
      const project = get().project;
      if (!project) {
        throw new Error("Cannot update a project when no project is open.");
      }
      commit(update(project), true);
    },
    executeProjectCommand: (command) => {
      const project = get().project;
      if (!project) {
        throw new Error("Cannot execute a project command when no project is open.");
      }
      commit(command(project), true);
    },
    setViewport: (viewport) => {
      const project = get().project;
      if (!project) {
        return;
      }
      commit({
        ...project,
        presentation: { ...project.presentation, viewport },
      }, false);
    },
    undo: () => {
      const current = get().project;
      const previous = past.pop();
      if (!current || !previous) {
        return;
      }
      future = [...future, current];
      set({
        project: previous,
        physicalNetwork: physicalNetworkEngine.update(previous),
        isDirty: calculateDirty(previous, get().savedProject, migrationPending),
        canUndo: past.length > 0,
        canRedo: true,
      });
    },
    redo: () => {
      const current = get().project;
      const next = future.pop();
      if (!current || !next) {
        return;
      }
      past = [...past, current].slice(-HISTORY_LIMIT);
      set({
        project: next,
        physicalNetwork: physicalNetworkEngine.update(next),
        isDirty: calculateDirty(next, get().savedProject, migrationPending),
        canUndo: true,
        canRedo: future.length > 0,
      });
    },
  };
});
