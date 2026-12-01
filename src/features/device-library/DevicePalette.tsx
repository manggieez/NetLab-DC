import { useMemo, useState } from "react";
import {
  deviceModelCatalog,
  getHardwareModule,
  type DeviceCategory,
} from "../../domain/network/deviceCatalog";
import { getDeviceIcon } from "./deviceIconRegistry";

const dragType = "application/x-netlab-device-model";
const categories: DeviceCategory[] = [
  "Routers",
  "Switches",
  "End Devices",
  "Telephony",
  "Infrastructure",
];

export function DevicePalette({
  activeModelId,
  onSelectModel,
}: {
  activeModelId: string | null;
  onSelectModel: (modelId: string | null) => void;
}) {
  const [search, setSearch] = useState("");
  const matchingModels = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return deviceModelCatalog.filter((model) =>
      !query ||
      model.name.toLocaleLowerCase().includes(query) ||
      model.modelId.toLocaleLowerCase().includes(query) ||
      model.capabilities.some((capability) => capability.toLocaleLowerCase().includes(query)),
    );
  }, [search]);

  function startDragging(event: React.DragEvent<HTMLButtonElement>, modelId: string) {
    event.dataTransfer.setData(dragType, modelId);
    event.dataTransfer.effectAllowed = "copy";
    onSelectModel(null);
  }

  return (
    <aside className="topology-palette" aria-label="Device palette">
      <div className="eyebrow">DEVICE LIBRARY</div>
      <label className="topology-palette-search">
        <span className="visually-hidden">Search device models</span>
        <input
          className="text-input"
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
          placeholder="Search devices"
        />
      </label>
      {categories.map((category) => {
        const models = matchingModels.filter((model) => model.category === category);
        if (models.length === 0) {
          return null;
        }
        return (
          <section className="topology-palette-section" key={category}>
            <h2>{category}</h2>
            {models.map((model) => {
              const DeviceIcon = getDeviceIcon(model.modelId);
              const defaultInterfaceCount = model.defaultPorts.length +
                model.defaultModules.reduce((count, item) =>
                  count + getHardwareModule(item.modelId).ports.length, 0);
              const slotSummary = [...new Set(model.expansionSlots.map((slot) => slot.slotType))]
                .map((slotType) => {
                  const count = model.expansionSlots.filter((slot) => slot.slotType === slotType).length;
                  const label = slotType === "nic"
                    ? "NIC"
                    : slotType === "sfp-plus"
                      ? "SFP+"
                      : slotType === "sfp28"
                        ? "SFP28"
                        : slotType === "qsfp"
                          ? "QSFP"
                          : "SFP";
                  return `${count} ${label} slot(s)`;
                }).join(" · ");
              return (
                <button
                  className={`topology-palette-item ${activeModelId === model.modelId ? "is-active" : ""}`}
                  key={model.modelId}
                  draggable
                  onDragStart={(event) => startDragging(event, model.modelId)}
                  onClick={() => onSelectModel(activeModelId === model.modelId ? null : model.modelId)}
                  aria-pressed={activeModelId === model.modelId}
                  title="Click to place, or drag onto the canvas"
                >
                  <span className="topology-palette-device-icon" aria-hidden="true">
                    <DeviceIcon size={16} strokeWidth={1.7} />
                  </span>
                  <span>
                    <strong>{model.name}</strong>
                    <small>
                      {defaultInterfaceCount > 0 ? `${defaultInterfaceCount} default interface(s) · ` : ""}
                      {slotSummary}
                    </small>
                  </span>
                </button>
              );
            })}
          </section>
        );
      })}
      {matchingModels.length === 0 && (
        <p className="topology-palette-empty">No device models match this search.</p>
      )}
      <p className="topology-palette-help">
        Select a model, then click the canvas, or drag it to the desired position.
      </p>
    </aside>
  );
}

export const deviceModelDragType = dragType;
