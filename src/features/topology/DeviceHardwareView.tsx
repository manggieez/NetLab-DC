import {
  getDeviceModel,
  getHardwareModule,
  type HardwareModuleDefinition,
} from "../../domain/network/deviceCatalog";
import type {
  HardwareSlot,
  InstalledHardwareModule,
  NetworkDevice,
  NetworkInterface,
  NetworkPort,
} from "../../domain/project/types";

interface DeviceHardwareViewProps {
  device: NetworkDevice;
  selectedInterfaceId: string | null;
  connectedInterfaceIds: ReadonlySet<string>;
  hardwareChangesEnabled: boolean;
  onSelectInterface: (interfaceId: string) => void;
  onSelectSlot: (slot: HardwareSlot, installedModule: InstalledHardwareModule | null) => void;
  onDropModule: (slotId: string, moduleModelId: string) => void;
}

export function DeviceHardwareView({
  device,
  selectedInterfaceId,
  connectedInterfaceIds,
  hardwareChangesEnabled,
  onSelectInterface,
  onSelectSlot,
  onDropModule,
}: DeviceHardwareViewProps) {
  const model = getDeviceModel(device.modelId);
  const interfacesById = new Map(device.interfaces.map((networkInterface) => [
    networkInterface.id,
    networkInterface,
  ]));
  const moduleBySlot = new Map(device.hardware.modules.map((module) => [module.slotId, module]));
  const isLayer3Switch = model.capabilities.includes("layer-3-switch-hardware");
  const builtInPorts = device.ports.filter((port) => !port.moduleInstanceId);

  function renderPort(port: NetworkPort) {
    const networkInterface = interfacesById.get(port.interfaceId);
    if (!networkInterface) {
      return (
        <div className="device-hardware-port device-hardware-port-missing" key={port.id} role="alert">
          <span>{port.label}</span>
          <small>Interface unavailable</small>
        </div>
      );
    }

    return (
      <HardwarePort
        key={port.id}
        port={port}
        networkInterface={networkInterface}
        selected={selectedInterfaceId === networkInterface.id}
        connected={connectedInterfaceIds.has(networkInterface.id)}
        onSelect={() => onSelectInterface(networkInterface.id)}
      />
    );
  }

  return (
    <section className="device-hardware-section" aria-label="Device front panel">
      <div
        className={[
          "device-hardware-front",
          `device-hardware-front-${device.kind}`,
          isLayer3Switch ? "device-hardware-front-layer-3" : "",
        ].filter(Boolean).join(" ")}
        data-testid="device-hardware-view"
      >
        <div className="device-hardware-front-header">
          <div className="device-hardware-brand">
            <span
              className={`device-hardware-status ${device.hardware.poweredOn ? "is-powered-on" : "is-powered-off"}`}
              aria-hidden="true"
            />
            <strong>{model.name}</strong>
            {isLayer3Switch && <span className="device-hardware-layer-badge">L3</span>}
          </div>
          <span className="device-hardware-model-id">{device.hardware.chassisModelId}</span>
        </div>

        <div className="device-hardware-front-panel">
          {device.kind === "pc" && (
            <div className="device-hardware-pc-computer" role="img" aria-label="Desktop monitor and tower">
              <div className="device-hardware-pc-monitor">
                <span />
                <i />
              </div>
              <div className="device-hardware-pc-tower">
                <span />
                <span />
                <i />
              </div>
            </div>
          )}

          {model.driveBayCount ? (
            <div className="device-hardware-drive-bays" aria-label={`${model.driveBayCount} drive bays`}>
              {Array.from({ length: model.driveBayCount }, (_, index) => (
                <span className="device-hardware-drive-bay" key={index} aria-hidden="true">
                  <span />
                </span>
              ))}
            </div>
          ) : null}

          {builtInPorts.length > 0 && (
            <div className={`device-hardware-port-bank device-hardware-port-bank-${device.kind}`}>
              {builtInPorts.map(renderPort)}
            </div>
          )}
          {model.consolePort && !builtInPorts.some((port) => port.role === "console") && (
            <div className="device-hardware-console-port" role="img" aria-label="Console port">
              <span aria-hidden="true" />
              <small>Console</small>
            </div>
          )}

          {device.hardware.slots.length > 0 && (
            <div className="device-hardware-slot-bank">
              {device.hardware.slots.map((slot) => {
                const installedModule = moduleBySlot.get(slot.id) ?? null;
                const moduleDefinition = installedModule
                  ? getHardwareModule(installedModule.modelId)
                  : null;
                const modulePorts = installedModule
                  ? device.ports.filter((port) => port.moduleInstanceId === installedModule.id)
                  : [];
                const slotHardwareName = slot.slotType === "nic"
                  ? "NIC"
                  : slot.slotType === "sfp"
                    ? "SFP"
                    : slot.slotType === "sfp-plus"
                      ? "SFP+"
                      : slot.slotType === "sfp28"
                        ? "SFP28"
                        : "QSFP";

                return (
                  <section
                    className={`device-hardware-slot ${installedModule ? "is-installed" : "is-empty"}`}
                    key={slot.id}
                    aria-label={`${slot.label} ${installedModule ? "installed module" : "empty expansion slot"}`}
                    onDragOver={(event) => {
                      if (!installedModule && hardwareChangesEnabled) {
                        event.preventDefault();
                        event.dataTransfer.dropEffect = "copy";
                      }
                    }}
                    onDrop={(event) => {
                      if (installedModule || !hardwareChangesEnabled) {
                        return;
                      }
                      event.preventDefault();
                      const moduleModelId = event.dataTransfer.getData("application/x-netlab-module") ||
                        event.dataTransfer.getData("text/plain");
                      if (moduleModelId) {
                        onDropModule(slot.id, moduleModelId);
                      }
                    }}
                  >
                    <span className="device-hardware-slot-label">{slot.label}</span>
                    {installedModule && moduleDefinition ? (
                      <>
                        <button
                          type="button"
                          className="device-hardware-slot-module"
                          aria-label={`Remove ${moduleDefinition.name} from ${slot.label}`}
                          disabled={!hardwareChangesEnabled}
                          draggable={hardwareChangesEnabled}
                          onDragStart={(event) => {
                            event.dataTransfer.setData("application/x-netlab-module-instance", installedModule.id);
                            event.dataTransfer.setData("text/plain", installedModule.id);
                            event.dataTransfer.effectAllowed = "move";
                          }}
                          onClick={() => onSelectSlot(slot, installedModule)}
                        >
                          <HardwareModuleThumbnail module={moduleDefinition} />
                          <span>{moduleDefinition.name}</span>
                          <small>Remove module</small>
                        </button>
                        <div className="device-hardware-module-ports">
                          {modulePorts.map(renderPort)}
                        </div>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="device-hardware-slot-empty"
                        aria-label={slot.slotType === "nic"
                          ? `Install a NIC in empty ${slot.label} slot`
                          : `Install a transceiver in empty ${slot.label} slot`}
                        disabled={!hardwareChangesEnabled}
                        onClick={() => onSelectSlot(slot, null)}
                      >
                        <span className="device-hardware-empty-cage" aria-hidden="true" />
                        <strong>Empty {slotHardwareName} slot</strong>
                        <small>Choose module</small>
                      </button>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </div>
      <p className="device-hardware-help">Select a physical port to inspect its interface. Click an empty transceiver or NIC slot to install hardware.</p>
    </section>
  );
}

function HardwarePort({
  port,
  networkInterface,
  selected,
  connected,
  onSelect,
}: {
  port: NetworkPort;
  networkInterface: NetworkInterface;
  selected: boolean;
  connected: boolean;
  onSelect: () => void;
}) {
  const speed = port.speedMbps ? `${port.speedMbps} Mbps` : "Speed not specified";
  const fiberMode = port.fiberMode ? `, ${port.fiberMode}` : "";
  const availability = connected ? "Connected" : "Available";

  return (
    <button
      type="button"
      className={[
        "device-hardware-port",
        `device-hardware-port-${port.connector}`,
        selected ? "is-selected" : "",
        connected ? "is-connected" : "",
        !networkInterface.adminEnabled ? "is-disabled" : "",
      ].filter(Boolean).join(" ")}
      data-testid={`hardware-port-${networkInterface.id}`}
      aria-label={`${port.label}, ${port.connector.toUpperCase()} ${port.medium}${fiberMode}, ${speed}, ${availability}`}
      aria-pressed={selected}
      title={`${networkInterface.name} · ${port.connector.toUpperCase()} · ${port.medium}${fiberMode} · ${speed}`}
      onClick={onSelect}
    >
      <span className="device-hardware-port-socket" aria-hidden="true"><span /></span>
      <span className={`device-hardware-port-led ${connected ? "is-connected" : ""}`} aria-hidden="true" />
      <span className="device-hardware-port-label">{port.label}</span>
    </button>
  );
}

export function HardwareModuleThumbnail({ module }: { module: HardwareModuleDefinition }) {
  const portWidth = module.ports.length === 1 && module.ports[0].connector === "lc" ? 20 : 13;
  const portGap = 5;
  const totalWidth = module.ports.length * portWidth + Math.max(0, module.ports.length - 1) * portGap;
  const startX = (56 - totalWidth) / 2;

  return (
    <svg className="device-module-thumbnail" viewBox="0 0 56 34" aria-hidden="true">
      <rect x="2.5" y="3.5" width="51" height="27" rx="2" />
      <path d="M7 8h42M7 26h42" />
      <circle cx="45" cy="16.5" r="1.5" />
      {module.ports.map((port, index) => {
        const x = startX + index * (portWidth + portGap);
        const isFiber = port.connector === "lc";
        return (
          <g key={`${port.connector}-${index}`}>
            <rect x={x} y="11" width={portWidth} height="12" rx="1" />
            <path d={isFiber ? `M${x + 3} 15h${portWidth - 6}M${x + 3} 19h${portWidth - 6}` : `M${x + 2} 14h${portWidth - 4}M${x + 2} 17h${portWidth - 4}`} />
          </g>
        );
      })}
    </svg>
  );
}
