import type { NetworkConnection, NetworkDevice, NetworkInterface, NetworkPort, ProjectDocument } from "../project/types";
import { getCableDefinition, getCableIncompatibility } from "./cableCatalog";
import {
  evaluatePhysicalNetwork,
  type PhysicalConnectionState,
  type NetworkInterfaceState,
  type PhysicalNetworkSnapshot,
} from "./physicalNetworkEngine";

export type CableHealth = "down" | "warning" | "healthy";
export type ObservedState = "up" | "down" | "unknown" | "not-applicable";
export type ConfigurationState = "complete" | "incomplete" | "unknown" | "not-applicable";
export type ReachabilityState = "reachable" | "unreachable" | "unknown" | "not-applicable";

export interface CableTrafficTelemetry {
  source: "simulation" | "measured";
  aToBPacketsPerSecond: number;
  bToAPacketsPerSecond: number;
  aToBPackets?: number;
  bToAPackets?: number;
  linkSpeedMbps?: number;
  utilizationPercent?: number;
  paused?: boolean;
}

export interface CableRuntimeTelemetry {
  configuration?: ConfigurationState;
  reachability?: ReachabilityState;
  uplink?: ObservedState;
  downlink?: ObservedState;
  traffic?: CableTrafficTelemetry;
}

export interface CableEndpointStatus {
  device: NetworkDevice | null;
  networkInterface: NetworkInterface | null;
  port: NetworkPort | null;
  mappingValid: boolean;
  poweredOn: boolean | null;
  administrative: ObservedState;
  operational: ObservedState;
}

export interface CableStatus {
  health: CableHealth;
  connectionPresent: boolean;
  compatibilityIssue: string | null;
  physicalLink: ObservedState;
  administrative: ObservedState;
  operational: ObservedState;
  configuration: ConfigurationState;
  reachability: ReachabilityState;
  uplink: ObservedState;
  downlink: ObservedState;
  endpointA: CableEndpointStatus;
  endpointB: CableEndpointStatus;
  traffic: CableTrafficTelemetry | null;
  reasons: string[];
}

export interface DeviceConnectionSummary {
  health: CableHealth | "unknown";
  poweredOn: boolean;
  connectionCount: number;
  healthyCount: number;
  warningCount: number;
  downCount: number;
  diagnosticSummary: string;
}

export const CABLE_HEALTH_COLORS: Record<CableHealth, string> = {
  down: "#ed6969",
  warning: "#e5aa54",
  healthy: "#62ca91",
};

export function getCableDiagnosticSummary(status: CableStatus): string {
  if (!status.connectionPresent) {
    return "A device, interface, or physical port referenced by this cable is missing.";
  }

  for (const endpoint of [status.endpointA, status.endpointB]) {
    if (endpoint.poweredOn === false) {
      return `${endpoint.device?.name ?? "An endpoint device"} is powered off.`;
    }
    if (endpoint.administrative === "down") {
      return `${endpoint.device?.name ?? "An endpoint"} ${endpoint.networkInterface?.name ?? "interface"} is administratively disabled.`;
    }
  }
  if (status.compatibilityIssue) {
    return status.compatibilityIssue;
  }
  if (status.physicalLink === "down") {
    return "The physical link is down.";
  }
  if (status.operational === "down") {
    return "The operational link is down.";
  }
  if (status.uplink === "down") {
    return "The required uplink is unavailable.";
  }
  if (status.downlink === "down") {
    return "The required downlink is unavailable.";
  }
  if (status.configuration === "incomplete") {
    return "Network configuration is incomplete.";
  }
  if (status.reachability === "unreachable") {
    return "The intended network destination is unreachable.";
  }
  if (status.health === "healthy") {
    return "Both interfaces are operational and the intended destination is reachable.";
  }
  if (status.physicalLink === "unknown" || status.operational === "unknown") {
    return "Live link state is not available, so connectivity cannot be verified.";
  }
  if (status.configuration === "unknown") {
    return "Network configuration status is not available.";
  }
  if (status.reachability === "unknown") {
    return "Network reachability has not been verified by a simulation.";
  }
  return status.reasons[0] ?? "Connection health could not be determined.";
}

