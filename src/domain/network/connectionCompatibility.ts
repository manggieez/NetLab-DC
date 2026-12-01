import type { NetworkPort } from "../project/types";
import {
  type CableDefinition,
  getCableIncompatibility,
  findCableDefinition,
  getDefaultCableType,
} from "./cableCatalog";

export function getEndpointCableIncompatibility(
  cable: CableDefinition,
  firstPort: NetworkPort,
  secondPort: NetworkPort,
  lengthMeters?: number,
  autoMdiXSupport?: { first: boolean; second: boolean },
): string | null {
  const cableIssue = getCableIncompatibility(cable, firstPort, secondPort, lengthMeters);
  if (cableIssue) {
    return cableIssue;
  }
  if (
    cable.category === "ethernet-copper" &&
    firstPort.media === "ethernet" &&
    secondPort.media === "ethernet" &&
    autoMdiXSupport &&
    (!autoMdiXSupport.first || !autoMdiXSupport.second)
  ) {
    return "A straight-through Ethernet connection requires Auto-MDI/MDI-X support on both interfaces.";
  }
  return null;
}

export function getDefaultEndpointCableType(
  firstPort: NetworkPort,
  secondPort: NetworkPort,
): string | null {
  return getDefaultCableType(firstPort, secondPort);
}

export function getConnectionIncompatibility(
  firstPort: NetworkPort,
  secondPort: NetworkPort,
  cableTypeId?: string,
  lengthMeters?: number,
): string | null {
  const resolvedCableTypeId = cableTypeId ?? getDefaultCableType(firstPort, secondPort);
  const cable = resolvedCableTypeId ? findCableDefinition(resolvedCableTypeId) : null;
  if (cable) {
    return getCableIncompatibility(cable, firstPort, secondPort, lengthMeters);
  }
  if (firstPort.media !== secondPort.media) {
    return `Media types ${firstPort.media} and ${secondPort.media} do not match.`;
  }
  if (firstPort.medium !== secondPort.medium) {
    return `Media types ${firstPort.medium} and ${secondPort.medium} do not match.`;
  }
  if (firstPort.connector !== secondPort.connector) {
    return `Connector types ${firstPort.connector.toUpperCase()} and ${secondPort.connector.toUpperCase()} require a compatible cable profile.`;
  }
  if (firstPort.speedMbps !== secondPort.speedMbps) {
    return `Interface speeds ${firstPort.speedMbps ?? "unknown"} Mbps and ${secondPort.speedMbps ?? "unknown"} Mbps do not match.`;
  }
  if (firstPort.medium === "fiber" && firstPort.fiberMode !== secondPort.fiberMode) {
    return `Fiber modes ${firstPort.fiberMode ?? "unknown"} and ${secondPort.fiberMode ?? "unknown"} do not match.`;
  }
  if (
    (firstPort.connector === "rj45" && firstPort.medium !== "copper") ||
    (firstPort.connector === "lc" && firstPort.medium !== "fiber")
  ) {
    return `Connector ${firstPort.connector.toUpperCase()} is not valid for ${firstPort.medium} media.`;
  }
  return "No compatible cable profile is available for these interfaces.";
}
