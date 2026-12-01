import type { NetworkDevice, NetworkPort, ProjectDocument } from "../../domain/project/types";
import {
  cableCatalog,
  cableCategories,
  getCableDefinition,
  isCableEndpointCompatible,
} from "../../domain/network/cableCatalog";
import { getEndpointCableIncompatibility } from "../../domain/network/connectionCompatibility";
import { portSupportsAutoMdiX } from "../../domain/network/deviceCatalog";

export type ConnectionDraft =
  | { step: "cable-type" }
  | { step: "source-device"; cableTypeId: string }
  | { step: "source-interface"; cableTypeId: string; sourceDeviceId: string }
  | {
      step: "target-device";
      cableTypeId: string;
      sourceDeviceId: string;
      sourceInterfaceId: string;
    }
  | {
      step: "target-interface";
      cableTypeId: string;
      sourceDeviceId: string;
      sourceInterfaceId: string;
      targetDeviceId: string;
      targetInterfaceId: string | null;
    };

function getPort(device: NetworkDevice, interfaceId: string): NetworkPort | null {
  const networkInterface = device.interfaces.find((candidate) => candidate.id === interfaceId);
  return networkInterface
    ? device.ports.find((candidate) => candidate.id === networkInterface.physicalPortId) ?? null
    : null;
}

function isOccupied(project: ProjectDocument, deviceId: string, interfaceId: string): boolean {
  return project.connections.some((connection) =>
    (connection.endpointA.deviceId === deviceId && connection.endpointA.interfaceId === interfaceId) ||
    (connection.endpointB.deviceId === deviceId && connection.endpointB.interfaceId === interfaceId),
  );
}

function formatSpeed(speedMbps: number | undefined): string {
  if (speedMbps === undefined) {
    return "Not Ethernet rated";
  }
  return speedMbps >= 1000 ? `${speedMbps / 1000} Gbps` : `${speedMbps} Mbps`;
}

function formatConnectors(connectors: string[]): string {
  return connectors.map((connector) => connector.toUpperCase()).join(" ↔ ");
}

