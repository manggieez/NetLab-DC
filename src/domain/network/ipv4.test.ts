import { describe, expect, it } from "vitest";
import {
  areIpv4AddressesInSameSubnet,
  ipv4Mask,
  ipv4ToString,
  parseIpv4Address,
  validateIpv4Configuration,
} from "./ipv4";

describe("IPv4 domain helpers", () => {
  it("parses strict dotted-decimal addresses and converts them losslessly", () => {
    expect(parseIpv4Address("192.0.2.255")).toBe(3221226239);
    expect(ipv4ToString(3221226239)).toBe("192.0.2.255");
    expect(parseIpv4Address("192.000.2.1")).toBeNull();
    expect(parseIpv4Address("256.0.0.1")).toBeNull();
    expect(parseIpv4Address("192.0.2")).toBeNull();
  });

  it("computes subnet membership for boundary prefixes", () => {
    expect(ipv4Mask(0)).toBe(0);
    expect(ipv4Mask(32)).toBe(0xffffffff);
    expect(areIpv4AddressesInSameSubnet("192.0.2.1", "192.0.2.254", 24)).toBe(true);
    expect(areIpv4AddressesInSameSubnet("192.0.2.1", "192.0.3.1", 24)).toBe(false);
    expect(areIpv4AddressesInSameSubnet("192.0.2.1", "192.0.2.1", 33)).toBe(false);
  });

  it("rejects unusable addresses, subnet boundaries, and off-subnet gateways", () => {
    expect(validateIpv4Configuration({ address: "192.0.2.0", prefixLength: 24 })).toMatch(/network or broadcast/);
    expect(validateIpv4Configuration({ address: "192.0.2.255", prefixLength: 24 })).toMatch(/network or broadcast/);
    expect(validateIpv4Configuration({ address: "224.0.0.1", prefixLength: 24 })).toMatch(/not a unicast interface address/);
    expect(validateIpv4Configuration({
      address: "192.0.2.10",
      prefixLength: 24,
      defaultGateway: "192.0.3.1",
    })).toMatch(/must be in the interface's IPv4 subnet/);
    expect(validateIpv4Configuration({
      address: "192.0.2.10",
      prefixLength: 24,
      defaultGateway: "192.0.2.10",
    })).toMatch(/cannot be the interface's own address/);
    expect(validateIpv4Configuration({ address: "192.0.2.10", prefixLength: 24 })).toBeNull();
    expect(validateIpv4Configuration({ address: "192.0.2.1", prefixLength: 31 })).toBeNull();
  });
});
