import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  type EdgeProps,
} from "@xyflow/react";
import {
  CABLE_HEALTH_COLORS,
  getCableStatusGuidance,
  type CableHealth,
} from "../../domain/network/cableStatus";
import { getCableDefinition } from "../../domain/network/cableCatalog";
import type { SimulationTransmission } from "../../domain/simulation/types";
import type { TopologyEdge } from "./topologyProjection";

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

function getMotionPreference(): boolean {
  if (typeof document === "undefined" || document.visibilityState === "hidden") {
    return false;
  }
  return !window.matchMedia?.(reducedMotionQuery).matches;
}

function subscribeToMotionPreference(onChange: () => void): () => void {
  const mediaQuery = window.matchMedia?.(reducedMotionQuery);
  mediaQuery?.addEventListener("change", onChange);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    mediaQuery?.removeEventListener("change", onChange);
    document.removeEventListener("visibilitychange", onChange);
  };
}

export function useCableMotionAllowed(): boolean {
  return useSyncExternalStore(
    subscribeToMotionPreference,
    getMotionPreference,
    () => false,
  );
}

function statusSymbol(health: CableHealth): string {
  switch (health) {
    case "down":
      return "×";
    case "warning":
      return "!";
    case "healthy":
      return "✓";
  }
}

interface Point {
  x: number;
  y: number;
}

function TransmissionDots({
  transmissions,
  points,
  color,
}: {
  transmissions: readonly SimulationTransmission[];
  points: ReadonlyMap<string, Point>;
  color: string;
}) {
  return (
    <g className="topology-traffic-flow" aria-hidden="true">
      {transmissions.map((transmission) => {
        const point = points.get(transmission.id);
        return point ? (
          <circle
            key={transmission.id}
            cx={point.x}
            cy={point.y}
            r="4"
            fill={color}
            stroke="#edf4f6"
            strokeWidth="1"
            className="topology-traffic-dot"
            data-testid={`simulation-transmission-${transmission.id}`}
          >
            <title>{transmission.packetKind}{transmission.pingId ? ` · ${transmission.pingId}` : ""}</title>
          </circle>
        ) : null;
      })}
    </g>
  );
}

export function TopologyConnectionEdge(props: EdgeProps<TopologyEdge>) {
  const {
    id,
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    markerEnd,
    markerStart,
    selected,
    data,
    style,
  } = props;
  const activeTransmissions = data?.activeTransmissions ?? [];
  const pathRef = useRef<SVGPathElement>(null);
  const [transmissionPoints, setTransmissionPoints] = useState<ReadonlyMap<string, Point>>(new Map());
  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
  });
  useLayoutEffect(() => {
    const points = new Map<string, Point>();
    const geometry = pathRef.current;
    const length = geometry && typeof geometry.getTotalLength === "function"
      ? geometry.getTotalLength()
      : 0;
    for (const transmission of activeTransmissions) {
      let progress = data?.motionAllowed ? transmission.progress : 0.5;
      if (data && transmission.fromInterfaceId !== data.connection.endpointA.interfaceId) {
        progress = 1 - progress;
      }
      const point = geometry &&
        length > 0 &&
        typeof geometry.getPointAtLength === "function"
        ? geometry.getPointAtLength(length * Math.min(1, Math.max(0, progress)))
        : {
            x: sourceX + (targetX - sourceX) * progress,
            y: sourceY + (targetY - sourceY) * progress,
          };
      points.set(transmission.id, { x: point.x, y: point.y });
    }
    setTransmissionPoints(points);
  }, [activeTransmissions, data, path, sourceX, sourceY, targetX, targetY]);

  if (!data) {
    return null;
  }
  const color = CABLE_HEALTH_COLORS[data.status.health];
  const cable = getCableDefinition(data.connection.cableTypeId);
  const healthLabel = data.status.health === "healthy"
    ? "Healthy"
    : data.status.health === "down"
      ? "Down"
      : "Warning";
  const source = `${data.status.endpointA.device?.name ?? "Source endpoint"} (${data.status.endpointA.networkInterface?.name ?? "Interface"})`;
  const destination = `${data.status.endpointB.device?.name ?? "Destination endpoint"} (${data.status.endpointB.networkInterface?.name ?? "Interface"})`;
  const traffic = activeTransmissions.length > 0
    ? `${activeTransmissions.length} simulation frame(s) currently transmitting: ${activeTransmissions.map((transmission) => transmission.packetKind).join(", ")}.`
    : null;
  const tooltipText = [
    `${cable.name} · ${cable.medium}`,
    `${source} → ${destination}`,
    `Status: ${healthLabel}`,
    `Suggested check: ${getCableStatusGuidance(data.status)}`,
    traffic,
  ].filter(Boolean).join("\n");

  return (
    <>
      <g>
        <title>{tooltipText}</title>
        <path ref={pathRef} d={path} fill="none" stroke="none" aria-hidden="true" />
        <BaseEdge
          id={id}
          path={path}
          markerEnd={markerEnd}
          markerStart={markerStart}
          style={{
            ...style,
            stroke: color,
            strokeWidth: selected ? 3 : 2,
          }}
          aria-label={tooltipText}
        />
      </g>
      <TransmissionDots
        transmissions={data.status.health === "down" ? [] : activeTransmissions}
        points={transmissionPoints}
        color={color}
      />
      <EdgeLabelRenderer>
        <div
          className={`topology-edge-status topology-edge-status-${data.status.health}`}
          style={{ transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)` }}
          role="img"
          aria-label={tooltipText}
          title={tooltipText}
          data-testid={`cable-status-${id}`}
        >
          <span aria-hidden="true">{statusSymbol(data.status.health)}</span>
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