export function getCableStatusGuidance(status: CableStatus): string {
  if (status.health === "down") {
    return "Connection unavailable. Inspect the cable, both endpoint interfaces, and device operational states.";
  }
  if (status.health === "warning") {
    return "Connection needs review. Check endpoint operation, relevant configuration, and intended connectivity.";
  }
  return "Connection is healthy. Both endpoints and the intended destination are verified.";
}

export function getDeviceStatusGuidance(
  status: Pick<DeviceConnectionSummary, "health" | "connectionCount">,
): string {
  if (status.health === "down") {
    return "Inspect this device and its connected interfaces to find what needs attention.";
  }
  if (status.health === "warning") {
    return "Review this device's connected interfaces and their network settings.";
  }
  if (status.connectionCount === 0) {
    return "No connections are configured.";
  }
  return "Connected links are healthy.";
}

interface ProjectIndexes {
  devices: Map<string, NetworkDevice>;
  interfacesByDevice: Map<string, Map<string, NetworkInterface>>;
  portsByDevice: Map<string, Map<string, NetworkPort>>;
}

function createProjectIndexes(project: ProjectDocument): ProjectIndexes {
  return {
    devices: new Map(project.devices.map((device) => [device.id, device])),
    interfacesByDevice: new Map(project.devices.map((device) => [
      device.id,
      new Map(device.interfaces.map((networkInterface) => [networkInterface.id, networkInterface])),
    ])),
    portsByDevice: new Map(project.devices.map((device) => [
      device.id,
      new Map(device.ports.map((port) => [port.id, port])),
    ])),
  };
}

function resolveEndpoint(
  indexes: ProjectIndexes,
  endpoint: NetworkConnection["endpointA"],
  physicalState: NetworkInterfaceState | undefined,
): CableEndpointStatus {
  const device = indexes.devices.get(endpoint.deviceId) ?? null;
  const networkInterface = indexes.interfacesByDevice.get(endpoint.deviceId)?.get(endpoint.interfaceId) ?? null;
  const port = networkInterface
    ? indexes.portsByDevice.get(endpoint.deviceId)?.get(networkInterface.physicalPortId) ?? null
    : null;
  const endpointExists = device !== null &&
    networkInterface !== null &&
    port !== null &&
    physicalState?.availability === "available";
  const poweredOn = device?.hardware.poweredOn ?? null;
  const administrative: ObservedState = !networkInterface
    ? "unknown"
    : networkInterface.adminEnabled ? "up" : "down";
  const operational: ObservedState = !device || !networkInterface || poweredOn === null || !physicalState
    ? "unknown"
    : physicalState.operational;
  return {
    device,
    networkInterface,
    port,
    mappingValid: endpointExists,
    poweredOn,
    administrative,
    operational,
  };
}

function combineStates(states: ObservedState[]): ObservedState {
  if (states.includes("down")) {
    return "down";
  }
  if (states.every((state) => state === "not-applicable")) {
    return "not-applicable";
  }
  if (states.every((state) => state === "up" || state === "not-applicable")) {
    return "up";
  }
  return "unknown";
}

function observedPhysicalLink(
  state: PhysicalConnectionState,
): ObservedState {
  switch (state.physicalLinkState) {
    case "connected":
      return "up";
    case "disconnected":
    case "failed":
      return "down";
    case "negotiating":
    case "unknown":
      return "unknown";
  }
}

export function evaluateCableStatus(
  project: ProjectDocument,
  connection: NetworkConnection,
  runtime?: CableRuntimeTelemetry,
  physicalNetwork?: PhysicalNetworkSnapshot,
): CableStatus {
  return evaluateCableStatusWithIndexes(
    createProjectIndexes(project),
    connection,
    runtime,
    physicalNetwork ?? evaluatePhysicalNetwork(project),
  );
}

