import type { Edge, Node } from "@xyflow/react";
import type { NetworkConnection, NetworkDevice, ProjectDocument } from "../../domain/project/types";
import { getCableDefinition } from "../../domain/network/cableCatalog";
import {
  evaluateCableStatuses,
  evaluateDeviceStatuses,
  type CableRuntimeTelemetry,
  type CableStatus,
  type DeviceConnectionSummary,
} from "../../domain/network/cableStatus";
import type { PhysicalNetworkSnapshot } from "../../domain/network/physicalNetworkEngine";
import type { SimulationTransmission } from "../../domain/simulation/types";

export interface TopologyNodeData extends Record<string, unknown> {
  device: NetworkDevice;
  status: DeviceConnectionSummary;
}

export type TopologyNode = Node<TopologyNodeData, "networkDevice">;

export interface TopologyEdgeData extends Record<string, unknown> {
  connection: NetworkConnection;
  status: CableStatus;
  motionAllowed: boolean;
  activeTransmissions: readonly SimulationTransmission[];
}

export type TopologyEdge = Edge<TopologyEdgeData, "statusConnection">;

export function projectTopologyNodes(
  project: ProjectDocument,
  runtimeByConnection: Readonly<Record<string, CableRuntimeTelemetry>> = {},
  physicalNetwork?: PhysicalNetworkSnapshot,
): TopologyNode[] {
  const statuses = evaluateDeviceStatuses(project, runtimeByConnection, physicalNetwork);
  return project.devices.map((device, index) => ({
    id: device.id,
    type: "networkDevice",
    position: project.presentation.devicePositions[device.id] ?? {
      x: 120 + (index % 4) * 260,
      y: 120 + Math.floor(index / 4) * 180,
    },
    data: { device, status: statuses.get(device.id)! },
  }));
}

export function projectTopologyEdges(
  project: ProjectDocument,
  selectedConnectionIds: ReadonlySet<string> = new Set(),
  runtimeByConnection: Readonly<Record<string, CableRuntimeTelemetry>> = {},
  motionAllowed = true,
  physicalNetwork?: PhysicalNetworkSnapshot,
  activeTransmissions: readonly SimulationTransmission[] = [],
): TopologyEdge[] {
  const statuses = evaluateCableStatuses(project, runtimeByConnection, physicalNetwork);
  return project.connections.map((connection) => {
    const cable = getCableDefinition(connection.cableTypeId);
    const selected = selectedConnectionIds.has(connection.id);
    const dash = cable.category === "fiber-optic" || cable.category === "other"
      ? "6 4"
      : cable.category === "console" || cable.category === "telephone"
        ? "3 4"
        : cable.category === "serial" || cable.category === "coaxial"
          ? "2 4"
          : undefined;
    return {
      id: connection.id,
      source: connection.endpointA.deviceId,
      sourceHandle: `source-${connection.endpointA.interfaceId}`,
      target: connection.endpointB.deviceId,
      targetHandle: `target-${connection.endpointB.interfaceId}`,
      type: "statusConnection",
      data: {
        connection,
        status: statuses.get(connection.id)!,
        motionAllowed,
        activeTransmissions: activeTransmissions.filter((transmission) =>
          transmission.connectionId === connection.id,
        ),
      },
      selected,
      style: {
        stroke: "#e5aa54",
        strokeWidth: selected ? 3 : 2,
        ...(dash ? { strokeDasharray: dash } : {}),
      },
    };
  });
}
