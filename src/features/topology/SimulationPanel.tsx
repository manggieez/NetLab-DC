import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { ProjectDocument } from "../../domain/project/types";
import type { SimulationSnapshot } from "../../domain/simulation/types";
import { useProjectStore } from "../../state/projectStore";
import { useSimulationStore } from "../../state/simulationStore";

export function SimulationPanel() {
  const project = useProjectStore((state) => state.project);
  const snapshot = useSimulationStore((state) => state.snapshot);
  const displayRate = useSimulationStore((state) => state.displayRate);
  const errorMessage = useSimulationStore((state) => state.errorMessage);
  const [sourceDeviceId, setSourceDeviceId] = useState("");
  const [sourceInterfaceId, setSourceInterfaceId] = useState("");
  const [destinationIPv4, setDestinationIPv4] = useState("");
  const [count, setCount] = useState("4");
  const [intervalMs, setIntervalMs] = useState("1000");
  const [timeoutMs, setTimeoutMs] = useState("1000");
  const [payloadSizeBytes, setPayloadSizeBytes] = useState("56");
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);

  const pingDevices = useMemo(
    () => project?.devices.filter((device) =>
      ["pc", "server", "router"].includes(device.kind) &&
      device.interfaces.some((networkInterface) => networkInterface.interfaceType === "ethernet"),
    ) ?? [],
    [project],
  );
  const selectedDevice = pingDevices.find((device) => device.id === sourceDeviceId) ?? null;
  const ethernetInterfaces = selectedDevice?.interfaces.filter((networkInterface) =>
    networkInterface.interfaceType === "ethernet",
  ) ?? [];
  const selectedInterface = ethernetInterfaces.find((networkInterface) => networkInterface.id === sourceInterfaceId) ?? null;
  const selectedEvent = snapshot.events.find((event) => event.id === selectedEventId) ?? null;
  const selectedFrame = selectedEvent?.frameId
    ? snapshot.frames.find((frame) => frame.id === selectedEvent.frameId) ?? null
    : null;
  const visibleEvents = [...snapshot.events].reverse().slice(0, 100);

  useEffect(() => {
    if (!pingDevices.some((device) => device.id === sourceDeviceId)) {
      const firstDevice = pingDevices[0];
      setSourceDeviceId(firstDevice?.id ?? "");
      setSourceInterfaceId(firstDevice?.interfaces.find((networkInterface) =>
        networkInterface.interfaceType === "ethernet",
      )?.id ?? "");
      return;
    }
    if (!ethernetInterfaces.some((networkInterface) => networkInterface.id === sourceInterfaceId)) {
      setSourceInterfaceId(ethernetInterfaces[0]?.id ?? "");
    }
  }, [ethernetInterfaces, pingDevices, sourceDeviceId, sourceInterfaceId]);

  function sendPing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedDevice || !selectedInterface) {
      return;
    }
    const pingId = useSimulationStore.getState().sendPing({
      sourceDeviceId: selectedDevice.id,
      sourceInterfaceId: selectedInterface.id,
      destinationIPv4,
      count: Number(count),
      intervalMs: Number(intervalMs),
      timeoutMs: Number(timeoutMs),
      payloadSizeBytes: Number(payloadSizeBytes),
    });
    if (pingId) {
      setSelectedEventId(null);
    }
  }

  if (!project) {
    return null;
  }

  return (
    <aside className="topology-inspector topology-simulation-panel" aria-label="Network simulation">
      <div className="eyebrow">NETWORK SIMULATION</div>
      <h2>Simulation</h2>
      <div className={`simulation-status simulation-status-${snapshot.status}`} role="status">
        <span>{formatStatus(snapshot.status)}</span>
        <small>{formatSimulationTime(snapshot.nowUs)} · {snapshot.pendingEventCount} queued</small>
      </div>

      <section className="simulation-controls" aria-label="Simulation controls">
        <button
          className="button button-primary button-compact"
          type="button"
          onClick={() => useSimulationStore.getState().start()}
          disabled={snapshot.status === "running" || snapshot.pendingEventCount === 0}
        >
          Start
        </button>
        <button
          className="button button-quiet button-compact"
          type="button"
          onClick={() => useSimulationStore.getState().pause()}
          disabled={snapshot.status !== "running"}
        >
          Pause
        </button>
        <button
          className="button button-quiet button-compact"
          type="button"
          onClick={() => useSimulationStore.getState().resume()}
          disabled={snapshot.status !== "paused" || snapshot.pendingEventCount === 0}
        >
          Resume
        </button>
        <button
          className="button button-quiet button-compact"
          type="button"
          onClick={() => useSimulationStore.getState().step()}
          disabled={snapshot.pendingEventCount === 0}
        >
          Step
        </button>
        <button
          className="button button-quiet button-compact"
          type="button"
          onClick={() => useSimulationStore.getState().reset()}
          aria-label="Reset simulation"
        >
          Reset
        </button>
      </section>

      <label className="simulation-rate-control">
        <span>Event display rate <strong>{displayRate} / sec</strong></span>
        <input
          aria-label="Simulation event display rate"
          type="range"
          min={1}
          max={100}
          step={1}
          value={displayRate}
          onChange={(event) => useSimulationStore.getState().setDisplayRate(Number(event.currentTarget.value))}
          onPointerUp={() => useSimulationStore.getState().persistDisplayRate()}
          onKeyUp={() => useSimulationStore.getState().persistDisplayRate()}
          onBlur={() => useSimulationStore.getState().persistDisplayRate()}
        />
      </label>

      <form className="simulation-ping-form" onSubmit={sendPing}>
        <div className="eyebrow">ICMP PING</div>
        <label className="simulation-field">
          <span>Source device</span>
          <select
            className="text-input"
            aria-label="Ping source device"
            value={sourceDeviceId}
            onChange={(event) => {
              const nextId = event.currentTarget.value;
              const nextDevice = pingDevices.find((device) => device.id === nextId);
              setSourceDeviceId(nextId);
              setSourceInterfaceId(nextDevice?.interfaces.find((networkInterface) =>
                networkInterface.interfaceType === "ethernet",
              )?.id ?? "");
            }}
          >
            {pingDevices.map((device) => <option key={device.id} value={device.id}>{device.name}</option>)}
          </select>
        </label>
        <label className="simulation-field">
          <span>Source interface</span>
          <select
            className="text-input"
            aria-label="Ping source interface"
            value={sourceInterfaceId}
            onChange={(event) => setSourceInterfaceId(event.currentTarget.value)}
          >
            {ethernetInterfaces.map((networkInterface) => (
              <option key={networkInterface.id} value={networkInterface.id}>{networkInterface.name}</option>
            ))}
          </select>
        </label>
        <label className="simulation-field">
          <span>Destination IPv4</span>
          <input
            className="text-input"
            aria-label="Ping destination IPv4"
            inputMode="decimal"
            value={destinationIPv4}
            onChange={(event) => setDestinationIPv4(event.currentTarget.value)}
            placeholder="192.0.2.20"
            required
          />
        </label>
        <div className="simulation-ping-options">
          <label className="simulation-field">
            <span>Count</span>
            <input className="text-input" aria-label="Ping count" type="number" min={1} max={100} value={count} onChange={(event) => setCount(event.currentTarget.value)} />
          </label>
          <label className="simulation-field">
            <span>Interval ms</span>
            <input className="text-input" aria-label="Ping interval" type="number" min={1} max={60000} value={intervalMs} onChange={(event) => setIntervalMs(event.currentTarget.value)} />
          </label>
        </div>
        <div className="simulation-ping-options">
          <label className="simulation-field">
            <span>Timeout ms</span>
            <input className="text-input" aria-label="Ping timeout" type="number" min={1} max={60000} value={timeoutMs} onChange={(event) => setTimeoutMs(event.currentTarget.value)} />
          </label>
          <label className="simulation-field">
            <span>Payload bytes</span>
            <input className="text-input" aria-label="Ping payload size" type="number" min={0} max={1472} value={payloadSizeBytes} onChange={(event) => setPayloadSizeBytes(event.currentTarget.value)} />
          </label>
        </div>
        <button className="button button-primary button-compact" type="submit" disabled={!selectedInterface}>
          Queue ping
        </button>
        {!selectedInterface && <p className="simulation-hint">Add an Ethernet interface to a PC, server, or router to send a ping.</p>}
      </form>

      {errorMessage && (
        <p className="simulation-error" role="alert">
          {errorMessage}
          <button type="button" className="icon-button" aria-label="Dismiss simulation error" onClick={() => useSimulationStore.getState().clearError()}>×</button>
        </p>
      )}

      <section className="simulation-ping-results" aria-label="Ping results">
        <div className="topology-inspector-section-heading">
          <span>Ping results</span>
          <span>{snapshot.pingResults.length}</span>
        </div>
        {snapshot.pingResults.length === 0
          ? <p className="simulation-hint">No ping requests have been queued.</p>
          : [...snapshot.pingResults].reverse().slice(0, 10).map((result) => (
              <article className="simulation-ping-result" key={result.id}>
                <strong>{result.destinationIPv4}</strong>
                <span>{result.receivedCount}/{result.attemptCount} replies · {result.status}</span>
                {result.attempts.map((attempt) => attempt.status === "failed" && attempt.message
                  ? <small key={attempt.attemptNumber}>Attempt {attempt.attemptNumber}: {attempt.message}</small>
                  : null)}
                {result.attempts.map((attempt) => attempt.status === "success"
                  ? <small key={attempt.attemptNumber}>Attempt {attempt.attemptNumber}: {attempt.rttMs} ms</small>
                  : null)}
              </article>
            ))}
      </section>

      <section className="simulation-event-section" aria-label="Simulation event timeline">
        <div className="topology-inspector-section-heading">
          <span>Event timeline</span>
          <span>{snapshot.events.length}</span>
        </div>
        {visibleEvents.length === 0
          ? <p className="simulation-hint">Queue a ping to inspect packet and protocol events.</p>
          : <ol className="simulation-event-list">
              {visibleEvents.map((event) => (
                <li key={event.id}>
                  <button
                    type="button"
                    className={event.id === selectedEventId ? "is-selected" : ""}
                    onClick={() => setSelectedEventId(event.id)}
                    aria-label={`Inspect ${event.type}: ${event.description}`}
                  >
                    <time>{formatSimulationTime(event.timestampUs)}</time>
                    <span>{event.description}</span>
                  </button>
                </li>
              ))}
            </ol>}
      </section>

      {selectedEvent && (
        <section className="simulation-event-inspector" aria-label="Selected event details">
          <div className="eyebrow">EVENT INSPECTION</div>
          <strong>{selectedEvent.type}</strong>
          <p>{selectedEvent.description}</p>
          <dl>
            <div><dt>Event ID</dt><dd>{selectedEvent.id}</dd></div>
            {selectedEvent.frameId && <div><dt>Frame</dt><dd>{selectedEvent.frameId}</dd></div>}
            {selectedEvent.connectionId && <div><dt>Connection</dt><dd>{selectedEvent.connectionId}</dd></div>}
            {Object.entries(selectedEvent.details).map(([key, value]) => (
              <div key={key}><dt>{key}</dt><dd>{String(value)}</dd></div>
            ))}
          </dl>
          {selectedFrame && <FrameDetails frame={selectedFrame} />}
        </section>
      )}

      <section className="simulation-table-summary" aria-label="Runtime protocol tables">
        <details>
          <summary>Switch MAC table <span>{snapshot.macTable.length}</span></summary>
          {snapshot.macTable.length === 0
            ? <p className="simulation-hint">No addresses learned.</p>
            : <ul>{snapshot.macTable.map((entry) => (
                <li key={`${entry.switchDeviceId}/${entry.macAddress}`}>
                  <strong>{entry.macAddress}</strong>
                  <span>{getDeviceName(project.devices, entry.switchDeviceId)} · {getInterfaceName(project.devices, entry.switchDeviceId, entry.interfaceId)}</span>
                </li>
              ))}</ul>}
        </details>
        <details>
          <summary>ARP cache <span>{snapshot.arpCache.length}</span></summary>
          {snapshot.arpCache.length === 0
            ? <p className="simulation-hint">No neighbors resolved.</p>
            : <ul>{snapshot.arpCache.map((entry) => (
                <li key={`${entry.deviceId}/${entry.interfaceId}/${entry.ipv4Address}`}>
                  <strong>{entry.ipv4Address}</strong>
                  <span>{getDeviceName(project.devices, entry.deviceId)} · {entry.macAddress}</span>
                </li>
              ))}</ul>}
        </details>
        <details>
          <summary>Interface counters <span>{snapshot.interfaceCounters.length}</span></summary>
          <ul>{snapshot.interfaceCounters.map((counter) => {
            const owner = project.devices.find((device) =>
              device.interfaces.some((networkInterface) => networkInterface.id === counter.interfaceId),
            );
            return (
              <li key={counter.interfaceId}>
                <strong>{getInterfaceName(project.devices, owner?.id ?? "", counter.interfaceId)}</strong>
                <span>Tx {counter.transmittedFrames} / Rx {counter.receivedFrames} frames</span>
              </li>
            );
          })}</ul>
        </details>
        <div className="topology-inspector-section-heading"><span>Active transmissions</span><span>{snapshot.activeTransmissions.length}</span></div>
      </section>
    </aside>
  );
}