function evaluateCableStatusWithIndexes(
  indexes: ProjectIndexes,
  connection: NetworkConnection,
  runtime: CableRuntimeTelemetry | undefined,
  physicalNetwork: PhysicalNetworkSnapshot,
): CableStatus {
  const connectionState = physicalNetwork.connections.get(connection.id);
  const endpointA = resolveEndpoint(
    indexes,
    connection.endpointA,
    physicalNetwork.interfaces.get(connection.endpointA.interfaceId),
  );
  const endpointB = resolveEndpoint(
    indexes,
    connection.endpointB,
    physicalNetwork.interfaces.get(connection.endpointB.interfaceId),
  );
  const connectionPresent = endpointA.mappingValid &&
    endpointB.mappingValid &&
    connectionState !== undefined;
  const compatibilityIssue = connectionPresent && endpointA.port && endpointB.port
    ? connectionState?.compatibilityIssue ?? getCableIncompatibility(
        getCableDefinition(connection.cableTypeId),
        endpointA.port,
        endpointB.port,
        connection.lengthMeters,
      )
    : null;
  const administrative = combineStates([endpointA.administrative, endpointB.administrative]);
  const physicalLink = !connectionPresent || compatibilityIssue
    ? "down"
    : connectionState ? observedPhysicalLink(connectionState) : "unknown";
  const operational = !connectionPresent
    ? "down"
    : connectionState?.operationalState ?? "unknown";
  const isIpLink = connection.media === "ethernet";
  const ipEndpoints = [endpointA, endpointB].filter((endpoint) =>
    endpoint.device?.kind !== "ethernet-switch" &&
    endpoint.networkInterface?.interfaceType === "ethernet",
  );
  const missingIpConfiguration = isIpLink &&
    connectionPresent &&
    ipEndpoints.some((endpoint) =>
      endpoint.networkInterface?.ipv4 === null,
    );
  const configuration = missingIpConfiguration
    ? "incomplete"
    : runtime?.configuration ?? "unknown";
  const reachability = isIpLink
    ? runtime?.reachability ?? "unknown"
    : runtime?.reachability ?? "not-applicable";
  const uplink = runtime?.uplink ?? (isIpLink ? "unknown" : "not-applicable");
  const downlink = runtime?.downlink ?? (isIpLink ? "unknown" : "not-applicable");
  const reasons: string[] = [];

  if (!connectionPresent) {
    reasons.push("A device, interface, or physical port referenced by this cable is missing.");
  }
  if (compatibilityIssue) {
    reasons.push(compatibilityIssue);
  }
  if ([endpointA, endpointB].some((endpoint) => endpoint.poweredOn === false)) {
    reasons.push("An endpoint device is powered off.");
  }
  if (administrative === "down") {
    reasons.push("An endpoint interface is administratively disabled.");
  }
  if (physicalLink === "down" || operational === "down") {
    reasons.push("The simulated physical or operational link is down.");
  }
  for (const issue of connectionState?.issues ?? []) {
    if (!reasons.includes(issue)) {
      reasons.push(issue);
    }
  }
  if (configuration === "incomplete") {
    reasons.push("Required interface or network configuration is incomplete.");
  }
  if (reachability === "unreachable") {
    reasons.push("The intended network destination is not reachable.");
  }
  if (uplink === "down" || downlink === "down") {
    reasons.push("An uplink or downlink required by the simulation is unavailable.");
  }
  if (
    connectionPresent &&
    administrative !== "down" &&
    physicalLink === "unknown" &&
    operational === "unknown"
  ) {
    reasons.push("No live link-state or packet-simulation data is available; connectivity cannot be verified.");
  }
  if (connectionPresent && isIpLink && reachability === "unknown") {
    reasons.push("Network reachability has not been verified by a simulation.");
  }

  const isDown = !connectionPresent ||
    endpointA.poweredOn === false ||
    endpointB.poweredOn === false ||
    administrative === "down" ||
    physicalLink === "down" ||
    operational === "down";
  const isHealthy = connectionPresent &&
    administrative === "up" &&
    physicalLink === "up" &&
    operational === "up" &&
    (configuration === "complete" || configuration === "not-applicable") &&
    (reachability === "reachable" || reachability === "not-applicable") &&
    (uplink === "up" || uplink === "not-applicable") &&
    (downlink === "up" || downlink === "not-applicable");

  return {
    health: isDown ? "down" : isHealthy ? "healthy" : "warning",
    connectionPresent,
    compatibilityIssue,
    physicalLink,
    administrative,
    operational,
    configuration,
    reachability,
    uplink,
    downlink,
    endpointA,
    endpointB,
    traffic: runtime?.traffic ?? null,
    reasons,
  };
}

