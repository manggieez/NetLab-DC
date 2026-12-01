import { create } from "zustand";
import { setSimulationDisplayRateCommand } from "../domain/commands/projectCommands";
import type { ProjectDocument } from "../domain/project/types";
import { SimulationEngine } from "../domain/simulation/simulationEngine";
import type {
  SendPingCommand,
  SimulationSnapshot,
} from "../domain/simulation/types";
import { useProjectStore } from "./projectStore";

const EMPTY_SNAPSHOT: SimulationSnapshot = {
  status: "idle",
  nowUs: 0,
  pendingEventCount: 0,
  events: [],
  frames: [],
  activeTransmissions: [],
  pingResults: [],
  interfaceCounters: [],
  macTable: [],
  arpCache: [],
};

let engine: SimulationEngine | null = null;
let pumpTimer: ReturnType<typeof setInterval> | null = null;

function stopPump(): void {
  if (pumpTimer !== null) {
    clearInterval(pumpTimer);
    pumpTimer = null;
  }
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function ensureEngine(project: ProjectDocument, physicalNetwork: ReturnType<typeof useProjectStore.getState>["physicalNetwork"]): SimulationEngine {
  if (!engine) {
    engine = new SimulationEngine(project, physicalNetwork);
  } else {
    engine.syncProject(project, physicalNetwork);
  }
  return engine;
}

export interface SimulationStore {
  snapshot: SimulationSnapshot;
  displayRate: number;
  errorMessage: string | null;
  start: () => void;
  pause: () => void;
  resume: () => void;
  step: () => void;
  reset: () => void;
  sendPing: (command: SendPingCommand) => string | null;
  setDisplayRate: (eventsPerSecond: number) => void;
  persistDisplayRate: () => void;
  clearError: () => void;
}

export const useSimulationStore = create<SimulationStore>((set, get) => {
  const runAtDisplayRate = () => {
    stopPump();
    const intervalMs = Math.max(10, Math.round(1000 / get().displayRate));
    pumpTimer = setInterval(() => {
      if (!engine) {
        stopPump();
        return;
      }
      try {
        const snapshot = engine.advanceOneEvent();
        set({ snapshot });
        if (snapshot.status !== "running") {
          stopPump();
        }
      } catch (error) {
        stopPump();
        engine.pause();
        set({
          snapshot: engine.getSnapshot(),
          errorMessage: getErrorMessage(error, "The simulation encountered an error."),
        });
      }
    }, intervalMs);
  };

  return {
    snapshot: EMPTY_SNAPSHOT,
    displayRate: 1,
    errorMessage: null,
    start: () => {
      const projectState = useProjectStore.getState();
      if (!projectState.project) {
        set({ errorMessage: "Open a project before starting the simulation." });
        return;
      }
      const activeEngine = ensureEngine(projectState.project, projectState.physicalNetwork);
      activeEngine.start();
      const snapshot = activeEngine.getSnapshot();
      set({ snapshot, errorMessage: null });
      if (snapshot.status === "running") {
        runAtDisplayRate();
      }
    },
    pause: () => {
      stopPump();
      engine?.pause();
      set({ snapshot: engine?.getSnapshot() ?? EMPTY_SNAPSHOT });
    },
    resume: () => {
      if (!engine) {
        set({ errorMessage: "There is no initialized simulation to resume." });
        return;
      }
      engine.resume();
      const snapshot = engine.getSnapshot();
      set({ snapshot, errorMessage: null });
      if (snapshot.status === "running") {
        runAtDisplayRate();
      }
    },
    step: () => {
      stopPump();
      if (!engine) {
        set({ errorMessage: "Start or queue a simulation event before stepping." });
        return;
      }
      try {
        set({ snapshot: engine.step(), errorMessage: null });
      } catch (error) {
        engine.pause();
        set({
          snapshot: engine.getSnapshot(),
          errorMessage: getErrorMessage(error, "The simulation could not step to the next event."),
        });
      }
    },
    reset: () => {
      stopPump();
      if (!engine) {
        const projectState = useProjectStore.getState();
        if (projectState.project) {
          engine = new SimulationEngine(projectState.project, projectState.physicalNetwork);
        }
      } else {
        engine.reset();
      }
      set({ snapshot: engine?.getSnapshot() ?? EMPTY_SNAPSHOT, errorMessage: null });
    },
    sendPing: (command) => {
      const projectState = useProjectStore.getState();
      if (!projectState.project) {
        set({ errorMessage: "Open a project before sending a ping." });
        return null;
      }
      try {
        const activeEngine = ensureEngine(projectState.project, projectState.physicalNetwork);
        const pingId = activeEngine.sendPing(command);
        set({ snapshot: activeEngine.getSnapshot(), errorMessage: null });
        return pingId;
      } catch (error) {
        set({
          snapshot: engine?.getSnapshot() ?? EMPTY_SNAPSHOT,
          errorMessage: getErrorMessage(error, "The ping could not be queued."),
        });
        return null;
      }
    },
    setDisplayRate: (eventsPerSecond) => {
      if (!Number.isFinite(eventsPerSecond) || eventsPerSecond <= 0 || eventsPerSecond > 100) {
        set({ errorMessage: "Simulation display rate must be greater than 0 and no more than 100 events per second." });
        return;
      }
      set({ displayRate: eventsPerSecond, errorMessage: null });
      if (engine?.getSnapshot().status === "running") {
        runAtDisplayRate();
      }
    },
    persistDisplayRate: () => {
      const projectState = useProjectStore.getState();
      if (!projectState.project || projectState.project.simulation.realtimeDisplayRate === get().displayRate) {
        return;
      }
      try {
        projectState.executeProjectCommand((project) =>
          setSimulationDisplayRateCommand(project, get().displayRate),
        );
      } catch (error) {
        set({ errorMessage: error instanceof Error ? error.message : "The simulation display rate could not be saved." });
      }
    },
    clearError: () => set({ errorMessage: null }),
  };
});

useProjectStore.subscribe((state, previousState) => {
  if (state.project === previousState.project) {
    return;
  }
  if (!state.project) {
    stopPump();
    engine = null;
    useSimulationStore.setState({
      snapshot: EMPTY_SNAPSHOT,
      displayRate: 1,
      errorMessage: null,
    });
    return;
  }
  const previousSignature = engine?.getProjectNetworkSignature();
  const activeEngine = ensureEngine(state.project, state.physicalNetwork);
  const changedTopology = previousSignature !== activeEngine.getProjectNetworkSignature();
  if (changedTopology) {
    stopPump();
  }
  useSimulationStore.getState().setDisplayRate(state.project.simulation.realtimeDisplayRate);
  useSimulationStore.setState({
    snapshot: activeEngine.getSnapshot(),
    errorMessage: null,
  });
});
