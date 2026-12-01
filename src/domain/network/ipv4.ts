import type { Ipv4Configuration } from "../project/types";

export function parseIpv4Address(address: string): number | null {
  const octets = address.split(".");
  if (octets.length !== 4) {
    return null;
  }
  let value = 0;
  for (const octet of octets) {
    if (!/^(0|[1-9]\d{0,2})$/.test(octet)) {
      return null;
    }
    const number = Number(octet);
    if (number > 255) {
      return null;
    }
    value = ((value << 8) | number) >>> 0;
  }
  return value;
}

export function ipv4ToString(value: number): string {
  return [
    (value >>> 24) & 255,
    (value >>> 16) & 255,
    (value >>> 8) & 255,
    value & 255,
  ].join(".");
}

export function ipv4Mask(prefixLength: number): number {
  if (!Number.isInteger(prefixLength) || prefixLength < 0 || prefixLength > 32) {
    throw new RangeError("IPv4 prefix length must be an integer between 0 and 32.");
  }
  return prefixLength === 0 ? 0 : (0xffffffff << (32 - prefixLength)) >>> 0;
}

export function areIpv4AddressesInSameSubnet(
  firstAddress: string,
  secondAddress: string,
  prefixLength: number,
): boolean {
  const first = parseIpv4Address(firstAddress);
  const second = parseIpv4Address(secondAddress);
  if (
    first === null ||
    second === null ||
    !Number.isInteger(prefixLength) ||
    prefixLength < 0 ||
    prefixLength > 32
  ) {
    return false;
  }
  const mask = ipv4Mask(prefixLength);
  return (first & mask) === (second & mask);
}

export function validateIpv4HostAddress(address: string, prefixLength: number): string | null {
  const parsedAddress = parseIpv4Address(address);
  if (parsedAddress === null) {
    return `"${address}" is not a valid IPv4 address.`;
  }
  if (!Number.isInteger(prefixLength) || prefixLength < 0 || prefixLength > 32) {
    return "IPv4 prefix length must be an integer between 0 and 32.";
  }
  const firstOctet = parsedAddress >>> 24;
  if (firstOctet === 0 || firstOctet === 127 || firstOctet >= 224) {
    return `${address} is not a unicast interface address.`;
  }
  const mask = ipv4Mask(prefixLength);
  const networkAddress = (parsedAddress & mask) >>> 0;
  const broadcastAddress = (networkAddress | (~mask >>> 0)) >>> 0;
  if (prefixLength <= 30 && (parsedAddress === networkAddress || parsedAddress === broadcastAddress)) {
    return `${address} is a network or broadcast address for /${prefixLength}.`;
  }
  return null;
}

export function validateIpv4Configuration(configuration: Ipv4Configuration): string | null {
  if (configuration.dnsServer !== undefined) {
    const dnsIssue = validateIpv4HostAddress(configuration.dnsServer, 32);
    if (dnsIssue) {
      return `"${configuration.dnsServer}" is not a usable DNS server address: ${dnsIssue}`;
    }
  }
  const addressIssue = validateIpv4HostAddress(configuration.address, configuration.prefixLength);
  if (addressIssue) {
    return addressIssue;
  }
  const address = parseIpv4Address(configuration.address);
  if (address === null) {
    return `IPv4 address "${configuration.address}" could not be parsed.`;
  }

  if (configuration.defaultGateway !== undefined) {
    const gatewayIssue = validateIpv4HostAddress(configuration.defaultGateway, configuration.prefixLength);
    if (gatewayIssue) {
      return `"${configuration.defaultGateway}" is not a usable IPv4 gateway: ${gatewayIssue}`;
    }
    const gateway = parseIpv4Address(configuration.defaultGateway);
    if (gateway === null) {
      return `IPv4 gateway "${configuration.defaultGateway}" could not be parsed.`;
    }
    if (gateway === address) {
      return "The default gateway cannot be the interface's own address.";
    }
    if (!areIpv4AddressesInSameSubnet(configuration.address, configuration.defaultGateway, configuration.prefixLength)) {
      return "The default gateway must be in the interface's IPv4 subnet.";
    }
  }

  return null;
}