function FrameDetails({ frame }: { frame: SimulationSnapshot["frames"][number] }) {
  return (
    <div className="simulation-frame-details">
      <div className="eyebrow">FRAME INSPECTION</div>
      <dl>
        <div><dt>EtherType</dt><dd>0x{frame.etherType.toString(16).padStart(4, "0")}</dd></div>
        <div><dt>State</dt><dd>{frame.state}</dd></div>
        <div><dt>Source MAC</dt><dd>{frame.sourceMac}</dd></div>
        <div><dt>Destination MAC</dt><dd>{frame.destinationMac}</dd></div>
        <div><dt>Frame size</dt><dd>{frame.frameSizeBytes} bytes</dd></div>
        <div><dt>Hops</dt><dd>{frame.hopCount}</dd></div>
        {frame.dropReason && <div><dt>Drop reason</dt><dd>{frame.dropReason}</dd></div>}
        {frame.payload.protocol === "arp" && (
          <>
            <div><dt>ARP operation</dt><dd>{frame.payload.operation}</dd></div>
            <div><dt>Sender IPv4</dt><dd>{frame.payload.senderIPv4}</dd></div>
            <div><dt>Target IPv4</dt><dd>{frame.payload.targetIPv4}</dd></div>
          </>
        )}
        {frame.payload.protocol === "icmp" && (
          <>
            <div><dt>ICMP type</dt><dd>{frame.payload.type}</dd></div>
            <div><dt>IPv4 source</dt><dd>{frame.payload.sourceIPv4}</dd></div>
            <div><dt>IPv4 destination</dt><dd>{frame.payload.destinationIPv4}</dd></div>
            <div><dt>TTL</dt><dd>{frame.payload.ttl}</dd></div>
          </>
        )}
      </dl>
    </div>
  );
}

function formatSimulationTime(timeUs: number): string {
  return timeUs < 1000 ? `${timeUs} µs` : `${(timeUs / 1000).toFixed(1)} ms`;
}

function formatStatus(status: SimulationSnapshot["status"]): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function getDeviceName(devices: ProjectDocument["devices"], deviceId: string): string {
  return devices.find((device) => device.id === deviceId)?.name ?? "Unknown device";
}

function getInterfaceName(
  devices: ProjectDocument["devices"],
  deviceId: string,
  interfaceId: string,
): string {
  return devices.find((device) => device.id === deviceId)
    ?.interfaces.find((networkInterface) => networkInterface.id === interfaceId)?.name ?? "Unknown interface";
}