export function evaluateCableStatuses(
  project: ProjectDocument,
  runtimeByConnection: Readonly<Record<string, CableRuntimeTelemetry>> = {},
  physicalNetwork?: PhysicalNetworkSnapshot,
): Map<string, CableStatus> {
  const indexes = createProjectIndexes(project);
  const network = physicalNetwork ?? evaluatePhysicalNetwork(project);
  return new Map(project.connections.map((connection) => [
    connection.id,
    evaluateCableStatusWithIndexes(indexes, connection, runtimeByConnection[connection.id], network),
  ]));
}

export function evaluateDeviceStatuses(
  project: ProjectDocument,
  runtimeByConnection: Readonly<Record<string, CableRuntimeTelemetry>> = {},
  physicalNetwork?: PhysicalNetworkSnapshot,
): Map<string, DeviceConnectionSummary> {
  const network = physicalNetwork ?? evaluatePhysicalNetwork(project);
  const cableStatuses = evaluateCableStatuses(project, runtimeByConnection, network);
  const connectionsByDevice = new Map(project.devices.map((device) => [device.id, [] as string[]]));
  for (const connection of project.connections) {
    connectionsByDevice.get(connection.endpointA.deviceId)?.push(connection.id);
    if (connection.endpointB.deviceId !== connection.endpointA.deviceId) {
      connectionsByDevice.get(connection.endpointB.deviceId)?.push(connection.id);
    }
  }

  return new Map(project.devices.map((device) => {
    const connectionIds = connectionsByDevice.get(device.id) ?? [];
    const healthCounts = { healthy: 0, warning: 0, down: 0 };
    for (const connectionId of connectionIds) {
      const health = cableStatuses.get(connectionId)?.health;
      if (health) {
        healthCounts[health] += 1;
      }
    }

    const physicalFailure = connectionIds.some((connectionId) => {
      const connection = network.connections.get(connectionId);
      return !connection ||
        connection.physicalLinkState !== "connected" ||
        !connection.endpointA.available ||
        !connection.endpointB.available ||
        connection.endpointA.poweredOn === false ||
        connection.endpointB.poweredOn === false ||
        connection.endpointA.administrative === "disabled" ||
        connection.endpointB.administrative === "disabled";
    });
    const health: DeviceConnectionSummary["health"] = !device.hardware.poweredOn
      ? "down"
      : physicalFailure
        ? "down"
        : healthCounts.warning > 0 || healthCounts.down > 0
          ? "warning"
          : connectionIds.length > 0
            ? "healthy"
            : "unknown";
    const firstIssueStatus = connectionIds
      .map((connectionId) => cableStatuses.get(connectionId))
      .find((status) => status?.health === "down" || status?.health === "warning");
    const diagnosticSummary = !device.hardware.poweredOn
      ? `${device.name} is powered off.`
      : connectionIds.length === 0
        ? "No connections are configured."
        : physicalFailure
          ? "A connected physical interface is unavailable."
        : firstIssueStatus
          ? getCableDiagnosticSummary(firstIssueStatus)
          : "All connected links are healthy.";

    return [device.id, {
      health,
      poweredOn: device.hardware.poweredOn,
      connectionCount: connectionIds.length,
      healthyCount: healthCounts.healthy,
      warningCount: healthCounts.warning,
      downCount: healthCounts.down,
      diagnosticSummary,
    }];
  }));
}