export function TopologyConnectionPanel({
  project,
  draft,
  errorMessage,
  successMessage,
  lengthMeters,
  onLengthChange,
  onCableSelected,
  onSourceInterfaceSelected,
  onTargetInterfaceSelected,
  onCreate,
  onCancel,
}: {
  project: ProjectDocument;
  draft: ConnectionDraft;
  errorMessage: string | null;
  successMessage: string | null;
  lengthMeters: number;
  onLengthChange: (lengthMeters: number) => void;
  onCableSelected: (cableTypeId: string) => void;
  onSourceInterfaceSelected: (interfaceId: string) => void;
  onTargetInterfaceSelected: (interfaceId: string) => void;
  onCreate: (cableTypeId: string, lengthMeters: number) => void;
  onCancel: () => void;
}) {
  const cableTypeId = "cableTypeId" in draft ? draft.cableTypeId : null;
  const selectedCable = cableTypeId ? getCableDefinition(cableTypeId) : null;
  const sourceDeviceId = "sourceDeviceId" in draft ? draft.sourceDeviceId : null;
  const sourceDevice = project.devices.find((device) => device.id === sourceDeviceId) ?? null;
  const sourceInterfaceId = "sourceInterfaceId" in draft ? draft.sourceInterfaceId : null;
  const sourceInterface = sourceDevice?.interfaces.find((networkInterface) => networkInterface.id === sourceInterfaceId);
  const sourcePort = sourceInterface && sourceDevice ? getPort(sourceDevice, sourceInterface.id) : null;
  const targetDeviceId = draft.step === "target-interface" ? draft.targetDeviceId : null;
  const targetDevice = project.devices.find((device) => device.id === targetDeviceId) ?? null;

  function sourceCompatibility(port: NetworkPort): string | null {
    if (!selectedCable) {
      return "Select a cable first.";
    }
    return isCableEndpointCompatible(selectedCable, port)
      ? null
      : "This interface does not match the selected cable profile.";
  }

  function renderInterfaceChoices(
    device: NetworkDevice,
    isSource: boolean,
    selectedInterfaceId: string | null,
  ) {
    return (
      <div className="topology-interface-choice-list">
        {device.interfaces.map((networkInterface) => {
          const port = getPort(device, networkInterface.id);
          const occupied = isOccupied(project, device.id, networkInterface.id);
          const incompatibility = !port
            ? "Physical interface unavailable."
            : occupied
              ? "Already connected."
              : !networkInterface.adminEnabled
                ? "Administratively disabled."
                : isSource
                ? sourceCompatibility(port)
                  : sourcePort && selectedCable
                      ? getEndpointCableIncompatibility(
                          selectedCable,
                          sourcePort,
                          port,
                          lengthMeters,
                          sourceDevice && sourcePort && port
                            ? {
                                first: portSupportsAutoMdiX(sourceDevice, sourcePort),
                                second: portSupportsAutoMdiX(device, port),
                              }
                            : undefined,
                        )
                    : "Select a source interface first.";
          const details = port
            ? [
                port.connector.toUpperCase(),
                port.medium,
                port.speedMbps ? formatSpeed(port.speedMbps) : null,
                port.fiberMode,
                port.wavelengthNm ? `${port.wavelengthNm} nm` : null,
              ].filter(Boolean).join(" · ")
            : "No physical port";
          return (
            <button
              key={networkInterface.id}
              type="button"
              className={`topology-interface-choice ${incompatibility ? "is-incompatible" : ""} ${occupied ? "is-connected" : ""}`}
              disabled={Boolean(incompatibility)}
              aria-pressed={selectedInterfaceId === networkInterface.id}
              onClick={() => isSource
                ? onSourceInterfaceSelected(networkInterface.id)
                : onTargetInterfaceSelected(networkInterface.id)}
            >
              <span className="topology-interface-choice-heading">
                <strong>{networkInterface.name}</strong>
                <small>{details}</small>
              </span>
              <span className="topology-interface-choice-status">
                {incompatibility ?? "Compatible"}
              </span>
            </button>
          );
        })}
        {device.interfaces.length === 0 && (
          <p className="topology-inspector-hint">This device has no installed interfaces.</p>
        )}
      </div>
    );
  }

  const compatibleAvailableTargetCount = targetDevice?.interfaces.filter((networkInterface) => {
    const port = getPort(targetDevice, networkInterface.id);
    return networkInterface.adminEnabled &&
      port !== null &&
      sourcePort !== null &&
      sourcePort !== undefined &&
      selectedCable !== null &&
      !isOccupied(project, targetDevice.id, networkInterface.id) &&
      getEndpointCableIncompatibility(
        selectedCable,
        sourcePort,
        port,
        lengthMeters,
        sourceDevice && sourcePort && port
          ? {
              first: portSupportsAutoMdiX(sourceDevice, sourcePort),
              second: portSupportsAutoMdiX(targetDevice, port),
            }
          : undefined,
      ) === null;
  }).length ?? 0;

  return (
    <aside className="topology-inspector topology-connection-panel" aria-label="Cable connection workflow">
      <div className="eyebrow">CABLE TOOL</div>
      <h2>Create connection</h2>
      {draft.step === "cable-type" ? (
        <>
          <p className="topology-inspector-hint">Choose a cable standard and connector profile.</p>
          <div className="topology-cable-catalog">
            {cableCategories.map((category) => {
              const cables = cableCatalog.filter((cable) => cable.category === category.id);
              return (
                <details
                  className="topology-cable-category"
                  key={category.id}
                  open={category.id === "ethernet-copper" || category.id === "fiber-optic"}
                >
                  <summary>{category.label}<span>{cables.length}</span></summary>
                  <div className="topology-cable-card-list">
                    {cables.map((cable) => (
                      <button
                        key={cable.id}
                        type="button"
                        className="topology-cable-card"
                        onClick={() => onCableSelected(cable.id)}
                      >
                        <span className="topology-cable-card-swatch" style={{ backgroundColor: cable.color }} aria-hidden="true" />
                        <span className="topology-cable-card-content">
                          <strong>{cable.name}</strong>
                          <small>{formatConnectors([...cable.endA.connectors, ...cable.endB.connectors])} · {cable.medium}</small>
                          <small>
                            {formatSpeed(cable.maxSpeedMbps)}
                            {cable.bandwidthMHz ? ` · ${cable.bandwidthMHz} MHz` : ""}
                            {cable.maxLengthMeters ? ` · ${cable.maxLengthMeters} m max` : ""}
                          </small>
                          <span>{cable.description}</span>
                        </span>
                        {cable.legacyOnly && <span className="topology-cable-legacy">Legacy</span>}
                      </button>
                    ))}
                    {cables.length === 0 && <p className="topology-inspector-hint">No cable profiles in this category.</p>}
                  </div>
                </details>
              );
            })}
          </div>
        </>
      ) : selectedCable && (
        <>
          <div className="topology-cable-selected">
            <span className="topology-cable-card-swatch" style={{ backgroundColor: selectedCable.color }} aria-hidden="true" />
            <div>
              <strong>{selectedCable.name}</strong>
              <small>{formatConnectors([...selectedCable.endA.connectors, ...selectedCable.endB.connectors])} · {selectedCable.medium}</small>
            </div>
            <button type="button" className="button button-quiet button-compact" onClick={() => onCableSelected("")}>
              Change
            </button>
          </div>
          {selectedCable.maxLengthMeters && (
            <label className="topology-cable-length">
              Cable length (m)
              <input
                className="text-input"
                type="number"
                min="0.1"
                max={selectedCable.maxLengthMeters}
                step="0.1"
                value={lengthMeters}
                onChange={(event) => onLengthChange(Number(event.currentTarget.value))}
              />
              <small>Recommended maximum: {selectedCable.maxLengthMeters} m</small>
            </label>
          )}
        </>
      )}

      {draft.step !== "cable-type" && (
        <>
          <ol className="topology-connection-steps" aria-label="Connection steps">
            <li className={draft.step === "source-device" ? "is-current" : ""}>Source device</li>
            <li className={draft.step === "source-interface" ? "is-current" : ""}>Source interface</li>
            <li className={draft.step === "target-device" ? "is-current" : ""}>Destination device</li>
            <li className={draft.step === "target-interface" ? "is-current" : ""}>Destination interface</li>
          </ol>
          {draft.step === "source-device" && (
            <p className="topology-inspector-hint">Step 1: click a source device on the canvas.</p>
          )}
          {draft.step === "source-interface" && sourceDevice && (
            <>
              <p className="field-label">Choose a compatible source interface on {sourceDevice.name}</p>
              {renderInterfaceChoices(sourceDevice, true, null)}
            </>
          )}
          {draft.step === "target-device" && sourceDevice && sourceInterface && sourcePort && (
            <>
              <div className="topology-connection-endpoint">
                <span>Source</span>
                <strong>{sourceDevice.name} · {sourceInterface.name}</strong>
                <small>{sourcePort.connector.toUpperCase()} · {sourcePort.media} · {sourcePort.medium}</small>
              </div>
              <p className="topology-inspector-hint">Step 3: click a different destination device.</p>
            </>
          )}
          {draft.step === "target-interface" && sourceDevice && sourceInterface && sourcePort && targetDevice && (
            <>
              <div className="topology-connection-endpoint">
                <span>Source</span>
                <strong>{sourceDevice.name} · {sourceInterface.name}</strong>
                <small>{sourcePort.connector.toUpperCase()} · {sourcePort.media} · {sourcePort.medium}</small>
              </div>
              <p className="field-label">Choose a destination interface on {targetDevice.name}</p>
              {renderInterfaceChoices(targetDevice, false, draft.targetInterfaceId)}
              {compatibleAvailableTargetCount === 0 && (
                <p className="topology-action-error">
                  No compatible, available interfaces on {targetDevice.name}. Choose another destination device or cable.
                </p>
              )}
            </>
          )}
          {errorMessage && <p className="topology-action-error" role="alert">{errorMessage}</p>}
          {successMessage && <p className="topology-action-success" role="status">{successMessage}</p>}
          <div className="topology-connection-actions">
            {draft.step === "target-interface" && (
              <button
                className="button button-primary"
                onClick={() => onCreate(draft.cableTypeId, lengthMeters)}
                disabled={!draft.targetInterfaceId || compatibleAvailableTargetCount === 0}
              >
                Create cable
              </button>
            )}
          </div>
        </>
      )}
      {errorMessage && draft.step === "cable-type" && <p className="topology-action-error" role="alert">{errorMessage}</p>}
      {successMessage && draft.step === "cable-type" && <p className="topology-action-success" role="status">{successMessage}</p>}
      <button className="button button-quiet" onClick={onCancel}>Cancel</button>
    </aside>
  );
}
