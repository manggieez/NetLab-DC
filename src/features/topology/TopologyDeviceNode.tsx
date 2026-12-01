import { Fragment, type CSSProperties } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  AudioLines,
  Monitor,
  Network,
  Phone,
  PlugZap,
  Router,
  Server,
  Terminal,
  type LucideIcon,
} from "lucide-react";
import { getDeviceStatusGuidance } from "../../domain/network/cableStatus";
import { getDeviceModel } from "../../domain/network/deviceCatalog";
import type { NetworkDeviceKind } from "../../domain/project/types";
import type { TopologyNode } from "./topologyProjection";

const deviceIcons: Record<NetworkDeviceKind, LucideIcon> = {
  router: Router,
  "ethernet-switch": Network,
  pc: Monitor,
  server: Server,
  "analog-phone": Phone,
  "telephone-socket": PlugZap,
  "voice-gateway": AudioLines,
  "console-terminal": Terminal,
  "cable-modem": Router,
  "coax-outlet": PlugZap,
};
const hiddenHandleStyle: CSSProperties = {
  top: "50%",
  width: 1,
  height: 1,
  opacity: 0,
  pointerEvents: "none",
  border: 0,
  background: "transparent",
};

export function TopologyDeviceNode({ data, selected }: NodeProps<TopologyNode>) {
  const { device, status } = data;
  const model = getDeviceModel(device.modelId);
  const DeviceIcon = deviceIcons[device.kind];
  const statusLabel = status.health === "down"
    ? "Down"
    : status.health === "healthy"
      ? "Healthy"
      : status.health === "warning"
        ? "Warning"
        : "Unknown";
  const statusSymbol = status.health === "down"
    ? "×"
    : status.health === "healthy"
      ? "✓"
      : status.health === "warning"
        ? "!"
        : "?";
  const connectionSummary = status.connectionCount === 0
    ? "No connections"
    : `${status.healthyCount} Healthy, ${status.warningCount} Warning, ${status.downCount} Down`;
  const tooltip = [
    `${device.name} (${model.name})`,
    `Status: ${statusLabel}`,
    `Connections: ${connectionSummary}`,
    `Suggested check: ${getDeviceStatusGuidance(status)}`,
  ].join("\n");

  return (
    <article
      className={`topology-device-node ${selected ? "is-selected" : ""}`}
      data-device-kind={device.kind}
      data-testid={`topology-device-${device.id}`}
      title={tooltip}
      role="group"
      aria-label={tooltip}
      tabIndex={0}
    >
      <div className="topology-device-symbol" aria-hidden="true">
        <DeviceIcon size={28} strokeWidth={1.7} />
      </div>
      <span
        className={`topology-device-health-indicator topology-device-health-${status.health}`}
        aria-hidden="true"
      >
        {statusSymbol}
      </span>
      <strong className="topology-device-name">{device.name}</strong>
      <span className="topology-device-model">{model.name}</span>
      <div className="topology-hidden-connection-handles" aria-hidden="true">
        {device.interfaces.map((networkInterface) => (
          <Fragment key={networkInterface.id}>
            <Handle
              type="target"
              position={Position.Left}
              id={`target-${networkInterface.id}`}
              className="topology-port-handle"
              style={hiddenHandleStyle}
            />
            <Handle
              type="source"
              position={Position.Right}
              id={`source-${networkInterface.id}`}
              className="topology-port-handle"
              style={hiddenHandleStyle}
            />
          </Fragment>
        ))}
      </div>
    </article>
  );
}
