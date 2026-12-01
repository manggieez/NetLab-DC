import { invoke, isTauri } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import type { ProjectFileAdapter } from "./projectLifecycle";

const projectFilter = [{ name: "NETLAB DC Project", extensions: ["netlab"] }];

function requireDesktopShell(): void {
  if (!isTauri()) {
    throw new Error("Native project file actions are available in the NETLAB DC desktop application.");
  }
}

export const nativeProjectFileAdapter: ProjectFileAdapter = {
  async chooseOpenFile() {
    requireDesktopShell();
    const selected = await open({
      directory: false,
      multiple: false,
      filters: projectFilter,
    });
    if (Array.isArray(selected)) {
      throw new Error("Choose one NETLAB DC project file at a time.");
    }
    return selected;
  },
  async chooseSaveFile(suggestedName) {
    requireDesktopShell();
    return save({
      defaultPath: suggestedName,
      filters: projectFilter,
    });
  },
  readFile(path) {
    requireDesktopShell();
    return invoke<string>("read_project_file", { path });
  },
  async writeFile(path, contents) {
    requireDesktopShell();
    await invoke("write_project_file", { path, contents });
  },
};
