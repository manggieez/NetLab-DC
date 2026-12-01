import { describe, expect, it } from "vitest";
import type { NetworkPort } from "../project/types";
import { getConnectionIncompatibility } from "./connectionCompatibility";

function makePort(overrides: Partial<NetworkPort> = {}): NetworkPort {
  return {
    id: "port",
    label: "Ethernet0",
    media: "ethernet",
    connector: "rj45",
    medium: "copper",
    speedMbps: 1000,
    interfaceId: "interface",
    ...overrides,
  };
}

describe("physical connection compatibility", () => {
  it("allows matching copper interfaces and rejects connector or speed mismatches", () => {
    expect(getConnectionIncompatibility(makePort(), makePort({ id: "port-2", interfaceId: "interface-2" })))
      .toBeNull();
    expect(getConnectionIncompatibility(makePort(), makePort({
      id: "port-2",
      interfaceId: "interface-2",
      connector: "lc",
      medium: "fiber",
      fiberMode: "multimode",
    }))).toMatch(/Media types/);
    expect(getConnectionIncompatibility(makePort(), makePort({
      id: "port-2",
      interfaceId: "interface-2",
      speedMbps: 10000,
    }))).toMatch(/speeds.*do not match/);
  });

  it("requires compatible fiber connectors, modes, and line rates", () => {
    const multimode = makePort({
      connector: "lc",
      medium: "fiber",
      fiberMode: "multimode",
    });
    expect(getConnectionIncompatibility(multimode, makePort({
      id: "port-2",
      interfaceId: "interface-2",
      connector: "lc",
      medium: "fiber",
      fiberMode: "singlemode",
    }))).toMatch(/Fiber modes/);
    expect(getConnectionIncompatibility(multimode, makePort({
      id: "port-2",
      interfaceId: "interface-2",
      connector: "lc",
      medium: "fiber",
      fiberMode: "multimode",
      speedMbps: 10000,
    }))).toMatch(/speeds.*do not match/);
    expect(getConnectionIncompatibility(multimode, makePort({
      id: "port-2",
      interfaceId: "interface-2",
      connector: "lc",
      medium: "fiber",
      fiberMode: "multimode",
    }))).toBeNull();
  });
});
