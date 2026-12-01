import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type OnNodeDrag,
  type OnSelectionChangeParams,
} from "@xyflow/react";
import { Activity, ArrowDownToLine, Cable, Grid2X2, Maximize, Network, RotateCcw, Save, Trash2, Undo2, Redo2 } from "lucide-react";
import {
  createAutomaticConnectionCommand,
  createConnectionCommand,
  createDeviceCommand,
  deleteConnectionCommand,
  deleteDeviceCommand,
  moveDeviceCommand,
} from "../../domain/commands/projectCommands";
import { useProjectStore } from "../../state/projectStore";
import { useSimulationStore } from "../../state/simulationStore";
import { getSimulationCableTelemetry } from "../../domain/simulation/simulationTelemetry";
import { DevicePalette, deviceModelDragType } from "../device-library/DevicePalette";
import { DeviceDetailsWindow } from "./DeviceDetailsWindow";
import { TopologyDeviceNode } from "./TopologyDeviceNode";
import { TopologyConnectionPanel, type ConnectionDraft } from "./TopologyConnectionPanel";
import { TopologyConnectionEdge, useCableMotionAllowed } from "./TopologyConnectionEdge";
import { TopologyInspector } from "./TopologyInspector";
import { SimulationPanel } from "./SimulationPanel";
import {
  projectTopologyEdges,
  projectTopologyNodes,
  type TopologyEdge,
  type TopologyNode,
} from "./topologyProjection";
import "@xyflow/react/dist/style.css";
import "./TopologyWorkspace.css";

const nodeTypes = { networkDevice: TopologyDeviceNode };
const edgeTypes = { statusConnection: TopologyConnectionEdge };

export function TopologyWorkspace({
  onMetadataChange,
  onSave,
  onSaveAs,
}: {
  onMetadataChange: (field: "name" | "description", value: string) => void;
  onSave: () => void;
  onSaveAs: () => void;
}) {
  return (
    <ReactFlowProvider>
      <TopologyCanvas
        onMetadataChange={onMetadataChange}
        onSave={onSave}
        onSaveAs={onSaveAs}
      />
    </ReactFlowProvider>
  );
}

