import { useEffect, useState } from "react";
import { X } from "lucide-react";
import {
  hardwareModuleCatalog,
  getDeviceModel,
  getHardwareModule,
} from "../../domain/network/deviceCatalog";
import {
  deleteDeviceCommand,
  installModuleCommand,
  removeModuleCommand,
  renameDeviceCommand,
  setInterfaceAdminStateCommand,
  setDevicePowerCommand,
} from "../../domain/commands/projectCommands";
import type {
  HardwareSlot,
  InstalledHardwareModule,
  ProjectDocument,
} from "../../domain/project/types";
import { useProjectStore } from "../../state/projectStore";
import { DeviceHardwareView, HardwareModuleThumbnail } from "./DeviceHardwareView";
import { InterfaceIpv4Editor } from "./InterfaceIpv4Editor";

type DeviceWindowTab = "physical" | "config" | "interfaces";

export function DeviceDetailsWindow({
  deviceId,
  onClose,
}: {
  deviceId: string;
  onClose: () => void;
}) {
  const project = useProjectStore((state) => state.project);
  const physicalNetwork = useProjectStore((state) => state.physicalNetwork);
  const device = project?.devices.find((candidate) => candidate.id === deviceId) ?? null;
  const [deviceName, setDeviceName] = useState(device?.name ?? "");
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [selectedInterfaceId, setSelectedInterfaceId] = useState<string | null>(null);
  const [selectedConfigInterfaceId, setSelectedConfigInterfaceId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DeviceWindowTab>("physical");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setDeviceName(device?.name ?? "");
    setSelectedSlotId(null);
    setSelectedInterfaceId(null);
    setSelectedConfigInterfaceId(null);
    setActiveTab("physical");
    setErrorMessage(null);
  }, [device?.id, device?.name]);

  if (!project || !device) {
    return null;
  }

  const activeDevice = device;
  const model = getDeviceModel(activeDevice.modelId);
  const currentProject = project;
  const connectedInterfaceIds = new Set(
    project.connections.flatMap((connection) => [
      connection.endpointA.deviceId === activeDevice.id ? connection.endpointA.interfaceId : "",
      connection.endpointB.deviceId === activeDevice.id ? connection.endpointB.interfaceId : "",
    ]).filter(Boolean),
  );
  const selectedSlot = selectedSlotId
    ? activeDevice.hardware.slots.find((slot) => slot.id === selectedSlotId) ?? null
    : null;
  const configurableInterfaces = activeDevice.kind === "ethernet-switch"
    ? []
    : activeDevice.interfaces.filter((networkInterface) => networkInterface.interfaceType === "ethernet");
  const selectedConfigInterface = configurableInterfaces.find(
    (networkInterface) => networkInterface.id === selectedConfigInterfaceId,
  ) ?? configurableInterfaces[0] ?? null;
  const availableModules = selectedSlot
    ? hardwareModuleCatalog.filter((module) =>
        !module.legacyOnly &&
        selectedSlot.compatibleModuleIds.includes(module.modelId) &&
        (module.slotType === selectedSlot.slotType ||
          (selectedSlot.slotType === "sfp-plus" && module.slotType === "sfp")),
      )
    : [];
  const hardwareChangesEnabled = !activeDevice.hardware.poweredOn;

  function runDeviceCommand(command: (document: ProjectDocument) => ProjectDocument) {
    try {
      setErrorMessage(null);
      useProjectStore.getState().executeProjectCommand(command);
      return true;
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "The hardware action failed.");
      return false;
    }
  }

  function renameSelectedDevice() {
    if (deviceName.trim() === activeDevice.name) {
      return;
    }
    runDeviceCommand((document) => renameDeviceCommand(document, activeDevice.id, deviceName));
  }

  function deleteSelectedDevice() {
    const connections = currentProject.connections.filter((connection) =>
      connection.endpointA.deviceId === activeDevice.id || connection.endpointB.deviceId === activeDevice.id,
    );
    const message = connections.length > 0
      ? `Delete ${activeDevice.name} and its ${connections.length} connected cable(s)?`
      : `Delete ${activeDevice.name}?`;
    if (!window.confirm(message)) {
      return;
    }
    if (runDeviceCommand((document) => deleteDeviceCommand(document, activeDevice.id, true))) {
      onClose();
    }
  }

  function toggleDevicePower() {
    runDeviceCommand((document) =>
      setDevicePowerCommand(document, activeDevice.id, !activeDevice.hardware.poweredOn),
    );
  }

  function handleSlotSelection(slot: HardwareSlot, installedModule: InstalledHardwareModule | null) {
    setErrorMessage(null);
    if (!hardwareChangesEnabled) {
      setErrorMessage("Power off the device before changing installed hardware.");
      return;
    }
    if (!installedModule) {
      setSelectedSlotId(slot.id);
      return;
    }
    if (runDeviceCommand((document) =>
      removeModuleCommand(document, activeDevice.id, installedModule.id),
    )) {
      setSelectedInterfaceId(null);
    }
  }

  function installSelectedModule(moduleModelId: string, slotId = selectedSlot?.id) {
    if (!slotId) {
      setErrorMessage("Choose an expansion slot before installing a module.");
      return;
    }
    if (runDeviceCommand((document) =>
      installModuleCommand(document, activeDevice.id, slotId, moduleModelId),
    )) {
      setSelectedSlotId(null);
      setSelectedInterfaceId(null);
    }
  }

  function removeDraggedModule(moduleInstanceId: string) {
    if (runDeviceCommand((document) =>
      removeModuleCommand(document, activeDevice.id, moduleInstanceId),
    )) {
      setSelectedInterfaceId(null);
    }
  }

  return (
    <div
      className="device-window-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        className="device-window"
        role="dialog"
        aria-modal="true"
        aria-labelledby="device-window-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="device-window-header">
          <div>
            <div className="eyebrow">DEVICE DETAILS</div>
            <h2 id="device-window-title">{activeDevice.name}</h2>
            <p>{model.name} · {activeDevice.hardware.chassisModelId}</p>
          </div>
          <button className="icon-button" aria-label="Close device details" onClick={onClose}>
            <X size={17} />
          </button>
        </header>

        <nav className="device-window-tabs" role="tablist" aria-label="Device details sections">
          <button
            type="button"
            role="tab"
            id="device-tab-physical"
            aria-selected={activeTab === "physical"}
            aria-controls="device-panel-physical"
            onClick={() => setActiveTab("physical")}
          >
            Physical
          </button>
          <button
            type="button"
            role="tab"
            id="device-tab-config"
            aria-selected={activeTab === "config"}
            aria-controls="device-panel-config"
            onClick={() => setActiveTab("config")}
          >
            Config
          </button>
          <button
            type="button"
            role="tab"
            id="device-tab-interfaces"
            aria-selected={activeTab === "interfaces"}
            aria-controls="device-panel-interfaces"
            onClick={() => setActiveTab("interfaces")}
          >
            Interface Details
          </button>
        </nav>

        <div className="device-window-content">
          {activeTab === "physical" && (
            <div
              id="device-panel-physical"
              role="tabpanel"
              aria-labelledby="device-tab-physical"
              className="device-window-tab-panel"
            >
              <section className="device-window-section">
                <h3>Device information</h3>
                <div className="device-window-info-grid">
                  <span>Device name</span>
                  <div className="device-window-name-control">
                    <input
                      className="text-input"
                      aria-label="Device name"
                      value={deviceName}
                      maxLength={80}
                      onChange={(event) => setDeviceName(event.currentTarget.value)}
                      onBlur={renameSelectedDevice}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.currentTarget.blur();
                        }
                      }}
                    />
                  </div>
                  <span>Chassis</span>
                  <strong>{activeDevice.hardware.chassisModelId}</strong>
                  <span>Capabilities</span>
                  <strong>{model.capabilities.join(", ")}</strong>
                </div>
              </section>

              <section className="device-window-power">
                <div>
                  <div className="eyebrow">POWER</div>
                  <strong id="device-power-state">
                    {activeDevice.hardware.poweredOn ? "On" : "Off"}
                  </strong>
                  <p>
                    {hardwareChangesEnabled
                      ? "Hardware changes are enabled while the device is off."
                      : "Power off the device before installing or removing hardware."}
                  </p>
                </div>
                <div className="device-power-controls">
                  <span
                      className={`device-power-indicator ${activeDevice.hardware.poweredOn ? "is-lit" : "is-unlit"}`}
                      role="img"
                      aria-label={`${activeDevice.name} power LED ${activeDevice.hardware.poweredOn ? "on" : "off"}`}
                      title={`Power LED ${activeDevice.hardware.poweredOn ? "on" : "off"}`}
                  >
                      <span className="device-power-indicator-lens" aria-hidden="true" />
                      <span className="device-power-indicator-label" aria-hidden="true">PWR</span>
                  </span>
                  <button
                      type="button"
                      role="switch"
                      className={`device-power-rocker ${activeDevice.hardware.poweredOn ? "is-on" : "is-off"}`}
                      aria-label={`${activeDevice.name} power switch`}
                      aria-checked={activeDevice.hardware.poweredOn}
                      aria-describedby="device-power-state"
                      onClick={toggleDevicePower}
                  >
                      <span className="device-power-rocker-mark device-power-rocker-mark-off" aria-hidden="true">
                        OFF
                      </span>
                      <span className="device-power-rocker-mark device-power-rocker-mark-on" aria-hidden="true">
                        ON
                      </span>
                      <span className="device-power-rocker-well" aria-hidden="true">
                        <span className="device-power-rocker-actuator">
                          <span className="device-power-rocker-symbol">
                            {activeDevice.hardware.poweredOn ? "I" : "O"}
                          </span>
                        </span>
                      </span>
                  </button>
                </div>
              </section>

              <section className="device-window-section">
                <div className="device-window-section-heading">
                  <h3>Physical</h3>
                  <span>{activeDevice.ports.length} physical ports</span>
                </div>
                <DeviceHardwareView
                  device={activeDevice}
                  selectedInterfaceId={selectedInterfaceId}
                  connectedInterfaceIds={connectedInterfaceIds}
                  hardwareChangesEnabled={hardwareChangesEnabled}
                  onSelectInterface={(interfaceId) => {
                    setSelectedInterfaceId(interfaceId);
                    setActiveTab("interfaces");
                  }}
                  onSelectSlot={handleSlotSelection}
                  onDropModule={(slotId, moduleModelId) => installSelectedModule(moduleModelId, slotId)}
                />
              </section>

              {activeDevice.hardware.modules.length > 0 && (
                <section
                  className="hardware-module-removal-target"
                  aria-label="Module removal drop target"
                  onDragOver={(event) => {
                    if (hardwareChangesEnabled) {
                      event.preventDefault();
                      event.dataTransfer.dropEffect = "move";
                    }
                  }}
                  onDrop={(event) => {
                    if (!hardwareChangesEnabled) {
                      return;
                    }
                    event.preventDefault();
                    const moduleInstanceId = event.dataTransfer.getData("application/x-netlab-module-instance") ||
                      event.dataTransfer.getData("text/plain");
                    if (moduleInstanceId) {
                      removeDraggedModule(moduleInstanceId);
                    }
                  }}
                >
                  Drag an installed module here to remove it. You can also select its slot and use Remove.
                </section>
              )}

              {selectedSlot && (
                <section
                  className="hardware-module-picker"
                  aria-label={`Available modules for ${selectedSlot.label}`}
                  aria-live="polite"
                >
                  <header className="hardware-module-picker-header">
                    <div>
                      <div className="eyebrow">HARDWARE EXPANSION</div>
                      <h3>Choose hardware for {selectedSlot.label}</h3>
                      <p>Drag compatible hardware to its slot or select a card to install.</p>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label="Close module selection"
                      onClick={() => setSelectedSlotId(null)}
                    >
                      <X size={16} />
                    </button>
                  </header>
                  {availableModules.length > 0 ? (
                    <div className="hardware-module-card-grid">
                      {availableModules.map((module) => {
                        const connectorTypes = [...new Set(module.ports.map((port) =>
                          `${port.connector.toUpperCase()} ${port.medium}${port.fiberMode ? ` ${port.fiberMode}` : ""}`,
                        ))].join(" + ");
                        const speeds = [...new Set(module.ports.flatMap((port) =>
                          port.speedMbps === undefined ? [] : [port.speedMbps],
                        ))];
                        const speedLabel = speeds.map((speed) => speed >= 1000
                          ? `${speed / 1000} Gbps`
                          : `${speed} Mbps`).join(" / ");
                        return (
                          <button
                            type="button"
                            className="hardware-module-card"
                            key={module.modelId}
                            aria-label={`Install ${module.name} in ${selectedSlot.label}`}
                            disabled={!hardwareChangesEnabled}
                            draggable={hardwareChangesEnabled}
                            onDragStart={(event) => {
                              event.dataTransfer.setData("application/x-netlab-module", module.modelId);
                              event.dataTransfer.setData("text/plain", module.modelId);
                              event.dataTransfer.effectAllowed = "copy";
                            }}
                            onClick={() => installSelectedModule(module.modelId)}
                          >
                            <HardwareModuleThumbnail module={module} />
                            <strong>{module.name}</strong>
                            <span className="hardware-module-card-type">{connectorTypes}</span>
                            <span className="hardware-module-card-speed">{speedLabel}</span>
                            <small>{module.description}</small>
                            <span className="hardware-module-card-action">
                              Install {module.componentType === "nic" ? "NIC" : "transceiver"} in {selectedSlot.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="device-window-empty">No compatible modules are available for this slot.</p>
                  )}
                </section>
              )}
            </div>
          )}

          {activeTab === "config" && (
            <div
              id="device-panel-config"
              role="tabpanel"
              aria-labelledby="device-tab-config"
              className="device-window-tab-panel"
            >
              <section className="device-window-section">
                <h3>Network Configuration</h3>
                {configurableInterfaces.length > 1 && (
                  <label className="device-window-config-interface">
                    <span>Interface</span>
                    <select
                      className="text-input"
                      aria-label="Interface for network configuration"
                      value={selectedConfigInterface?.id ?? ""}
                      onChange={(event) => setSelectedConfigInterfaceId(event.currentTarget.value)}
                    >
                      {configurableInterfaces.map((networkInterface) => (
                        <option key={networkInterface.id} value={networkInterface.id}>
                          {networkInterface.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {selectedConfigInterface ? (
                  <InterfaceIpv4Editor
                    deviceId={activeDevice.id}
                    networkInterface={selectedConfigInterface}
                  />
                ) : (
                  <p className="device-window-empty">This device has no configurable Ethernet interfaces.</p>
                )}
              </section>
            </div>
          )}

          {activeTab === "interfaces" && (
            <div
              id="device-panel-interfaces"
              role="tabpanel"
              aria-labelledby="device-tab-interfaces"
              className="device-window-tab-panel"
            >
              <section className="device-window-section">
                <div className="device-window-section-heading">
                  <h3>Interfaces</h3>
                  <span>{activeDevice.interfaces.length}</span>
                </div>
                <div className="device-window-interfaces">
                  {activeDevice.interfaces.map((networkInterface) => {
                    const port = activeDevice.ports.find((candidate) => candidate.id === networkInterface.physicalPortId);
                    const interfaceState = physicalNetwork.interfaces.get(networkInterface.id);
                    const module = networkInterface.moduleInstanceId
                      ? activeDevice.hardware.modules.find((candidate) => candidate.id === networkInterface.moduleInstanceId)
                      : null;
                    const slot = module
                      ? activeDevice.hardware.slots.find((candidate) => candidate.id === module.slotId)
                      : null;
                    const ipv4 = networkInterface.ipv4Mode === "dhcp"
                      ? networkInterface.ipv4
                        ? `DHCP · ${networkInterface.ipv4.address}/${networkInterface.ipv4.prefixLength}`
                        : "DHCP · No lease"
                      : networkInterface.ipv4
                      ? `${networkInterface.ipv4.address}/${networkInterface.ipv4.prefixLength}`
                      : "Not configured";
                    const physicalLinkLabel = interfaceState?.physicalLink === "connected"
                      ? "Connected"
                      : interfaceState?.physicalLink === "failed"
                        ? "Failed"
                        : interfaceState?.physicalLink === "negotiating"
                          ? "Negotiating"
                          : interfaceState?.physicalLink === "unknown"
                            ? "Unknown"
                            : "Disconnected";
                    return (
                      <article
                        className={`device-window-interface ${selectedInterfaceId === networkInterface.id ? "is-selected" : ""}`}
                        key={networkInterface.id}
                        aria-current={selectedInterfaceId === networkInterface.id ? "true" : undefined}
                        data-testid={`interface-details-${networkInterface.id}`}
                      >
                        <div className="device-window-interface-heading">
                          <strong>{networkInterface.name}</strong>
                          <span className={interfaceState?.physicalLink === "connected" ? "is-connected" : ""}>
                            {physicalLinkLabel}
                          </span>
                        </div>
                        <dl>
                          <div><dt>Physical port</dt><dd>{port?.label ?? "Missing port"}</dd></div>
                          <div><dt>Hardware origin</dt><dd>{module && slot
                            ? `${slot.label} · ${getHardwareModule(module.modelId).name}`
                            : "Built-in chassis hardware"}</dd></div>
                          <div><dt>Interface type</dt><dd>{networkInterface.interfaceType}</dd></div>
                          <div><dt>Media</dt><dd>{port
                            ? `${port.connector.toUpperCase()} · ${port.medium}${port.fiberMode ? ` · ${port.fiberMode}` : ""}${port.fiberStandards?.length ? ` · ${port.fiberStandards.join("/")}` : ""}${port.wavelengthNm ? ` · ${port.wavelengthNm} nm` : ""}`
                            : "Unknown"}</dd></div>
                          <div><dt>Speed</dt><dd>{port?.speedMbps ? `${port.speedMbps} Mbps` : "Not specified"}</dd></div>
                          <div><dt>MAC address</dt><dd className="device-window-mac">{networkInterface.macAddress ?? "Not applicable"}</dd></div>
                          <div>
                            <dt>Administrative state</dt>
                            <dd>
                              <button
                                type="button"
                                className="button button-quiet"
                                role="switch"
                                aria-label={`${networkInterface.name} administrative state`}
                                aria-checked={networkInterface.adminEnabled}
                                onClick={() => runDeviceCommand((document) =>
                                  setInterfaceAdminStateCommand(
                                    document,
                                    activeDevice.id,
                                    networkInterface.id,
                                    !networkInterface.adminEnabled,
                                  ),
                                )}
                              >
                                {networkInterface.adminEnabled ? "Enabled" : "Disabled"}
                              </button>
                            </dd>
                          </div>
                          <div><dt>Availability</dt><dd>{interfaceState?.availability ?? "Unknown"}</dd></div>
                          <div><dt>Operational state</dt><dd>{interfaceState?.operational ?? "Unknown"}</dd></div>
                          <div><dt>Physical link</dt><dd>{physicalLinkLabel}</dd></div>
                          <div><dt>IPv4</dt><dd>{ipv4}</dd></div>
                          {networkInterface.ipv4?.defaultGateway && (
                            <div><dt>Default gateway</dt><dd>{networkInterface.ipv4.defaultGateway}</dd></div>
                          )}
                          {networkInterface.ipv4?.dnsServer && (
                            <div><dt>DNS server</dt><dd>{networkInterface.ipv4.dnsServer}</dd></div>
                          )}
                        </dl>
                      </article>
                    );
                  })}
                </div>
              </section>
            </div>
          )}

          {errorMessage && <p className="topology-action-error" role="alert">{errorMessage}</p>}
        </div>

        <footer className="device-window-footer">
          <button className="button button-danger-quiet" onClick={deleteSelectedDevice}>Delete device</button>
          <button className="button button-quiet" onClick={onClose}>Close</button>
        </footer>
      </section>
    </div>
  );
}
