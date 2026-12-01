import type { CableRuntimeTelemetry } from "../network/cableStatus";
import type { SimulationSnapshot } from "./types";

export function getSimulationCableTelemetry(
  snapshot: SimulationSnapshot,
): Record<string, CableRuntimeTelemetry> {
  const pingById = new Map(snapshot.pingResults.map((ping) => [ping.id, ping]));
  const frameById = new Map(snapshot.frames.map((frame) => [frame.id, frame]));
  const reachabilityByConnection = new Map<string, "reachable" | "unreachable">();

  for (const event of snapshot.events) {
    if (
      event.type !== "ethernet.frame.transmitted" ||
      !event.connectionId ||
      !event.pingId ||
      !event.frameId
    ) {
      continue;
    }

    const ping = pingById.get(event.pingId);
    const frame = frameById.get(event.frameId);
    const payload = frame?.payload;
    if (!ping || !payload || payload.protocol !== "icmp") {
      continue;
    }
    const attempt = ping.attempts.find(
      (candidate) => candidate.attemptNumber === payload.attemptNumber,
    );
    if (!attempt || attempt.status === "pending") {
      continue;
    }

    const next = attempt.status === "success" ? "reachable" : "unreachable";
    const previous = reachabilityByConnection.get(event.connectionId);
    if (previous !== "reachable") {
      reachabilityByConnection.set(event.connectionId, next);
    }
  }

  return Object.fromEntries([...reachabilityByConnection].map(([connectionId, reachability]) => [
    connectionId,
    {
      reachability,
      ...(reachability === "reachable"
        ? {
            configuration: "complete" as const,
            uplink: "not-applicable" as const,
            downlink: "not-applicable" as const,
          }
        : {}),
    },
  ]));
}
