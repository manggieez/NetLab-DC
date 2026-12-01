import { useState } from "react";
import {
  ArrowRight,
  Box,
  Check,
  ChevronRight,
  CircleHelp,
  FilePlus2,
  FolderOpen,
  HardDrive,
  Network,
  Save,
  Settings2,
  ShieldCheck,
  X,
} from "lucide-react";
import type { ProjectDocument } from "./domain/project/types";
import { useProjectStore } from "./state/projectStore";
import { nativeProjectFileAdapter } from "./features/projects/nativeProjectFileAdapter";
import {
  createProjectDocument,
  openProjectDocument,
  saveProjectAsDocument,
  saveProjectDocument,
} from "./features/projects/projectLifecycle";
import { TopologyWorkspace } from "./features/topology/TopologyWorkspace";
import "./App.css";

type View = "home" | "project" | "settings";

interface PendingProjectAction {
  label: string;
  run: () => Promise<void>;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "The requested project action failed.";
}

function App() {
  const [view, setView] = useState<View>("home");
  const project = useProjectStore((state) => state.project);
  const projectPath = useProjectStore((state) => state.projectPath);
  const isDirty = useProjectStore((state) => state.isDirty);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingProjectAction | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function showError(error: unknown) {
    setErrorMessage(getErrorMessage(error));
  }

  async function runAction(action: () => Promise<void>) {
    try {
      setErrorMessage(null);
      await action();
    } catch (error) {
      showError(error);
    }
  }

  function requestProjectAction(label: string, action: () => Promise<void>) {
    if (isDirty) {
      setPendingAction({ label, run: action });
      return;
    }
    void runAction(action);
  }

  async function openExistingProject() {
    const result = await openProjectDocument(nativeProjectFileAdapter);
    if (!result) {
      return;
    }
    useProjectStore.getState().openProject(result.project, result.filePath, result.wasMigrated);
    setView("project");
  }

  async function closeCurrentProject() {
    useProjectStore.getState().closeProject();
    setView("home");
  }

  async function saveCurrentProject(saveAs = false): Promise<boolean> {
    const currentProject = useProjectStore.getState().project;
    if (!currentProject) {
      return false;
    }
    try {
      setErrorMessage(null);
      const result = saveAs
        ? await saveProjectAsDocument(nativeProjectFileAdapter, currentProject)
        : await saveProjectDocument(
            nativeProjectFileAdapter,
            currentProject,
            useProjectStore.getState().projectPath,
          );
      if (!result) {
        return false;
      }
      useProjectStore.getState().markSaved(result.project, result.filePath);
      return true;
    } catch (error) {
      showError(error);
      return false;
    }
  }

  async function saveAndContinue() {
    if (await saveCurrentProject()) {
      const action = pendingAction;
      setPendingAction(null);
      await action?.run();
    }
  }

  async function discardAndContinue() {
    const action = pendingAction;
    setPendingAction(null);
    const restored = useProjectStore.getState().discardChanges();
    if (!restored) {
      setView("home");
    }
    if (action) {
      await runAction(action.run);
    }
  }

  function createProject(name: string, description: string) {
    try {
      const created = createProjectDocument(name, description);
      useProjectStore.getState().createProject(created);
      setCreateDialogOpen(false);
      setView("project");
      setErrorMessage(null);
    } catch (error) {
      showError(error);
    }
  }

  function updateMetadata(field: "name" | "description", value: string) {
    if (!project) {
      return;
    }
    useProjectStore.getState().updateProject((current) => ({
      ...current,
      metadata: { ...current.metadata, [field]: value },
    }));
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-lockup" aria-label="NETLAB DC">
          <div className="brand-mark">
            <Network size={20} strokeWidth={2.2} />
          </div>
          <div>
            <div className="brand-name">NETLAB <span>DC</span></div>
            <div className="brand-caption">ENGINEERING STUDIO</div>
          </div>
        </div>

        <div className="sidebar-section-label">WORKSPACE</div>
        <nav className="primary-nav" aria-label="Main navigation">
          <button
            className={`nav-item ${view === "home" ? "is-active" : ""}`}
            onClick={() => setView("home")}
          >
            <Box size={17} />
            <span>Home</span>
          </button>
          {project && (
            <button
              className={`nav-item ${view === "project" ? "is-active" : ""}`}
              onClick={() => setView("project")}
              title={project.metadata.name}
            >
              <Network size={17} />
              <span className="nav-project-name">{project.metadata.name}</span>
              {isDirty && <span className="dirty-indicator" aria-label="Unsaved changes" />}
            </button>
          )}
          <button
            className={`nav-item ${view === "settings" ? "is-active" : ""}`}
            onClick={() => setView("settings")}
          >
            <Settings2 size={17} />
            <span>Settings</span>
          </button>
        </nav>

        <div className="sidebar-bottom">
          <div className="shell-status">
            <span className="status-dot" />
            <span>Desktop workspace</span>
          </div>
          <div className="sidebar-version">NETLAB DC <span>0.2.0</span></div>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="breadcrumb">
            <span>NETLAB DC</span>
            <ChevronRight size={14} />
            <strong>{view === "home" ? "Home" : view === "settings" ? "Settings" : "Project"}</strong>
            {view === "project" && project && (
              <>
                <ChevronRight size={14} />
                <span className="breadcrumb-current">{project.metadata.name}</span>
              </>
            )}
          </div>
          <div className="topbar-actions">
            {project && (
              <span className={`save-state ${isDirty ? "save-state-dirty" : ""}`}>
                {isDirty ? <CircleHelp size={14} /> : <Check size={14} />}
                {isDirty ? "Unsaved changes" : "All changes saved"}
              </span>
            )}
            <button
              className="button button-quiet button-compact"
              onClick={() => requestProjectAction("open another project", openExistingProject)}
            >
              <FolderOpen size={16} />
              <span>Open</span>
            </button>
            {project && (
              <button
                className="button button-primary button-compact"
                onClick={() => void saveCurrentProject()}
              >
                <Save size={16} />
                <span>Save</span>
              </button>
            )}
            {project && view === "project" && (
              <button
                className="button button-quiet button-compact"
                onClick={() => requestProjectAction("close this project", closeCurrentProject)}
              >
                <X size={15} />
                <span>Close project</span>
              </button>
            )}
          </div>
        </header>

        {errorMessage && (
          <div className="error-banner" role="alert">
            <div>
              <strong>Project action failed</strong>
              <p>{errorMessage}</p>
            </div>
            <button className="icon-button" aria-label="Dismiss error" onClick={() => setErrorMessage(null)}>
              <X size={17} />
            </button>
          </div>
        )}

        <main className={`content-area ${view === "project" ? "content-area-workspace" : ""}`}>
          {view === "home" && (
            <HomeView
              onCreate={() => requestProjectAction("create a new project", async () => setCreateDialogOpen(true))}
              onOpen={() => requestProjectAction("open a project", openExistingProject)}
              hasOpenProject={project !== null}
            />
          )}
          {view === "project" && project && (
            <ProjectView
              project={project}
              projectPath={projectPath}
              isDirty={isDirty}
              onChange={updateMetadata}
              onSave={() => void saveCurrentProject()}
              onSaveAs={() => void saveCurrentProject(true)}
            />
          )}
          {view === "settings" && <SettingsView />}
        </main>
      </div>

      {createDialogOpen && (
        <CreateProjectDialog
          onCancel={() => setCreateDialogOpen(false)}
          onCreate={createProject}
        />
      )}

      {pendingAction && (
        <div className="modal-backdrop" role="presentation">
          <section className="modal-card unsaved-dialog" role="dialog" aria-modal="true" aria-labelledby="unsaved-title">
            <div className="modal-heading">
              <div className="modal-icon modal-icon-warning"><CircleHelp size={19} /></div>
              <div>
                <div className="eyebrow">PROJECT CHANGES</div>
                <h2 id="unsaved-title">Save before you {pendingAction.label}?</h2>
              </div>
            </div>
            <p className="modal-copy">Your current project has changes that have not been saved.</p>
            <div className="modal-actions">
              <button className="button button-quiet" onClick={() => setPendingAction(null)}>Cancel</button>
              <button className="button button-danger-quiet" onClick={() => void discardAndContinue()}>Discard changes</button>
              <button className="button button-primary" onClick={() => void saveAndContinue()}>
                <Save size={15} /> Save and continue
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function HomeView({
  onCreate,
  onOpen,
  hasOpenProject,
}: {
  onCreate: () => void;
  onOpen: () => void;
  hasOpenProject: boolean;
}) {
  return (
    <div className="home-view">
      <div className="page-intro">
        <div>
          <div className="eyebrow">NETWORK ENGINEERING ENVIRONMENT</div>
          <h1>Build with confidence.</h1>
          <p>Design and manage network projects in a focused engineering workspace.</p>
        </div>
        <div className="intro-mark"><Network size={35} strokeWidth={1.4} /></div>
      </div>

      <section className="project-start-panel">
        <div className="section-heading">
          <div>
            <div className="eyebrow">PROJECTS</div>
            <h2>Start your next project</h2>
          </div>
          <span className="local-badge"><ShieldCheck size={14} /> Local project files</span>
        </div>
        <div className="start-actions">
          <button className="start-action start-action-primary" onClick={onCreate}>
            <div className="start-action-icon"><FilePlus2 size={20} /></div>
            <div className="start-action-copy">
              <strong>Create a new project</strong>
              <span>Set up a portable .netlab workspace</span>
            </div>
            <ArrowRight size={17} />
          </button>
          <button className="start-action" onClick={onOpen}>
            <div className="start-action-icon"><FolderOpen size={20} /></div>
            <div className="start-action-copy">
              <strong>Open an existing project</strong>
              <span>Continue from a saved .netlab file</span>
            </div>
            <ArrowRight size={17} />
          </button>
        </div>
      </section>

      <section className="home-lower">
        <div className="panel-card recent-panel">
          <div className="section-heading section-heading-compact">
            <div>
              <div className="eyebrow">RECENT WORK</div>
              <h2>{hasOpenProject ? "Your open project" : "No recent projects"}</h2>
            </div>
            {hasOpenProject && <span className="quiet-label">Open in this session</span>}
          </div>
          <p>
            {hasOpenProject
              ? "Use the project tab in the navigation rail to review its metadata and save changes."
              : "Projects stay on your device. Open a .netlab file to continue where you left off."}
          </p>
          <button className="text-button" onClick={onOpen}>
            Browse project files <ArrowRight size={15} />
          </button>
        </div>
        <div className="panel-card foundation-panel">
          <div className="foundation-icon"><HardDrive size={19} /></div>
          <div>
            <div className="eyebrow">MILESTONE 2 FOUNDATION</div>
            <h3>Project lifecycle ready</h3>
            <p>Versioned project files, schema validation, and native Windows file dialogs.</p>
          </div>
          <span className="foundation-check"><Check size={14} /></span>
        </div>
      </section>

      <footer className="content-footer">
        <span>NETLAB DC is a local-first engineering application.</span>
        <span>Project data is stored in portable JSON format.</span>
      </footer>
    </div>
  );
}

function ProjectView({
  project,
  projectPath,
  isDirty,
  onChange,
  onSave,
  onSaveAs,
}: {
  project: ProjectDocument;
  projectPath: string | null;
  isDirty: boolean;
  onChange: (field: "name" | "description", value: string) => void;
  onSave: () => void;
  onSaveAs: () => void;
}) {
  return (
    <div className="project-view workspace-project-view">
      <div className="page-intro project-intro">
        <div>
          <div className="eyebrow">NETWORK WORKSPACE · SCHEMA V{project.schemaVersion}</div>
          <h1>{project.metadata.name || "Untitled project"}</h1>
          <p>{projectPath ?? "Not saved yet"}{isDirty && <span className="inline-dirty"> · Changes not saved</span>}</p>
        </div>
      </div>
      <TopologyWorkspace
        onMetadataChange={onChange}
        onSave={onSave}
        onSaveAs={onSaveAs}
      />
    </div>
  );
}

function SettingsView() {
  return (
    <div className="settings-view">
      <div className="page-intro">
        <div>
          <div className="eyebrow">APPLICATION</div>
          <h1>Settings</h1>
          <p>Desktop identity and project format information.</p>
        </div>
        <div className="intro-mark"><Settings2 size={31} strokeWidth={1.5} /></div>
      </div>
      <section className="panel-card settings-card">
        <div className="section-heading section-heading-compact">
          <div><div className="eyebrow">ABOUT THIS INSTALLATION</div><h2>NETLAB DC Desktop</h2></div>
          <span className="version-pill">v0.2.0</span>
        </div>
        <div className="settings-row"><span>Application identity</span><strong>com.netlabdc.desktop</strong></div>
        <div className="settings-row"><span>Project extension</span><strong>.netlab</strong></div>
        <div className="settings-row"><span>Project schema</span><strong>Version 1 · JSON Schema 2020-12</strong></div>
        <div className="settings-row"><span>Storage behavior</span><strong>Local files · atomic save</strong></div>
      </section>
      <div className="settings-note"><CircleHelp size={16} /><span>Application preferences will be introduced in a later milestone.</span></div>
      <footer className="content-footer"><span>NETLAB DC · Windows desktop engineering environment</span><span>Milestone 2 foundation</span></footer>
    </div>
  );
}

function CreateProjectDialog({
  onCancel,
  onCreate,
}: {
  onCancel: () => void;
  onCreate: (name: string, description: string) => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const nameIsValid = name.trim().length > 0 && name.trim().length <= 120;

  return (
    <div className="modal-backdrop" role="presentation">
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="create-title">
        <div className="modal-topline">
          <div className="modal-icon"><FilePlus2 size={19} /></div>
          <button className="icon-button" aria-label="Close dialog" onClick={onCancel}><X size={18} /></button>
        </div>
        <div className="eyebrow">NEW PROJECT</div>
        <h2 id="create-title">Set up your workspace</h2>
        <p className="modal-copy">Create a local project file that can be saved and reopened at any time.</p>
        <form onSubmit={(event) => {
          event.preventDefault();
          if (nameIsValid) {
            onCreate(name, description);
          }
        }}>
          <label className="field-label" htmlFor="new-project-name">Project name <span>Required</span></label>
          <input
            autoFocus
            id="new-project-name"
            className="text-input"
            value={name}
            maxLength={120}
            onChange={(event) => setName(event.currentTarget.value)}
            placeholder="e.g. North Campus Network"
          />
          <label className="field-label" htmlFor="new-project-description">Description <span>Optional</span></label>
          <textarea
            id="new-project-description"
            className="text-input text-area"
            value={description}
            maxLength={2000}
            onChange={(event) => setDescription(event.currentTarget.value)}
            placeholder="What are you planning to design?"
            rows={3}
          />
          <div className="form-footnote"><ShieldCheck size={14} /> Project data remains in files you choose.</div>
          <div className="modal-actions">
            <button type="button" className="button button-quiet" onClick={onCancel}>Cancel</button>
            <button type="submit" className="button button-primary" disabled={!nameIsValid}>
              Create project <ArrowRight size={15} />
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export default App;
