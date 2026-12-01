import { useEffect, useMemo, useState } from "react";
import { getDeviceModel } from "../../domain/network/deviceCatalog";
import { getCableDefinition } from "../../domain/network/cableCatalog";
import {
  evaluateCableStatus,
  evaluateDeviceStatuses,
  getCableStatusGuidance,
  getDeviceStatusGuidance,
} from "../../domain/network/cableStatus";
import { useProjectStore } from "../../state/projectStore";
import { useSimulationStore } from "../../state/simulationStore";
import { getSimulationCableTelemetry } from "../../domain/simulation/simulationTelemetry";
import { TopologyTroubleshootingGuide } from "./TopologyTroubleshootingGuide";

export function TopologyInspector({
  deviceId,
  connectionId,
  hoveredConnectionId,
  onCableInspectorMouseEnter,
  onCableInspectorMouseLeave,
  onMetadataChange,
  onOpenDeviceDetails,
}: {
  deviceId: string | null;
  connectionId: string | null;
  hoveredConnectionId: string | null;
  onCableInspectorMouseEnter?: () => void;
  onCableInspectorMouseLeave?: () => void;
  onMetadataChange: (field: "name" | "description", value: string) => void;
  onOpenDeviceDetails: () => void;
}) {
  const project = useProjectStore((state) => state.project);
  const physicalNetwork = useProjectStore((state) => state.physicalNetwork);
  const simulationSnapshot = useSimulationStore((state) => state.snapshot);
  const [troubleshootingOpen, setTroubleshootingOpen] = useState(false);
  const activeConnectionId = hoveredConnectionId ?? connectionId;
  const simulationTelemetry = useMemo(
    () => getSimulationCableTelemetry(simulationSnapshot),
    [simulationSnapshot],
  );
  useEffect(() => setTroubleshootingOpen(false), [activeConnectionId]);

  if (!project) {
    return null;
  }

  const selectedConnection = project.connections.find((candidate) => candidate.id === activeConnectionId) ?? null;
  const selectedDevice = selectedConnection
    ? null
    : project.devices.find((candidate) => candidate.id === deviceId) ?? null;
  if (selectedDevice) {
    const model = getDeviceModel(selectedDevice.modelId);
    const status = evaluateDeviceStatuses(project, simulationTelemetry, physicalNetwork).get(selectedDevice.id);
    const health = status?.health ?? "unknown";
    const healthLabel = health === "down"
      ? "Down"
      : health === "healthy"
        ? "Healthy"
        : health === "warning"
          ? "Warning"
          : "Unknown";
    return (
      <aside className="topology-inspector">
        <div className="eyebrow">SELECTED DEVICE</div>
        <h2>{selectedDevice.name}</h2>
        <p className="topology-inspector-model">{model.name}</p>
        <span className={`topology-cable-health topology-cable-health-${health}`}>
          {healthLabel}
        </span>
        <p className="topology-current-explanation">
          {status ? getDeviceStatusGuidance(status) : "Inspect this device and its connected interfaces."}
        </p>
        {status && (
          <p className="topology-device-connection-summary">
            Connections: {status.healthyCount} Healthy · {status.warningCount} Warning · {status.downCount} Down
          </p>
        )}
        <p className="topology-inspector-hint">
          Device hardware and interfaces are managed in the separate device details window.
        </p>
        <button className="button button-primary topology-open-details" onClick={onOpenDeviceDetails}>
          Open device details
        </button>
      </aside>
    );
  }

  if (selectedConnection) {
    const cable = getCableDefinition(selectedConnection.cableTypeId);
    const status = evaluateCableStatus(project, selectedConnection, simulationTelemetry[selectedConnection.id], physicalNetwork);
    const healthLabel = status.health === "down"
      ? "Down"
      : status.health === "healthy"
        ? "Healthy"
        : "Warning";
    const unavailableText = getUnavailableText(status, selectedConnection.media === "ethernet");
    const source = status.endpointA.device;
    const sourceInterface = status.endpointA.networkInterface;
    const destination = status.endpointB.device;
    const destinationInterface = status.endpointB.networkInterface;

    return (
      <aside
        className="topology-inspector"
        aria-label="Connection details"
        onMouseEnter={onCableInspectorMouseEnter}
        onMouseLeave={onCableInspectorMouseLeave}
      >
        <header className="topology-cable-summary-header">
          <div className="topology-cable-summary-title">
            <div className="eyebrow">SELECTED CABLE</div>
            <h2>{cable.name}</h2>
          </div>
          <span
            className={`topology-cable-health topology-cable-health-${status.health}`}
            role="status"
            aria-label={`Cable status: ${healthLabel}`}
          >
            {healthLabel}
          </span>
        </header>
        <section className="topology-compact-section" aria-label="Connection overview">
          <div className="eyebrow">CONNECTION OVERVIEW</div>
          <div className="topology-connection-overview">
            <p>
              <strong>{source?.name ?? "Source endpoint"}</strong>
              <span>{sourceInterface?.name ?? "Interface"}</span>
            </p>
            <span aria-hidden="true" className="topology-connection-arrow">→</span>
            <p>
              <strong>{destination?.name ?? "Destination endpoint"}</strong>
              <span>{destinationInterface?.name ?? "Interface"}</span>
            </p>
          </div>
          <dl className="topology-summary-facts">
            <div><dt>Type</dt><dd>{formatCableType(cable.category, cable.medium)}</dd></div>
            {status.physicalLink !== "unknown" && (
              <div><dt>Physical link</dt><dd>{status.physicalLink === "up" ? "Connected" : "Unavailable"}</dd></div>
            )}
            {status.operational !== "unknown" && (
              <div><dt>Operational</dt><dd>{status.operational === "up" ? "Up" : "Down"}</dd></div>
            )}
          </dl>
        </section>
        <section className="topology-compact-section" aria-label="Current status">
          <div className="eyebrow">CURRENT STATUS</div>
          <p className="topology-current-explanation">{getCableStatusGuidance(status)}</p>
          {unavailableText && <p className="topology-diagnostic-note">{unavailableText}</p>}
        </section>
        <button
          className="button button-quiet topology-troubleshooting-toggle"
          type="button"
          aria-expanded={troubleshootingOpen}
          aria-controls={`connection-troubleshooting-${selectedConnection.id}`}
          onClick={() => setTroubleshootingOpen((open) => !open)}
        >
          {troubleshootingOpen ? "Hide troubleshooting" : "Troubleshoot"}
        </button>
        <div id={`connection-troubleshooting-${selectedConnection.id}`} hidden={!troubleshootingOpen}>
          <TopologyTroubleshootingGuide
            key={selectedConnection.id}
            connectionId={selectedConnection.id}
            health={status.health}
            media={selectedConnection.media}
          />
        </div>
      </aside>
    );
  }

  return (
    <aside className="topology-inspector">
      <div className="eyebrow">PROJECT DETAILS</div>
      <h2>Project</h2>
      <label className="field-label" htmlFor="workspace-project-name">Name</label>
      <input
        id="workspace-project-name"
        className="text-input"
        value={project.metadata.name}
        maxLength={120}
        onChange={(event) => onMetadataChange("name", event.currentTarget.value)}
      />
      <label className="field-label" htmlFor="workspace-project-description">Description</label>
      <textarea
        id="workspace-project-description"
        className="text-input text-area"
        value={project.metadata.description ?? ""}
        maxLength={2000}
        rows={4}
        onChange={(event) => onMetadataChange("description", event.currentTarget.value)}
        placeholder="Describe this network project."
      />
      <p className="topology-inspector-hint">Select a device to see its summary, or double-click it for details.</p>
    </aside>
  );
}

function getUnavailableText(
  status: ReturnType<typeof evaluateCableStatus>,
  hasReachability = false,
): string | null {
  if (status.physicalLink === "up" && status.operational === "unknown") {
    return "Physical attachment is verified; operational behavior for this connection type is not modeled.";
  }
  const missingFields = [
    status.operational === "unknown" && "operational state",
    status.configuration === "unknown" && "configuration",
    status.reachability === "unknown" && hasReachability && "reachability",
  ].filter((field): field is string => Boolean(field));
  return missingFields.length > 0
    ? `${missingFields.join(", ")} information is not available${hasReachability ? "; use the Simulation panel to run an ICMP check." : "."}`
    : null;
}

function formatCableType(category: string, medium: string): string {
  const formattedCategory = category.replace(/-/g, " ");
  return formattedCategory.toLowerCase().includes(medium.toLowerCase())
    ? formattedCategory
    : `${formattedCategory} · ${medium}`;
}
