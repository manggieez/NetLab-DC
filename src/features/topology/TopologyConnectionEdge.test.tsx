// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { Position, type EdgeProps } from "@xyflow/react";
import { describe, expect, it, vi } from "vitest";
import exampleProjectJson from "../../../examples/first-network-scenario.json";
import { parseProjectDocument } from "../../domain/project/projectSerialization";
import type { CableRuntimeTelemetry } from "../../domain/network/cableStatus";
import { TopologyConnectionEdge } from "./TopologyConnectionEdge";
import { projectTopologyEdges, type TopologyEdge } from "./topologyProjection";

vi.mock("@xyflow/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@xyflow/react")>();
  const { createElement, Fragment } = await import("react");
  return {
    ...actual,
    BaseEdge: ({ id, path }: { id: string; path: string }) =>
      createElement("path", { "data-testid": `edge-path-${id}`, d: path }),
    EdgeLabelRenderer: ({ children }: { children: React.ReactNode }) =>
      createElement(Fragment, null, children),
    getSmoothStepPath: () => ["M 0 0 L 100 0", 50, 0],
  };
});

describe("topology connection edge", () => {
  it("renders packet markers only for active simulated transmissions, never traffic estimates", () => {
    const project = parseProjectDocument(JSON.stringify(exampleProjectJson));
    const connection = project.connections[0];
    const runtime: CableRuntimeTelemetry = {
      configuration: "complete",
      reachability: "reachable",
      uplink: "up",
      downlink: "up",
      traffic: {
        source: "simulation",
        aToBPacketsPerSecond: 1,
        bToAPacketsPerSecond: 21,
        aToBPackets: 3,
        bToAPackets: 42,
        linkSpeedMbps: 1000,
        utilizationPercent: 0.4,
      },
    };
    const transmission = {
      id: "tx-1",
      connectionId: connection.id,
      frameId: "frame-1",
      fromDeviceId: connection.endpointA.deviceId,
      fromInterfaceId: connection.endpointA.interfaceId,
      toDeviceId: connection.endpointB.deviceId,
      toInterfaceId: connection.endpointB.interfaceId,
      progress: 0.4,
      packetKind: "ICMP echo request" as const,
      pingId: "ping-1",
    };
    const edge = projectTopologyEdges(
      project,
      new Set(),
      { [connection.id]: runtime },
      true,
      undefined,
      [transmission],
    )[0];
    const props: EdgeProps<TopologyEdge> = {
      id: edge.id,
      type: "statusConnection",
      data: edge.data,
      source: edge.source,
      target: edge.target,
      style: edge.style,
      selected: false,
      selectable: true,
      deletable: true,
      sourceX: 0,
      sourceY: 0,
      targetX: 100,
      targetY: 0,
      sourcePosition: Position.Right,
      targetPosition: Position.Left,
    };

    const { container, rerender } = render(<TopologyConnectionEdge {...props} />);
    const marker = screen.getByTestId(`cable-status-${connection.id}`);
    expect(marker.getAttribute("aria-label")).toContain("Healthy");
    expect(marker.getAttribute("title")).toContain("Copper Straight-Through");
    expect(marker.getAttribute("title")).toContain("PC-A (Ethernet0)");
    expect(marker.getAttribute("title")).toContain("Connection is healthy");
    expect(container.querySelectorAll(".topology-traffic-dot")).toHaveLength(1);
    expect(container.querySelectorAll("animateMotion")).toHaveLength(0);
    expect(screen.getByTestId("simulation-transmission-tx-1").getAttribute("r")).toBe("4");
    expect(screen.getByTestId("simulation-transmission-tx-1").getAttribute("cx")).toBe("40");
    expect(marker.getAttribute("title")).toContain("1 simulation frame(s) currently transmitting");

    const warningEdge = projectTopologyEdges(project, new Set(), {}, true)[0];
    rerender(<TopologyConnectionEdge {...props} data={warningEdge.data} />);
    const warningMarker = screen.getByTestId(`cable-status-${connection.id}`);
    expect(warningMarker.getAttribute("aria-label")).toContain("Warning");
    expect(warningMarker.getAttribute("title")).toContain("Suggested check");
    expect(warningMarker.getAttribute("title")).not.toContain("Live link state is not available");
    expect(container.querySelectorAll(".topology-traffic-dot")).toHaveLength(0);
    expect(warningMarker.getAttribute("title")).not.toContain("pps");

    const disabledProject = {
      ...project,
      devices: project.devices.map((device) => ({
        ...device,
        interfaces: device.interfaces.map((networkInterface) =>
          networkInterface.id === connection.endpointA.interfaceId
            ? { ...networkInterface, adminEnabled: false }
            : networkInterface,
        ),
      })),
    };
    const downEdge = projectTopologyEdges(
      disabledProject,
      new Set(),
      { [connection.id]: runtime },
      true,
      undefined,
      [transmission],
    )[0];
    rerender(<TopologyConnectionEdge {...props} data={downEdge.data} />);
    expect(container.querySelectorAll(".topology-traffic-dot")).toHaveLength(0);
    const downMarker = screen.getByTestId(`cable-status-${connection.id}`);
    expect(downMarker.getAttribute("title")).toContain("Connection unavailable");
    expect(downMarker.getAttribute("title")).not.toContain("administratively disabled");

    const failedProject = {
      ...project,
      devices: project.devices.map((device) =>
        device.id === connection.endpointA.deviceId
          ? { ...device, hardware: { ...device.hardware, poweredOn: false } }
          : device,
      ),
    };
    const disconnectedEdge = projectTopologyEdges(failedProject, new Set(), {}, true)[0];
    rerender(<TopologyConnectionEdge {...props} data={disconnectedEdge.data} />);
    const disconnectedMarker = screen.getByTestId(`cable-status-${connection.id}`);
    expect(disconnectedMarker.getAttribute("title")).toContain("Connection unavailable");
    expect(disconnectedMarker.getAttribute("title")).not.toContain("physical link is down");
  });
});