function TopologyCanvas({
  onMetadataChange,
  onSave,
  onSaveAs,
}: {
  onMetadataChange: (field: "name" | "description", value: string) => void;
  onSave: () => void;
  onSaveAs: () => void;
}) {
  const project = useProjectStore((state) => state.project);
  const physicalNetwork = useProjectStore((state) => state.physicalNetwork);
  const canUndo = useProjectStore((state) => state.canUndo);
  const canRedo = useProjectStore((state) => state.canRedo);
  const simulationSnapshot = useSimulationStore((state) => state.snapshot);
  const activeTransmissions = simulationSnapshot.activeTransmissions;
  const { fitView, getViewport, screenToFlowPosition, setViewport } = useReactFlow();
  const cableMotionAllowed = useCableMotionAllowed();
  const [activeModelId, setActiveModelId] = useState<string | null>(null);
  const [selectedDeviceIds, setSelectedDeviceIds] = useState<Set<string>>(new Set());
  const [selectedConnectionIds, setSelectedConnectionIds] = useState<Set<string>>(new Set());
  const [hoveredConnectionId, setHoveredConnectionId] = useState<string | null>(null);
  const hoverClearTimer = useRef<ReturnType<typeof window.setTimeout> | null>(null);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [showGrid, setShowGrid] = useState(true);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [connectionDraft, setConnectionDraft] = useState<ConnectionDraft | null>(null);
  const [autoConnectActive, setAutoConnectActive] = useState(false);
  const [autoConnectSourceId, setAutoConnectSourceId] = useState<string | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [connectionSuccess, setConnectionSuccess] = useState<string | null>(null);
  const [connectionLengthMeters, setConnectionLengthMeters] = useState(2);
  const [deviceDetailsId, setDeviceDetailsId] = useState<string | null>(null);
  const [simulationPanelOpen, setSimulationPanelOpen] = useState(false);
  const simulationTelemetry = useMemo(
    () => getSimulationCableTelemetry(simulationSnapshot),
    [simulationSnapshot],
  );

  const cancelHoverClear = useCallback(() => {
    if (hoverClearTimer.current !== null) {
      window.clearTimeout(hoverClearTimer.current);
      hoverClearTimer.current = null;
    }
  }, []);
  const scheduleHoverClear = useCallback(() => {
    cancelHoverClear();
    hoverClearTimer.current = window.setTimeout(() => {
      setHoveredConnectionId(null);
      hoverClearTimer.current = null;
    }, 750);
  }, [cancelHoverClear]);
  useEffect(() => cancelHoverClear, [cancelHoverClear]);

  const projectedNodes = useMemo(
    () => project ? projectTopologyNodes(project, simulationTelemetry, physicalNetwork) : [],
    [project, simulationTelemetry, physicalNetwork],
  );
  const projectedEdges = useMemo(
    () => project
      ? projectTopologyEdges(project, selectedConnectionIds, simulationTelemetry, cableMotionAllowed, physicalNetwork, activeTransmissions)
      : [],
    [project, selectedConnectionIds, simulationTelemetry, cableMotionAllowed, physicalNetwork, activeTransmissions],
  );
  const [nodes, setNodes, onNodesChange] = useNodesState<TopologyNode>(projectedNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<TopologyEdge>(projectedEdges);

  useEffect(() => setNodes(projectedNodes), [projectedNodes, setNodes]);
  useEffect(() => setEdges(projectedEdges), [projectedEdges, setEdges]);

  const onSelectionChange = useCallback(({ nodes: selectedNodes, edges: selectedEdges }: OnSelectionChangeParams) => {
    const nextDevices = new Set(selectedNodes.map((node) => node.id));
    setSelectedDeviceIds(nextDevices);
    setSelectedDeviceId(selectedNodes.length === 1 ? selectedNodes[0].id : null);
    setSelectedConnectionIds(new Set(selectedEdges.map((edge) => edge.id)));
  }, []);

  const onNodeClick = useCallback((_event: React.MouseEvent, node: TopologyNode) => {
    if (autoConnectActive) {
      if (!autoConnectSourceId) {
        setAutoConnectSourceId(node.id);
        setConnectionSuccess(null);
        setErrorMessage(null);
        return;
      }
      if (autoConnectSourceId === node.id) {
        setErrorMessage("Choose a different destination device.");
        return;
      }
      try {
        useProjectStore.getState().executeProjectCommand((current) =>
          createAutomaticConnectionCommand(current, autoConnectSourceId, node.id),
        );
        const currentState = useProjectStore.getState();
        const currentProject = currentState.project;
        const createdConnection = currentProject?.connections[currentProject.connections.length - 1];
        const source = currentProject?.devices.find((device) => device.id === autoConnectSourceId);
        const physicalState = createdConnection
          ? currentState.physicalNetwork.connections.get(createdConnection.id)
          : undefined;
        if (physicalState?.physicalLinkState !== "connected") {
          setConnectionSuccess(null);
          setErrorMessage(
            physicalState?.issues.length
              ? `Connection created, but the physical link is not operational: ${physicalState.issues.join(" ")}`
              : "Connection created, but its physical link state could not be verified.",
          );
        } else {
          setConnectionSuccess(
            `Automatically connected ${source?.name ?? "source device"} to ${node.data.device.name} using compatible interfaces.`,
          );
          setErrorMessage(null);
        }
      } catch (error) {
        setErrorMessage(error instanceof Error ? error.message : "The automatic connection could not be created.");
      }
      setAutoConnectActive(false);
      setAutoConnectSourceId(null);
      return;
    }
    if (!connectionDraft) {
      return;
    }
    setConnectionError(null);
    setConnectionSuccess(null);
    if (connectionDraft.step === "source-device") {
      setConnectionDraft({
        step: "source-interface",
        cableTypeId: connectionDraft.cableTypeId,
        sourceDeviceId: node.id,
      });
    } else if (connectionDraft.step === "target-device") {
      if (node.id === connectionDraft.sourceDeviceId) {
        setConnectionError("Choose a different destination device.");
        return;
      }
      setConnectionDraft({
        ...connectionDraft,
        step: "target-interface",
        targetDeviceId: node.id,
        targetInterfaceId: null,
      });
    }
  }, [autoConnectActive, autoConnectSourceId, connectionDraft]);

  const onNodeDoubleClick = useCallback((_event: React.MouseEvent, node: TopologyNode) => {
    setConnectionDraft(null);
    setAutoConnectActive(false);
    setAutoConnectSourceId(null);
    setConnectionError(null);
    setActiveModelId(null);
    setSelectedDeviceId(node.id);
    setDeviceDetailsId(node.id);
  }, []);

  const onSourceInterfaceSelected = useCallback((interfaceId: string) => {
    if (connectionDraft?.step !== "source-interface" || !interfaceId) {
      return;
    }
    setConnectionError(null);
    setConnectionDraft({
      step: "target-device",
      cableTypeId: connectionDraft.cableTypeId,
      sourceDeviceId: connectionDraft.sourceDeviceId,
      sourceInterfaceId: interfaceId,
    });
  }, [connectionDraft]);

  const onTargetInterfaceSelected = useCallback((interfaceId: string) => {
    if (connectionDraft?.step !== "target-interface") {
      return;
    }
    setConnectionError(null);
    setConnectionDraft({ ...connectionDraft, targetInterfaceId: interfaceId || null });
  }, [connectionDraft]);

  const createDraftConnection = useCallback((cableTypeId: string, lengthMeters: number) => {
    if (
      !connectionDraft ||
      connectionDraft.step !== "target-interface" ||
      !connectionDraft.targetInterfaceId
    ) {
      return;
    }
    const currentProject = useProjectStore.getState().project;
    if (!currentProject) {
      setConnectionError("Open a project before creating a cable.");
      return;
    }
    const sourceDevice = currentProject.devices.find((device) => device.id === connectionDraft.sourceDeviceId);
    const sourceInterface = sourceDevice?.interfaces.find(
      (networkInterface) => networkInterface.id === connectionDraft.sourceInterfaceId,
    );
    const targetDevice = currentProject.devices.find((device) => device.id === connectionDraft.targetDeviceId);
    const targetInterface = targetDevice?.interfaces.find(
      (networkInterface) => networkInterface.id === connectionDraft.targetInterfaceId,
    );
    if (!sourceDevice || !sourceInterface || !targetDevice || !targetInterface) {
      setConnectionError("A selected device or interface is no longer available. Restart the cable workflow.");
      return;
    }
    try {
      useProjectStore.getState().executeProjectCommand((current) =>
        createConnectionCommand(
          current,
          { deviceId: sourceDevice.id, interfaceId: sourceInterface.id },
          { deviceId: targetDevice.id, interfaceId: targetInterface.id },
          undefined,
          { cableTypeId, lengthMeters },
        ),
      );
      setConnectionError(null);
      setConnectionSuccess(
        `Cable created: ${sourceDevice.name} ${sourceInterface.name} to ${targetDevice.name} ${targetInterface.name}.`,
      );
      setConnectionDraft(null);
    } catch (error) {
      setConnectionError(error instanceof Error ? error.message : "The cable could not be created.");
    }
  }, [connectionDraft]);

  const onNodeDragStop: OnNodeDrag<TopologyNode> = useCallback((_event, _node, movedNodes) => {
    if (movedNodes.length === 0) {
      return;
    }
    try {
      useProjectStore.getState().executeProjectCommand((current) =>
        movedNodes.reduce(
          (updated, node) => moveDeviceCommand(updated, node.id, node.position),
          current,
        ),
      );
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "The device position could not be saved.");
    }
  }, []);

  const placeModel = useCallback((modelId: string, position: { x: number; y: number }) => {
    try {
      setErrorMessage(null);
      const placedPosition = snapToGrid
        ? { x: Math.round(position.x / 24) * 24, y: Math.round(position.y / 24) * 24 }
        : position;
      useProjectStore.getState().executeProjectCommand((current) =>
        createDeviceCommand(current, modelId, placedPosition),
      );
      setActiveModelId(null);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "The device could not be placed.");
    }
  }, [snapToGrid]);

  const onCanvasClick = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    if (!activeModelId || !(event.target instanceof Element) || !event.target.closest(".react-flow__pane")) {
      return;
    }
    placeModel(activeModelId, screenToFlowPosition({ x: event.clientX, y: event.clientY }));
  }, [activeModelId, placeModel, screenToFlowPosition]);

  const onDrop = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    const modelId = event.dataTransfer.getData(deviceModelDragType);
    if (!modelId) {
      return;
    }
    placeModel(modelId, screenToFlowPosition({ x: event.clientX, y: event.clientY }));
  }, [placeModel, screenToFlowPosition]);

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  }, []);

  const deleteSelection = useCallback(() => {
    if (!project) {
      return;
    }
    const selectedDevices = [...selectedDeviceIds];
    const selectedConnections = [...selectedConnectionIds];
    if (selectedDevices.length === 0 && selectedConnections.length === 0) {
      return;
    }
    const linkedConnections = project.connections.filter((connection) =>
      selectedDevices.some((deviceId) =>
        connection.endpointA.deviceId === deviceId || connection.endpointB.deviceId === deviceId,
      ),
    );
    if (linkedConnections.length > 0 && !window.confirm(
      `Delete ${selectedDevices.length} device(s) and their ${linkedConnections.length} connected cable(s)?`,
    )) {
      return;
    }
    try {
      useProjectStore.getState().executeProjectCommand((current) => {
        let updated = current;
        for (const deviceId of selectedDevices) {
          if (updated.devices.some((device) => device.id === deviceId)) {
            updated = deleteDeviceCommand(updated, deviceId, true);
          }
        }
        for (const connectionId of selectedConnections) {
          if (updated.connections.some((connection) => connection.id === connectionId)) {
            updated = deleteConnectionCommand(updated, connectionId);
          }
        }
        return updated;
      });
      setSelectedDeviceIds(new Set());
      setSelectedDeviceId(null);
      setSelectedConnectionIds(new Set());
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "The selected topology items could not be deleted.");
    }
  }, [project, selectedConnectionIds, selectedDeviceIds]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target;
      if (
        event.key === "Delete" &&
        !(target instanceof HTMLInputElement) &&
        !(target instanceof HTMLTextAreaElement) &&
        !(target instanceof HTMLSelectElement)
      ) {
        event.preventDefault();
        deleteSelection();
      } else if (event.key === "Escape") {
        setActiveModelId(null);
        setConnectionDraft(null);
        setAutoConnectActive(false);
        setAutoConnectSourceId(null);
        setConnectionError(null);
        setDeviceDetailsId(null);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [deleteSelection]);

  useEffect(() => {
    if (!project) {
      return;
    }
    if (!project.presentation.viewport) {
      void setViewport({ x: 0, y: 0, zoom: 1 });
    } else {
      void setViewport({
        x: project.presentation.viewport.x ?? 0,
        y: project.presentation.viewport.y ?? 0,
        zoom: project.presentation.viewport.zoom ?? 1,
      });
    }
  }, [project?.metadata.projectId, setViewport]);

  const onMoveEnd = useCallback((_event: MouseEvent | TouchEvent | null, viewport: { x: number; y: number; zoom: number }) => {
    useProjectStore.getState().setViewport(viewport);
  }, []);

  const fitTopologyToScreen = useCallback(async () => {
    await fitView({ padding: 0.25, duration: 180 });
    useProjectStore.getState().setViewport(getViewport());
  }, [fitView, getViewport]);

  const resetTopologyViewport = useCallback(() => {
    const viewport = { x: 0, y: 0, zoom: 1 };
    void setViewport(viewport, { duration: 180 });
    useProjectStore.getState().setViewport(viewport);
  }, [setViewport]);

  if (!project) {
    return null;
  }

  return (
    <div className="topology-workspace">
      <div className="topology-toolbar" role="toolbar" aria-label="Topology tools">
        <div className="topology-toolbar-group">
          <button className="button button-quiet button-compact" onClick={() => useProjectStore.getState().undo()} disabled={!canUndo} aria-label="Undo">
            <Undo2 size={15} /> Undo
          </button>
          <button className="button button-quiet button-compact" onClick={() => useProjectStore.getState().redo()} disabled={!canRedo} aria-label="Redo">
            <Redo2 size={15} /> Redo
          </button>
          <span className="topology-toolbar-divider" />
          <button className={`button button-quiet button-compact ${showGrid ? "is-toggled" : ""}`} onClick={() => setShowGrid((value) => !value)} aria-pressed={showGrid}>
            <Grid2X2 size={15} /> Grid
          </button>
          <button className={`button button-quiet button-compact ${snapToGrid ? "is-toggled" : ""}`} onClick={() => setSnapToGrid((value) => !value)} aria-pressed={snapToGrid} aria-label="Snap to grid">
            <span className="topology-snap-icon">⌗</span> Snap
          </button>
          <button
            className={`button button-quiet button-compact ${connectionDraft ? "is-toggled" : ""}`}
            onClick={() => {
              setAutoConnectActive(false);
              setAutoConnectSourceId(null);
              setActiveModelId(null);
              setConnectionError(null);
              setConnectionSuccess(null);
              setConnectionDraft((current) => current ? null : { step: "cable-type" });
            }}
            aria-pressed={connectionDraft !== null}
            aria-label="Cable tool"
          >
            <Cable size={15} /> Cable
          </button>
          <button
            className={`button button-quiet button-compact ${autoConnectActive ? "is-toggled" : ""}`}
            onClick={() => {
              setActiveModelId(null);
              setConnectionDraft(null);
              setConnectionError(null);
              setConnectionSuccess(null);
              setAutoConnectSourceId(null);
              setAutoConnectActive((active) => !active);
            }}
            aria-pressed={autoConnectActive}
            aria-label="Automatic connection"
            title={autoConnectSourceId
              ? `Choose a destination for ${project.devices.find((device) => device.id === autoConnectSourceId)?.name ?? "the source"}`
              : "Select two devices to connect automatically"}
          >
            <Cable size={15} /> Auto connect
          </button>
          <button
            className={`button button-quiet button-compact ${simulationPanelOpen ? "is-toggled" : ""}`}
            onClick={() => setSimulationPanelOpen((open) => !open)}
            aria-pressed={simulationPanelOpen}
            aria-label="Simulation panel"
          >
            <Activity size={15} /> Simulation
          </button>
        </div>
        <div className="topology-toolbar-group">
          <button className="button button-quiet button-compact" onClick={() => void fitTopologyToScreen()}>
            <Maximize size={15} /> Fit
          </button>
          <button className="button button-quiet button-compact" onClick={resetTopologyViewport}>
            <RotateCcw size={14} /> Reset view
          </button>
          <button className="button button-quiet button-compact" onClick={onSaveAs}>
            <ArrowDownToLine size={15} /> Save As
          </button>
          <button className="button button-primary button-compact" onClick={onSave}>
            <Save size={15} /> Save
          </button>
          <button className="button button-quiet button-compact" onClick={deleteSelection} disabled={selectedDeviceIds.size === 0 && selectedConnectionIds.size === 0} aria-label="Delete selected items">
            <Trash2 size={15} /> Delete
          </button>
        </div>
      </div>
      <div className="topology-main">
        <DevicePalette
          activeModelId={activeModelId}
          onSelectModel={(modelId) => {
            setAutoConnectActive(false);
            setAutoConnectSourceId(null);
            setConnectionDraft(null);
            setConnectionError(null);
            setActiveModelId(modelId);
          }}
        />
        <div
          className="topology-canvas"
          data-testid="topology-canvas"
          onClick={onCanvasClick}
          onDrop={onDrop}
          onDragOver={onDragOver}
        >
          <ReactFlow<TopologyNode, TopologyEdge>
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeClick={onNodeClick}
            onNodeDoubleClick={onNodeDoubleClick}
            onEdgeMouseEnter={(_event, edge) => {
              cancelHoverClear();
              setHoveredConnectionId(edge.id);
            }}
            onEdgeMouseLeave={scheduleHoverClear}
            onNodeDragStop={onNodeDragStop}
            onSelectionChange={onSelectionChange}
            onMoveEnd={onMoveEnd}
            connectionMode={ConnectionMode.Strict}
            snapToGrid={snapToGrid}
            snapGrid={[24, 24]}
            selectionOnDrag
            selectionMode={SelectionMode.Partial}
            multiSelectionKeyCode="Shift"
            panOnDrag={[1, 2]}
            deleteKeyCode={null}
            defaultViewport={{
              x: project.presentation.viewport?.x ?? 0,
              y: project.presentation.viewport?.y ?? 0,
              zoom: project.presentation.viewport?.zoom ?? 1,
            }}
            minZoom={0.2}
            maxZoom={4}
            fitView={project.devices.length > 0 && !project.presentation.viewport}
            proOptions={{ hideAttribution: true }}
          >
            {showGrid && <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="#33434c" />}
          </ReactFlow>
          {project.devices.length === 0 && (
            <div className="topology-empty-state">
              <Network size={28} />
              <strong>Start building your network</strong>
              <span>Choose a device from the palette to place it on this canvas.</span>
            </div>
          )}
        </div>
        {connectionDraft ? (
          <TopologyConnectionPanel
            project={project}
            draft={connectionDraft}
            errorMessage={connectionError}
            successMessage={null}
            lengthMeters={connectionLengthMeters}
            onLengthChange={setConnectionLengthMeters}
            onCableSelected={(cableTypeId) => {
              setConnectionError(null);
              setConnectionLengthMeters(2);
              setConnectionDraft(cableTypeId
                ? { step: "source-device", cableTypeId }
                : { step: "cable-type" });
            }}
            onSourceInterfaceSelected={onSourceInterfaceSelected}
            onTargetInterfaceSelected={onTargetInterfaceSelected}
            onCreate={createDraftConnection}
            onCancel={() => {
              setConnectionDraft(null);
              setConnectionError(null);
            }}
          />
        ) : simulationPanelOpen ? (
          <SimulationPanel />
        ) : (
          <TopologyInspector
            deviceId={selectedDeviceId}
            connectionId={selectedConnectionIds.size === 1 ? [...selectedConnectionIds][0] : null}
            hoveredConnectionId={hoveredConnectionId}
            onCableInspectorMouseEnter={cancelHoverClear}
            onCableInspectorMouseLeave={scheduleHoverClear}
            onMetadataChange={onMetadataChange}
            onOpenDeviceDetails={() => {
              if (selectedDeviceId) {
                setDeviceDetailsId(selectedDeviceId);
              }
            }}
          />
        )}
      </div>
      {errorMessage && (
        <div className="topology-feedback" role="alert">
          <span>{errorMessage}</span>
          <button className="icon-button" aria-label="Dismiss topology error" onClick={() => setErrorMessage(null)}>×</button>
        </div>
      )}
      {autoConnectActive && (
        <div className="topology-feedback" role="status">
          <span>
            {autoConnectSourceId
              ? `Choose a destination device for ${project.devices.find((device) => device.id === autoConnectSourceId)?.name ?? "the selected source"}.`
              : "Choose the first device to connect."}
          </span>
          <button
            className="icon-button"
            aria-label="Cancel automatic connection"
            onClick={() => {
              setAutoConnectActive(false);
              setAutoConnectSourceId(null);
            }}
          >
            ×
          </button>
        </div>
      )}
      {connectionSuccess && (
        <div className="topology-feedback topology-feedback-success" role="status">
          <span>{connectionSuccess}</span>
          <button className="icon-button" aria-label="Dismiss connection confirmation" onClick={() => setConnectionSuccess(null)}>×</button>
        </div>
      )}
      {deviceDetailsId && (
        <DeviceDetailsWindow
          deviceId={deviceDetailsId}
          onClose={() => setDeviceDetailsId(null)}
        />
      )}
    </div>
  );
}
