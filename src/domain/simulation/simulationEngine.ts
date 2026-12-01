import type {
  NetworkConnection,
  NetworkDevice,
  NetworkInterface,
  ProjectDocument,
} from "../project/types";
import type {
  PhysicalNetworkSnapshot,
} from "../network/physicalNetworkEngine";
import { getDeviceModel } from "../network/deviceCatalog";
import {
  areIpv4AddressesInSameSubnet,
  parseIpv4Address,
  validateIpv4Configuration,
  validateIpv4HostAddress,
} from "../network/ipv4";
import type {
  ArpCacheEntry,
  ArpPayload,
  EthernetFrame,
  EthernetFramePayload,
  InterfaceTrafficCounters,
  MacTableEntry,
  PingAttemptResult,
  PingResult,
  SendEthernetFrameCommand,
  SendPingCommand,
  SimulationEvent,
  SimulationPacketKind,
  SimulationSnapshot,
  SimulationStatus,
  SimulationTransmission,
} from "./types";

export const ETHERNET_IPV4_TYPE = 0x0800;
export const ETHERNET_ARP_TYPE = 0x0806;
export const DEFAULT_ETHERNET_MTU_BYTES = 1500;
export const MAC_TABLE_AGING_TIME_US = 300_000_000;
export const ARP_CACHE_AGING_TIME_US = 60_000_000;
export const ARP_REQUEST_TIMEOUT_US = 1_000_000;
export const ETHERNET_LINK_DELAY_US = 50_000;

const MAX_EVENT_HISTORY = 2000;
const MAX_FRAME_HISTORY = 1000;
const MAX_PENDING_EVENTS = 20000;
const MAX_EVENTS_PER_RUN = 20000;
const MAX_SWITCH_HOPS = 32;
const MAX_PING_COUNT = 100;
const MAX_PING_PAYLOAD_BYTES = DEFAULT_ETHERNET_MTU_BYTES - 28;
const MAX_ARP_RETRIES = 2;
const LINK_PROGRESS_STEPS = 5;

export class SimulationEngineError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "SimulationEngineError";
  }
}

interface EndpointRef {
  deviceId: string;
  interfaceId: string;
}

interface InterfaceLink {
  connection: NetworkConnection;
  endpointA: EndpointRef;
  endpointB: EndpointRef;
}

interface PingAttemptRef {
  pingId: string;
  attemptNumber: number;
}

interface PendingArp {
  key: string;
  source: EndpointRef;
  sourceIPv4: string;
  targetIPv4: string;
  attemptRefs: PingAttemptRef[];
  retryCount: number;
  timeoutToken: number;
}

interface ScheduledEventBase {
  atUs: number;
  order: number;
}

type ScheduledEvent =
  | (ScheduledEventBase & { type: "ping.attempt.start"; pingId: string; attemptNumber: number })
  | (ScheduledEventBase & { type: "arp.timeout"; key: string; token: number })
  | (ScheduledEventBase & { type: "frame.transmit"; frameId: string; egress: EndpointRef })
  | (ScheduledEventBase & { type: "frame.progress"; transmissionId: string; progress: number })
  | (ScheduledEventBase & { type: "frame.receive"; frameId: string; transmissionId: string })
  | (ScheduledEventBase & { type: "ping.timeout"; pingId: string; attemptNumber: number });

type UnscheduledEvent = ScheduledEvent extends infer Event
  ? Event extends ScheduledEvent
    ? Omit<Event, "atUs" | "order">
    : never
  : never;

interface SwitchMacEntry {
  switchDeviceId: string;
  macAddress: string;
  interfaceId: string;
  learnedAtUs: number;
  expiresAtUs: number;
}

interface InternalArpEntry {
  deviceId: string;
  interfaceId: string;
  ipv4Address: string;
  macAddress: string;
  learnedAtUs: number;
  expiresAtUs: number;
}

interface InternalTransmission extends SimulationTransmission {
  startedAtUs: number;
  arrivesAtUs: number;
}

interface PingJob {
  result: PingResult;
  timeoutUs: number;
  intervalUs: number;
  payloadSizeBytes: number;
}

interface InterfaceOwner {
  device: NetworkDevice;
  networkInterface: NetworkInterface;
}

interface FrameOptions {
  source: EndpointRef;
  destinationMac: string;
  etherType: number;
  payload: EthernetFramePayload;
  payloadSizeBytes: number;
  pingId?: string;
  attemptNumber?: number;
  parentFrame?: EthernetFrame;
}

export function getSimulationNetworkSignature(project: ProjectDocument): string {
  return JSON.stringify({
    projectId: project.metadata.projectId,
    devices: project.devices.map((device) => ({
      id: device.id,
      kind: device.kind,
      modelId: device.modelId,
      hardware: device.hardware,
      ports: device.ports,
      interfaces: device.interfaces,
      switchingMacLearningEnabled: device.kind === "ethernet-switch"
        ? device.configuration.switching.macLearningEnabled
        : null,
    })),
    connections: project.connections,
  });
}

export function isValidUnicastMacAddress(address: string | null): address is string {
  if (!address || !/^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(address)) {
    return false;
  }
  const firstOctet = Number.parseInt(address.slice(0, 2), 16);
  return (firstOctet & 1) === 0;
}

function isValidDestinationMac(address: string): boolean {
  return /^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(address);
}

function isBroadcastMac(address: string): boolean {
  return address.toLowerCase() === "ff:ff:ff:ff:ff:ff";
}

function normalizeMac(address: string): string {
  return address.toUpperCase();
}

function endpointKey(endpoint: EndpointRef): string {
  return `${endpoint.deviceId}/${endpoint.interfaceId}`;
}

function arpKey(deviceId: string, interfaceId: string, ipv4Address: string): string {
  return `${deviceId}/${interfaceId}/${ipv4Address}`;
}

function pingAttemptKey(pingId: string, attemptNumber: number): string {
  return `${pingId}/${attemptNumber}`;
}

function getFrameKind(payload: EthernetFramePayload): SimulationPacketKind {
  if (payload.protocol === "arp") {
    return payload.operation === "request" ? "ARP request" : "ARP reply";
  }
  if (payload.protocol === "icmp") {
    return payload.type === "echo-request" ? "ICMP echo request" : "ICMP echo reply";
  }
  return "Ethernet frame";
}

function getFrameSize(payloadSizeBytes: number): number {
  return Math.max(60, 14 + payloadSizeBytes);
}

export class SimulationEngine {
  private project: ProjectDocument;
  private physicalNetwork: PhysicalNetworkSnapshot;
  private networkSignature: string;
  private status: SimulationStatus = "idle";
  private nowUs = 0;
  private nextScheduleOrder = 0;
  private nextEventSequence = 0;
  private nextFrameNumber = 0;
  private nextPingNumber = 0;
  private nextTransmissionNumber = 0;
  private queue: ScheduledEvent[] = [];
  private readonly eventHistory: SimulationEvent[] = [];
  private readonly frames = new Map<string, EthernetFrame>();
  private readonly transmissions = new Map<string, InternalTransmission>();
  private readonly pingJobs = new Map<string, PingJob>();
  private readonly pingSentAt = new Map<string, number>();
  private readonly pendingArp = new Map<string, PendingArp>();
  private readonly arpCache = new Map<string, InternalArpEntry>();
  private readonly switchTables = new Map<string, Map<string, SwitchMacEntry>>();
  private readonly seenSwitchIngress = new Set<string>();
  private readonly counters = new Map<string, InterfaceTrafficCounters>();
  private interfaceOwners = new Map<string, InterfaceOwner>();
  private interfaceLinks = new Map<string, InterfaceLink>();
  private destinationsByIpv4 = new Map<string, InterfaceOwner[]>();

  constructor(project: ProjectDocument, physicalNetwork: PhysicalNetworkSnapshot) {
    this.project = project;
    this.physicalNetwork = physicalNetwork;
    this.networkSignature = getSimulationNetworkSignature(project);
    this.rebuildIndexes();
  }

  getProjectNetworkSignature(): string {
    return this.networkSignature;
  }

  syncProject(project: ProjectDocument, physicalNetwork: PhysicalNetworkSnapshot): boolean {
    const signature = getSimulationNetworkSignature(project);
    if (signature !== this.networkSignature) {
      this.project = project;
      this.physicalNetwork = physicalNetwork;
      this.networkSignature = signature;
      this.resetRuntime();
      return true;
    }
    this.project = project;
    this.physicalNetwork = physicalNetwork;
    this.rebuildIndexes();
    return false;
  }

  reset(): void {
    this.resetRuntime();
  }

  start(): void {
    if (this.queue.length > 0) {
      this.status = "running";
    }
  }

  pause(): void {
    if (this.status === "running") {
      this.status = "paused";
    }
  }

  resume(): void {
    if (this.queue.length > 0) {
      this.status = "running";
    }
  }

  step(): SimulationSnapshot {
    if (this.queue.length === 0) {
      this.status = "completed";
      return this.getSnapshot();
    }
    this.status = "paused";
    this.processNextEvent();
    this.status = this.queue.length === 0 ? "completed" : "paused";
    return this.getSnapshot();
  }

  advanceOneEvent(): SimulationSnapshot {
    if (this.status !== "running" || this.queue.length === 0) {
      if (this.queue.length === 0) {
        this.status = "completed";
      }
      return this.getSnapshot();
    }
    this.processNextEvent();
    if (this.queue.length === 0) {
      this.status = "completed";
    }
    return this.getSnapshot();
  }

  runUntilIdle(maxEvents = MAX_EVENTS_PER_RUN): SimulationSnapshot {
    if (this.status === "paused") {
      throw new SimulationEngineError("SIMULATION_PAUSED", "Resume or step the simulation before processing queued events.");
    }
    let processed = 0;
    while (this.queue.length > 0 && processed < maxEvents) {
      this.processNextEvent();
      processed += 1;
    }
    if (this.queue.length > 0) {
      throw new SimulationEngineError(
        "EVENT_LIMIT_EXCEEDED",
        `Simulation did not become idle after processing ${maxEvents} scheduled events.`,
      );
    }
    this.status = "completed";
    return this.getSnapshot();
  }

  advanceTime(deltaUs: number, maxEvents = MAX_EVENTS_PER_RUN): SimulationSnapshot {
    if (this.status === "paused") {
      throw new SimulationEngineError("SIMULATION_PAUSED", "Simulation time cannot advance while the simulation is paused.");
    }
    if (!Number.isSafeInteger(deltaUs) || deltaUs < 0) {
      throw new SimulationEngineError("INVALID_TIME_DELTA", "Simulation time advance must be a non-negative integer number of microseconds.");
    }
    const targetTime = this.nowUs + deltaUs;
    let processed = 0;
    while (this.queue[0]?.atUs <= targetTime && processed < maxEvents) {
      this.processNextEvent();
      processed += 1;
    }
    if (this.queue[0]?.atUs <= targetTime) {
      throw new SimulationEngineError(
        "EVENT_LIMIT_EXCEEDED",
        `Simulation time advance exceeded the ${maxEvents} event limit.`,
      );
    }
    this.nowUs = targetTime;
    this.expireRuntimeCaches();
    if (this.queue.length === 0 && this.status === "running") {
      this.status = "completed";
    }
    return this.getSnapshot();
  }

  sendPing(command: SendPingCommand): string {
    const count = command.count ?? 4;
    const intervalMs = command.intervalMs ?? 1000;
    const timeoutMs = command.timeoutMs ?? 1000;
    const payloadSizeBytes = command.payloadSizeBytes ?? 56;
    if (parseIpv4Address(command.destinationIPv4) === null) {
      throw new SimulationEngineError("INVALID_DESTINATION_IPV4", `"${command.destinationIPv4}" is not a valid destination IPv4 address.`);
    }
    if (!Number.isInteger(count) || count < 1 || count > MAX_PING_COUNT) {
      throw new SimulationEngineError("INVALID_PING_COUNT", `Ping count must be between 1 and ${MAX_PING_COUNT}.`);
    }
    if (!Number.isInteger(intervalMs) || intervalMs < 1 || intervalMs > 60000) {
      throw new SimulationEngineError("INVALID_PING_INTERVAL", "Ping interval must be an integer between 1 and 60000 milliseconds.");
    }
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000) {
      throw new SimulationEngineError("INVALID_PING_TIMEOUT", "Ping timeout must be an integer between 1 and 60000 milliseconds.");
    }
    if (!Number.isInteger(payloadSizeBytes) || payloadSizeBytes < 0 || payloadSizeBytes > MAX_PING_PAYLOAD_BYTES) {
      throw new SimulationEngineError(
        "INVALID_PING_PAYLOAD_SIZE",
        `ICMP payload must be between 0 and ${MAX_PING_PAYLOAD_BYTES} bytes for the modeled Ethernet MTU.`,
      );
    }
    if (this.queue.length + count > MAX_PENDING_EVENTS) {
      throw new SimulationEngineError(
        "EVENT_QUEUE_LIMIT_EXCEEDED",
        `Cannot queue ${count} ping attempts because the simulation event queue is near its limit.`,
      );
    }

    const source = this.resolveInterface(command.sourceDeviceId, command.sourceInterfaceId);
    const result = this.createPingResult(command, count);
    const job: PingJob = {
      result,
      timeoutUs: timeoutMs * 1000,
      intervalUs: intervalMs * 1000,
      payloadSizeBytes,
    };
    this.pingJobs.set(result.id, job);
    this.recordEvent("ping.requested", `Ping ${result.id} requested for ${result.destinationIPv4}.`, {
      sourceDeviceId: source?.device.id ?? command.sourceDeviceId,
      sourceInterfaceId: source?.networkInterface.id ?? command.sourceInterfaceId,
      pingId: result.id,
      details: { count, destinationIPv4: result.destinationIPv4 },
    });

    const failure = this.validatePingSource(source);
    if (failure) {
      this.failPingBeforeStart(job, failure.code, failure.message);
      return result.id;
    }
    const sourceConfiguration = source.networkInterface.ipv4;
    if (!sourceConfiguration) {
      this.failPingBeforeStart(job, "SOURCE_IPV4_UNCONFIGURED", "The source interface has no IPv4 configuration.");
      return result.id;
    }
    const configurationIssue = validateIpv4Configuration(sourceConfiguration);
    if (configurationIssue) {
      this.failPingBeforeStart(job, "SOURCE_IPV4_INVALID", configurationIssue);
      return result.id;
    }
    const destinationIssue = validateIpv4HostAddress(
      command.destinationIPv4,
      sourceConfiguration.prefixLength,
    );
    if (destinationIssue) {
      this.failPingBeforeStart(job, "INVALID_DESTINATION_IPV4", destinationIssue);
      return result.id;
    }
    if (!areIpv4AddressesInSameSubnet(
      sourceConfiguration.address,
      command.destinationIPv4,
      sourceConfiguration.prefixLength,
    )) {
      const code = sourceConfiguration.defaultGateway ? "ROUTING_NOT_IMPLEMENTED" : "NO_DEFAULT_GATEWAY";
      const message = sourceConfiguration.defaultGateway
        ? "The destination is outside the source subnet. Routing through a configured gateway is not implemented."
        : "The destination is outside the source subnet and no default gateway is configured.";
      this.failPingBeforeStart(job, code, message);
      return result.id;
    }

    const destination = this.destinationsByIpv4.get(command.destinationIPv4)?.[0];
    if (destination) {
      if (
        destination.device.id === source.device.id &&
        destination.networkInterface.id === source.networkInterface.id
      ) {
        this.failPingBeforeStart(job, "LOCAL_LOOPBACK_NOT_MODELED", "Pinging the source interface's own address is not modeled.");
        return result.id;
      }
      const destinationFailure = this.validatePingDestination(destination);
      if (destinationFailure) {
        this.failPingBeforeStart(job, destinationFailure.code, destinationFailure.message);
        return result.id;
      }
      if (!isValidUnicastMacAddress(destination.networkInterface.macAddress)) {
        this.failPingBeforeStart(job, "DESTINATION_MAC_INVALID", "The destination interface does not have a valid unicast MAC address.");
        return result.id;
      }
    }

    for (let attemptNumber = 1; attemptNumber <= count; attemptNumber += 1) {
      this.schedule({
        type: "ping.attempt.start",
        pingId: result.id,
        attemptNumber,
      }, this.nowUs + (attemptNumber - 1) * job.intervalUs);
    }
    return result.id;
  }

  sendEthernetFrame(command: SendEthernetFrameCommand): string {
    const source = this.resolveInterface(command.sourceDeviceId, command.sourceInterfaceId);
    const payload: EthernetFramePayload = {
      protocol: "opaque",
      data: command.payload ?? "",
    };
    const frame = this.createFrame({
      source: { deviceId: source.device.id, interfaceId: source.networkInterface.id },
      destinationMac: command.destinationMac,
      etherType: command.etherType,
      payload,
      payloadSizeBytes: command.payloadSizeBytes ?? payload.data.length,
    });
    return frame.id;
  }

  getSnapshot(): SimulationSnapshot {
    return {
      status: this.status,
      nowUs: this.nowUs,
      pendingEventCount: this.queue.length,
      events: this.eventHistory.map((event) => ({ ...event, details: { ...event.details } })),
      frames: [...this.frames.values()].map((frame) => ({
        ...frame,
        payload: { ...frame.payload },
      })),
      activeTransmissions: [...this.transmissions.values()].map((transmission) => ({
        id: transmission.id,
        connectionId: transmission.connectionId,
        frameId: transmission.frameId,
        fromDeviceId: transmission.fromDeviceId,
        fromInterfaceId: transmission.fromInterfaceId,
        toDeviceId: transmission.toDeviceId,
        toInterfaceId: transmission.toInterfaceId,
        progress: transmission.progress,
        packetKind: transmission.packetKind,
        pingId: transmission.pingId,
      })),
      pingResults: [...this.pingJobs.values()].map(({ result }) => clonePingResult(result)),
      interfaceCounters: [...this.counters.values()].map((counter) => ({ ...counter })),
      macTable: this.getMacTableSnapshot(),
      arpCache: this.getArpCacheSnapshot(),
    };
  }

  private resetRuntime(): void {
    this.status = "idle";
    this.nowUs = 0;
    this.nextScheduleOrder = 0;
    this.nextEventSequence = 0;
    this.nextFrameNumber = 0;
    this.nextPingNumber = 0;
    this.nextTransmissionNumber = 0;
    this.queue = [];
    this.eventHistory.length = 0;
    this.frames.clear();
    this.transmissions.clear();
    this.pingJobs.clear();
    this.pingSentAt.clear();
    this.pendingArp.clear();
    this.arpCache.clear();
    this.switchTables.clear();
    this.seenSwitchIngress.clear();
    this.counters.clear();
    this.rebuildIndexes();
  }

  private rebuildIndexes(): void {
    this.interfaceOwners = new Map();
    this.interfaceLinks = new Map();
    this.destinationsByIpv4 = new Map();
    for (const device of this.project.devices) {
      for (const networkInterface of device.interfaces) {
        this.interfaceOwners.set(networkInterface.id, { device, networkInterface });
        if (!this.counters.has(networkInterface.id)) {
          this.counters.set(networkInterface.id, {
            interfaceId: networkInterface.id,
            transmittedFrames: 0,
            receivedFrames: 0,
            transmittedBytes: 0,
            receivedBytes: 0,
          });
        }
        if (networkInterface.interfaceType === "ethernet" && networkInterface.ipv4) {
          const owners = this.destinationsByIpv4.get(networkInterface.ipv4.address) ?? [];
          owners.push({ device, networkInterface });
          this.destinationsByIpv4.set(networkInterface.ipv4.address, owners);
        }
      }
    }
    for (const connection of this.project.connections) {
      if (connection.media !== "ethernet") {
        continue;
      }
      const endpointA = connection.endpointA;
      const endpointB = connection.endpointB;
      const link: InterfaceLink = { connection, endpointA, endpointB };
      this.interfaceLinks.set(endpointKey(endpointA), link);
      this.interfaceLinks.set(endpointKey(endpointB), link);
    }
  }

  private resolveInterface(deviceId: string, interfaceId: string): InterfaceOwner {
    const owner = this.interfaceOwners.get(interfaceId);
    if (!owner || owner.device.id !== deviceId) {
      throw new SimulationEngineError(
        "INTERFACE_NOT_FOUND",
        `Interface "${interfaceId}" does not exist on device "${deviceId}".`,
      );
    }
    return owner;
  }

  private createPingResult(command: SendPingCommand, count: number): PingResult {
    this.nextPingNumber += 1;
    const id = `ping-${this.nextPingNumber.toString().padStart(6, "0")}`;
    return {
      id,
      sourceDeviceId: command.sourceDeviceId,
      sourceInterfaceId: command.sourceInterfaceId,
      destinationIPv4: command.destinationIPv4,
      status: "pending",
      attemptCount: count,
      receivedCount: 0,
      attempts: Array.from({ length: count }, (_, index) => ({
        attemptNumber: index + 1,
        status: "pending" as const,
        rttMs: null,
        errorCode: null,
        message: null,
      })),
      startedAtUs: this.nowUs,
      completedAtUs: null,
    };
  }

  private validatePingSource(source: InterfaceOwner | undefined): { code: string; message: string } | null {
    if (!source) {
      return { code: "SOURCE_INTERFACE_MISSING", message: "The source interface no longer exists." };
    }
    if (!source.device.hardware.poweredOn) {
      return { code: "SOURCE_DEVICE_POWERED_OFF", message: `Source device "${source.device.name}" is powered off.` };
    }
    if (source.networkInterface.interfaceType !== "ethernet") {
      return { code: "UNSUPPORTED_SOURCE_INTERFACE", message: "ICMP simulation requires an Ethernet source interface." };
    }
    if (!source.networkInterface.adminEnabled) {
      return { code: "SOURCE_INTERFACE_DISABLED", message: `Source interface "${source.networkInterface.name}" is administratively disabled.` };
    }
    if (!isValidUnicastMacAddress(source.networkInterface.macAddress)) {
      return { code: "SOURCE_MAC_INVALID", message: "The source interface does not have a valid unicast MAC address." };
    }
    return this.validatePhysicalInterface(source, "source");
  }

  private validatePingDestination(destination: InterfaceOwner): { code: string; message: string } | null {
    if (!destination.device.hardware.poweredOn) {
      return { code: "DESTINATION_DEVICE_POWERED_OFF", message: `Destination device "${destination.device.name}" is powered off.` };
    }
    if (!destination.networkInterface.adminEnabled) {
      return { code: "DESTINATION_INTERFACE_DISABLED", message: `Destination interface "${destination.networkInterface.name}" is administratively disabled.` };
    }
    return this.validatePhysicalInterface(destination, "destination");
  }

  private validatePhysicalInterface(
    owner: InterfaceOwner,
    endpointName: "source" | "destination",
  ): { code: string; message: string } | null {
    const state = this.physicalNetwork.interfaces.get(owner.networkInterface.id);
    if (!state || state.availability === "unavailable") {
      return {
        code: `${endpointName.toUpperCase()}_INTERFACE_UNAVAILABLE`,
        message: `${endpointName === "source" ? "Source" : "Destination"} interface "${owner.networkInterface.name}" is unavailable.`,
      };
    }
    if (state.physicalLink === "unknown") {
      return {
        code: "PHYSICAL_LINK_UNKNOWN",
        message: `Physical link state for "${owner.networkInterface.name}" is unknown.`,
      };
    }
    if (state.physicalLink !== "connected" || state.operational !== "up") {
      return {
        code: `${endpointName.toUpperCase()}_PHYSICAL_LINK_DOWN`,
        message: `${endpointName === "source" ? "Source" : "Destination"} interface "${owner.networkInterface.name}" does not have an operational physical link.`,
      };
    }
    if (!this.interfaceLinks.has(endpointKey({ deviceId: owner.device.id, interfaceId: owner.networkInterface.id }))) {
      return {
        code: "PHYSICAL_LINK_UNAVAILABLE",
        message: `No supported Ethernet link is attached to "${owner.networkInterface.name}".`,
      };
    }
    return null;
  }

  private failPingBeforeStart(job: PingJob, errorCode: string, message: string): void {
    job.result.attempts = job.result.attempts.map((attempt) => ({
      ...attempt,
      status: "failed",
      errorCode,
      message,
    }));
    job.result.status = "completed";
    job.result.completedAtUs = this.nowUs;
    this.recordEvent("ping.failed", `Ping ${job.result.id} failed: ${message}`, {
      sourceDeviceId: job.result.sourceDeviceId,
      sourceInterfaceId: job.result.sourceInterfaceId,
      pingId: job.result.id,
      details: { errorCode, destinationIPv4: job.result.destinationIPv4 },
    });
  }

  private schedule(event: UnscheduledEvent, atUs: number): void {
    if (this.queue.length >= MAX_PENDING_EVENTS) {
      throw new SimulationEngineError(
        "EVENT_QUEUE_LIMIT_EXCEEDED",
        `Simulation event queue reached its limit of ${MAX_PENDING_EVENTS}.`,
      );
    }
    const scheduled = { ...event, atUs, order: this.nextScheduleOrder++ } as ScheduledEvent;
    let low = 0;
    let high = this.queue.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      const current = this.queue[middle];
      if (current.atUs < scheduled.atUs || (current.atUs === scheduled.atUs && current.order < scheduled.order)) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    this.queue.splice(low, 0, scheduled);
  }

  private processNextEvent(): void {
    const event = this.queue.shift();
    if (!event) {
      this.status = "completed";
      return;
    }
    this.nowUs = Math.max(this.nowUs, event.atUs);
    switch (event.type) {
      case "ping.attempt.start":
        this.startPingAttempt(event.pingId, event.attemptNumber);
        break;
      case "arp.timeout":
        this.handleArpTimeout(event.key, event.token);
        break;
      case "frame.transmit":
        this.transmitFrame(event.frameId, event.egress);
        break;
      case "frame.progress":
        this.updateTransmissionProgress(event.transmissionId, event.progress);
        break;
      case "frame.receive":
        this.receiveFrame(event.frameId, event.transmissionId);
        break;
      case "ping.timeout":
        this.handlePingTimeout(event.pingId, event.attemptNumber);
        break;
    }
  }

  private startPingAttempt(pingId: string, attemptNumber: number): void {
    const job = this.pingJobs.get(pingId);
    const attempt = job?.result.attempts[attemptNumber - 1];
    if (!job || !attempt || attempt.status !== "pending") {
      return;
    }
    const source = this.interfaceOwners.get(job.result.sourceInterfaceId);
    const configuration = source?.networkInterface.ipv4;
    if (!source || !configuration) {
      this.completePingAttempt(pingId, attemptNumber, "failed", "SOURCE_IPV4_UNCONFIGURED", "Source IPv4 configuration is unavailable.");
      return;
    }
    this.recordEvent("ping.attempt.started", `Ping ${pingId} attempt ${attemptNumber} started.`, {
      sourceDeviceId: source.device.id,
      sourceInterfaceId: source.networkInterface.id,
      pingId,
      details: { attemptNumber, destinationIPv4: job.result.destinationIPv4 },
    });

    const cacheKey = arpKey(source.device.id, source.networkInterface.id, job.result.destinationIPv4);
    const cached = this.getArpEntry(cacheKey);
    if (cached) {
      this.sendIcmpEchoRequest(job, attemptNumber, cached.macAddress);
      return;
    }
    const pending = this.pendingArp.get(cacheKey);
    if (pending) {
      pending.attemptRefs.push({ pingId, attemptNumber });
      return;
    }
    const arp: PendingArp = {
      key: cacheKey,
      source: { deviceId: source.device.id, interfaceId: source.networkInterface.id },
      sourceIPv4: configuration.address,
      targetIPv4: job.result.destinationIPv4,
      attemptRefs: [{ pingId, attemptNumber }],
      retryCount: 0,
      timeoutToken: 0,
    };
    this.pendingArp.set(cacheKey, arp);
    this.sendArpRequest(arp);
    this.scheduleArpTimeout(arp);
  }

  private sendArpRequest(pending: PendingArp): void {
    const source = this.interfaceOwners.get(pending.source.interfaceId);
    if (!source || !isValidUnicastMacAddress(source.networkInterface.macAddress)) {
      for (const ref of pending.attemptRefs) {
        this.completePingAttempt(ref.pingId, ref.attemptNumber, "failed", "SOURCE_MAC_INVALID", "The source interface MAC address is invalid.");
      }
      this.pendingArp.delete(pending.key);
      return;
    }
    const payload: ArpPayload = {
      protocol: "arp",
      operation: "request",
      senderIPv4: pending.sourceIPv4,
      targetIPv4: pending.targetIPv4,
      senderMac: source.networkInterface.macAddress,
      targetMac: "00:00:00:00:00:00",
    };
    this.createFrame({
      source: pending.source,
      destinationMac: "ff:ff:ff:ff:ff:ff",
      etherType: ETHERNET_ARP_TYPE,
      payload,
      payloadSizeBytes: 28,
    });
    this.recordEvent("arp.request.sent", `ARP request sent for ${pending.targetIPv4}.`, {
      sourceDeviceId: source.device.id,
      sourceInterfaceId: source.networkInterface.id,
      details: { sourceIPv4: pending.sourceIPv4, targetIPv4: pending.targetIPv4 },
    });
  }

  private scheduleArpTimeout(pending: PendingArp): void {
    pending.timeoutToken += 1;
    this.schedule({
      type: "arp.timeout",
      key: pending.key,
      token: pending.timeoutToken,
    }, this.nowUs + ARP_REQUEST_TIMEOUT_US);
  }

  private handleArpTimeout(key: string, token: number): void {
    const pending = this.pendingArp.get(key);
    if (!pending || pending.timeoutToken !== token) {
      return;
    }
    if (pending.retryCount < MAX_ARP_RETRIES) {
      pending.retryCount += 1;
      this.recordEvent("arp.request.retry", `Retrying ARP resolution for ${pending.targetIPv4}.`, {
        sourceDeviceId: pending.source.deviceId,
        sourceInterfaceId: pending.source.interfaceId,
        details: { targetIPv4: pending.targetIPv4, retry: pending.retryCount + 1 },
      });
      this.sendArpRequest(pending);
      this.scheduleArpTimeout(pending);
      return;
    }
    this.pendingArp.delete(key);
    this.recordEvent("arp.resolution.failed", `No ARP response was received for ${pending.targetIPv4}.`, {
      sourceDeviceId: pending.source.deviceId,
      sourceInterfaceId: pending.source.interfaceId,
      details: { targetIPv4: pending.targetIPv4, requestsSent: MAX_ARP_RETRIES + 1 },
    });
    for (const ref of pending.attemptRefs) {
      this.completePingAttempt(
        ref.pingId,
        ref.attemptNumber,
        "failed",
        "ARP_RESOLUTION_TIMEOUT",
        `No device answered ARP resolution for ${pending.targetIPv4}.`,
      );
    }
  }

  private sendIcmpEchoRequest(job: PingJob, attemptNumber: number, destinationMac: string): void {
    const source = this.interfaceOwners.get(job.result.sourceInterfaceId);
    const sourceConfig = source?.networkInterface.ipv4;
    if (!source || !sourceConfig || !isValidUnicastMacAddress(source.networkInterface.macAddress)) {
      this.completePingAttempt(job.result.id, attemptNumber, "failed", "SOURCE_INTERFACE_UNAVAILABLE", "Source interface is unavailable.");
      return;
    }
    const identifier = `${job.result.id}/${attemptNumber}`;
    const payload = {
      protocol: "icmp" as const,
      sourceIPv4: sourceConfig.address,
      destinationIPv4: job.result.destinationIPv4,
      ttl: 64,
      type: "echo-request" as const,
      identifier,
      pingId: job.result.id,
      attemptNumber,
      payloadSizeBytes: job.payloadSizeBytes,
    };
    const attempt = job.result.attempts[attemptNumber - 1];
    job.result.attempts[attemptNumber - 1] = { ...attempt, status: "pending" };
    this.pingSentAt.set(pingAttemptKey(job.result.id, attemptNumber), this.nowUs);
    this.schedule({
      type: "ping.timeout",
      pingId: job.result.id,
      attemptNumber,
    }, this.nowUs + job.timeoutUs);
    this.createFrame({
      source: { deviceId: source.device.id, interfaceId: source.networkInterface.id },
      destinationMac,
      etherType: ETHERNET_IPV4_TYPE,
      payload,
      payloadSizeBytes: job.payloadSizeBytes + 28,
      pingId: job.result.id,
      attemptNumber,
    });
    this.recordEvent("icmp.echo-request.sent", `ICMP echo request sent to ${job.result.destinationIPv4}.`, {
      sourceDeviceId: source.device.id,
      sourceInterfaceId: source.networkInterface.id,
      pingId: job.result.id,
      details: { attemptNumber, destinationIPv4: job.result.destinationIPv4, payloadSizeBytes: job.payloadSizeBytes },
    });
  }

  private handlePingTimeout(pingId: string, attemptNumber: number): void {
    const attempt = this.pingJobs.get(pingId)?.result.attempts[attemptNumber - 1];
    if (!attempt || attempt.status !== "pending") {
      return;
    }
    this.completePingAttempt(pingId, attemptNumber, "failed", "REQUEST_TIMEOUT", "No ICMP echo reply was received before the timeout.");
  }

  private completePingAttempt(
    pingId: string,
    attemptNumber: number,
    status: "success" | "failed",
    errorCode: string | null,
    message: string | null,
    rttMs: number | null = null,
  ): void {
    const job = this.pingJobs.get(pingId);
    const prior = job?.result.attempts[attemptNumber - 1];
    if (!job || !prior || prior.status !== "pending") {
      return;
    }
    job.result.attempts[attemptNumber - 1] = { ...prior, status, errorCode, message, rttMs };
    this.pingSentAt.delete(pingAttemptKey(pingId, attemptNumber));
    if (status === "success") {
      job.result.receivedCount += 1;
    }
    if (job.result.attempts.every((candidate) => candidate.status !== "pending")) {
      job.result.status = "completed";
      job.result.completedAtUs = this.nowUs;
      const summary = `${job.result.receivedCount}/${job.result.attemptCount} replies received.`;
      this.recordEvent(
        "ping.completed",
        `Ping ${pingId} completed: ${summary}`,
        {
          sourceDeviceId: job.result.sourceDeviceId,
          sourceInterfaceId: job.result.sourceInterfaceId,
          pingId,
          details: {
            destinationIPv4: job.result.destinationIPv4,
            received: job.result.receivedCount,
            sent: job.result.attemptCount,
          },
        },
      );
    }
  }

  private createFrame(options: FrameOptions): EthernetFrame {
    this.nextFrameNumber += 1;
    const id = `frame-${this.nextFrameNumber.toString().padStart(7, "0")}`;
    const source = this.interfaceOwners.get(options.source.interfaceId);
    const sourceMac = source?.networkInterface.macAddress ?? "";
    const frame: EthernetFrame = {
      id,
      traceId: options.parentFrame?.traceId ?? id,
      sourceMac: normalizeMac(sourceMac),
      destinationMac: normalizeMac(options.destinationMac),
      etherType: options.etherType,
      payload: { ...options.payload },
      payloadSizeBytes: options.payloadSizeBytes,
      frameSizeBytes: getFrameSize(options.payloadSizeBytes),
      ingressInterfaceId: options.parentFrame?.ingressInterfaceId ?? null,
      egressInterfaceId: null,
      createdAtUs: this.nowUs,
      state: "created",
      hopCount: options.parentFrame?.hopCount ?? 0,
      associatedEventId: "",
      dropReason: null,
    };
    this.frames.set(id, frame);
    const event = this.recordEvent("ethernet.frame.created", `${getFrameKind(frame.payload)} created.`, {
      sourceDeviceId: source?.device.id ?? options.source.deviceId,
      sourceInterfaceId: options.source.interfaceId,
      frameId: id,
      pingId: options.pingId,
      details: {
        etherType: options.etherType,
        frameSizeBytes: frame.frameSizeBytes,
        destinationMac: frame.destinationMac,
      },
    });
    frame.associatedEventId = event.id;

    if (!source || source.device.id !== options.source.deviceId || source.networkInterface.interfaceType !== "ethernet") {
      this.dropFrame(frame, "Source interface is not a valid Ethernet interface.");
    } else if (!isValidUnicastMacAddress(source.networkInterface.macAddress)) {
      this.dropFrame(frame, "Source MAC address is not a valid unicast address.");
    } else if (!isValidDestinationMac(frame.destinationMac)) {
      this.dropFrame(frame, "Destination MAC address is malformed.");
    } else if (options.etherType !== ETHERNET_IPV4_TYPE && options.etherType !== ETHERNET_ARP_TYPE) {
      this.dropFrame(frame, `EtherType 0x${options.etherType.toString(16)} is not supported by this simulator.`);
    } else if (options.etherType === ETHERNET_IPV4_TYPE && options.payloadSizeBytes > DEFAULT_ETHERNET_MTU_BYTES) {
      this.dropFrame(frame, `IPv4 packet exceeds the modeled ${DEFAULT_ETHERNET_MTU_BYTES}-byte Ethernet MTU.`);
    } else if (
      (options.etherType === ETHERNET_ARP_TYPE && options.payload.protocol !== "arp") ||
      (options.etherType === ETHERNET_IPV4_TYPE && options.payload.protocol !== "icmp")
    ) {
      this.dropFrame(frame, "EtherType does not match the frame payload.");
    } else {
      this.schedule({
        type: "frame.transmit",
        frameId: frame.id,
        egress: options.source,
      }, this.nowUs);
    }
    this.trimFrameHistory();
    return frame;
  }

  private transmitFrame(frameId: string, egress: EndpointRef): void {
    const frame = this.frames.get(frameId);
    if (!frame || frame.state === "dropped") {
      return;
    }
    const source = this.interfaceOwners.get(egress.interfaceId);
    const link = this.interfaceLinks.get(endpointKey(egress));
    const remote = link ? this.getRemoteEndpoint(link, egress) : null;
    const physicalState = this.physicalNetwork.interfaces.get(egress.interfaceId);
    if (!source || source.device.id !== egress.deviceId || !link || !remote) {
      this.dropFrame(frame, "No supported Ethernet physical link is attached to the transmitting interface.");
      return;
    }
    if (
      !source.device.hardware.poweredOn ||
      !source.networkInterface.adminEnabled ||
      physicalState?.operational !== "up" ||
      physicalState.physicalLink !== "connected"
    ) {
      this.dropFrame(frame, `Interface "${source.networkInterface.name}" is not operational.`);
      return;
    }

    this.nextTransmissionNumber += 1;
    const transmissionId = `tx-${this.nextTransmissionNumber.toString().padStart(7, "0")}`;
    const transmission: InternalTransmission = {
      id: transmissionId,
      connectionId: link.connection.id,
      frameId,
      fromDeviceId: source.device.id,
      fromInterfaceId: source.networkInterface.id,
      toDeviceId: remote.deviceId,
      toInterfaceId: remote.interfaceId,
      progress: 0,
      packetKind: getFrameKind(frame.payload),
      pingId: frame.payload.protocol === "icmp" ? frame.payload.pingId : null,
      startedAtUs: this.nowUs,
      arrivesAtUs: this.nowUs + ETHERNET_LINK_DELAY_US,
    };
    this.transmissions.set(transmissionId, transmission);
    frame.state = "transmitting";
    frame.egressInterfaceId = source.networkInterface.id;
    const counter = this.counters.get(source.networkInterface.id);
    if (counter) {
      counter.transmittedFrames += 1;
      counter.transmittedBytes += frame.frameSizeBytes;
    }
    this.recordEvent("ethernet.frame.transmitted", `${getFrameKind(frame.payload)} transmitted on ${source.networkInterface.name}.`, {
      sourceDeviceId: source.device.id,
      sourceInterfaceId: source.networkInterface.id,
      destinationDeviceId: remote.deviceId,
      destinationInterfaceId: remote.interfaceId,
      connectionId: link.connection.id,
      frameId,
      pingId: transmission.pingId ?? undefined,
      details: { frameSizeBytes: frame.frameSizeBytes, destinationMac: frame.destinationMac },
    });
    for (let step = 1; step <= LINK_PROGRESS_STEPS; step += 1) {
      this.schedule({
        type: "frame.progress",
        transmissionId,
        progress: step / LINK_PROGRESS_STEPS,
      }, this.nowUs + Math.floor(ETHERNET_LINK_DELAY_US * step / LINK_PROGRESS_STEPS));
    }
    this.schedule({
      type: "frame.receive",
      frameId,
      transmissionId,
    }, transmission.arrivesAtUs);
  }

  private updateTransmissionProgress(transmissionId: string, progress: number): void {
    const transmission = this.transmissions.get(transmissionId);
    if (transmission) {
      transmission.progress = progress;
    }
  }

  private receiveFrame(frameId: string, transmissionId: string): void {
    const transmission = this.transmissions.get(transmissionId);
    const frame = this.frames.get(frameId);
    if (!transmission || !frame) {
      return;
    }
    this.transmissions.delete(transmissionId);
    const receiver = this.interfaceOwners.get(transmission.toInterfaceId);
    if (!receiver || receiver.device.id !== transmission.toDeviceId) {
      this.dropFrame(frame, "Receiving interface no longer exists.");
      return;
    }
    frame.state = "received";
    frame.ingressInterfaceId = receiver.networkInterface.id;
    frame.hopCount += 1;
    const counter = this.counters.get(receiver.networkInterface.id);
    if (counter) {
      counter.receivedFrames += 1;
      counter.receivedBytes += frame.frameSizeBytes;
    }
    this.recordEvent("ethernet.frame.received", `${getFrameKind(frame.payload)} received on ${receiver.networkInterface.name}.`, {
      sourceDeviceId: transmission.fromDeviceId,
      sourceInterfaceId: transmission.fromInterfaceId,
      destinationDeviceId: receiver.device.id,
      destinationInterfaceId: receiver.networkInterface.id,
      connectionId: transmission.connectionId,
      frameId,
      pingId: transmission.pingId ?? undefined,
      details: { frameSizeBytes: frame.frameSizeBytes, hopCount: frame.hopCount },
    });

    if (frame.hopCount > MAX_SWITCH_HOPS) {
      this.dropFrame(frame, `Frame exceeded the ${MAX_SWITCH_HOPS}-hop forwarding limit.`);
      return;
    }
    const linkState = this.physicalNetwork.interfaces.get(receiver.networkInterface.id);
    if (
      !receiver.device.hardware.poweredOn ||
      !receiver.networkInterface.adminEnabled ||
      linkState?.operational !== "up" ||
      linkState.physicalLink !== "connected"
    ) {
      this.dropFrame(frame, `Receiving interface "${receiver.networkInterface.name}" is not operational.`);
      return;
    }
    if (this.isLayer2Switch(receiver.device)) {
      this.forwardAtSwitch(frame, receiver);
      return;
    }
    this.processAtEndpoint(frame, receiver);
  }

  private forwardAtSwitch(frame: EthernetFrame, owner: InterfaceOwner): void {
    const ingress = frame.ingressInterfaceId;
    if (!ingress) {
      this.dropFrame(frame, "Switch received a frame without an ingress interface.");
      return;
    }
    const seenKey = `${frame.traceId}/${owner.device.id}/${ingress}`;
    if (this.seenSwitchIngress.has(seenKey)) {
      this.dropFrame(frame, "Forwarding loop detected for this Ethernet frame.");
      return;
    }
    this.seenSwitchIngress.add(seenKey);
    const macLearningEnabled = owner.device.kind === "ethernet-switch" &&
      owner.device.configuration.switching.macLearningEnabled !== false;
    if (macLearningEnabled) {
      this.learnMacAddress(owner.device.id, frame.sourceMac, ingress);
    }

    const table = this.switchTables.get(owner.device.id);
    const learnedDestination = table ? this.getLiveMacEntry(table, frame.destinationMac) : undefined;
    const availablePorts = owner.device.interfaces
      .filter((networkInterface) =>
        networkInterface.interfaceType === "ethernet" &&
        networkInterface.id !== ingress &&
        this.canTransmitFrom({ deviceId: owner.device.id, interfaceId: networkInterface.id }),
      )
      .map((networkInterface) => networkInterface.id);

    if (learnedDestination?.interfaceId === ingress) {
      frame.state = "completed";
      this.recordEvent("switch.frame.filtered", `Switch ${owner.device.name} filtered a frame learned on its ingress port.`, {
        sourceDeviceId: owner.device.id,
        sourceInterfaceId: ingress,
        frameId: frame.id,
        details: { destinationMac: frame.destinationMac },
      });
      return;
    }

    let egressPorts: string[];
    let forwardingMode: "known-unicast" | "flood";
    if (learnedDestination && availablePorts.includes(learnedDestination.interfaceId)) {
      egressPorts = [learnedDestination.interfaceId];
      forwardingMode = "known-unicast";
    } else {
      if (learnedDestination) {
        table?.delete(frame.destinationMac);
      }
      egressPorts = availablePorts;
      forwardingMode = "flood";
    }

    if (egressPorts.length === 0) {
      frame.state = "completed";
      this.recordEvent("switch.frame.no-egress", `Switch ${owner.device.name} had no eligible egress ports.`, {
        sourceDeviceId: owner.device.id,
        sourceInterfaceId: ingress,
        frameId: frame.id,
        details: { forwardingMode },
      });
      return;
    }
    frame.state = "forwarded";
    this.recordEvent("switch.frame.forwarded", `Switch ${owner.device.name} ${forwardingMode === "flood" ? "flooded" : "forwarded"} a frame.`, {
      sourceDeviceId: owner.device.id,
      sourceInterfaceId: ingress,
      frameId: frame.id,
      details: { forwardingMode, egressPortCount: egressPorts.length },
    });
    egressPorts.forEach((interfaceId, index) => {
      const egress = { deviceId: owner.device.id, interfaceId };
      const outgoing = egressPorts.length > 1 && index > 0
        ? this.cloneFrameForEgress(frame)
        : frame;
      this.schedule({ type: "frame.transmit", frameId: outgoing.id, egress }, this.nowUs);
    });
  }

  private cloneFrameForEgress(frame: EthernetFrame): EthernetFrame {
    this.nextFrameNumber += 1;
    const id = `frame-${this.nextFrameNumber.toString().padStart(7, "0")}`;
    const clone: EthernetFrame = {
      ...frame,
      id,
      payload: { ...frame.payload },
      state: "created",
      egressInterfaceId: null,
      createdAtUs: this.nowUs,
      associatedEventId: "",
      dropReason: null,
    };
    this.frames.set(id, clone);
    const event = this.recordEvent("ethernet.frame.replicated", `${getFrameKind(clone.payload)} replicated by a switch flood.`, {
      sourceDeviceId: frame.ingressInterfaceId
        ? this.interfaceOwners.get(frame.ingressInterfaceId)?.device.id
        : undefined,
      sourceInterfaceId: frame.ingressInterfaceId ?? undefined,
      frameId: id,
      pingId: clone.payload.protocol === "icmp" ? clone.payload.pingId : undefined,
      details: { traceId: clone.traceId, parentFrameId: frame.id },
    });
    clone.associatedEventId = event.id;
    this.trimFrameHistory();
    return clone;
  }

  private processAtEndpoint(frame: EthernetFrame, owner: InterfaceOwner): void {
    if (!isValidUnicastMacAddress(owner.networkInterface.macAddress)) {
      this.dropFrame(frame, "Receiving Ethernet interface has no valid unicast MAC address.");
      return;
    }
    const localMac = normalizeMac(owner.networkInterface.macAddress);
    const destinationMac = normalizeMac(frame.destinationMac);
    if (destinationMac !== localMac && !isBroadcastMac(destinationMac)) {
      this.dropFrame(frame, "Frame destination MAC does not match the receiving interface.");
      return;
    }
    if (frame.etherType === ETHERNET_ARP_TYPE && frame.payload.protocol === "arp") {
      this.processArpFrame(frame, owner, frame.payload);
      return;
    }
    if (frame.etherType === ETHERNET_IPV4_TYPE && frame.payload.protocol === "icmp") {
      this.processIcmpFrame(frame, owner, frame.payload);
      return;
    }
    this.dropFrame(frame, "Frame EtherType or payload is not supported.");
  }

  private processArpFrame(frame: EthernetFrame, owner: InterfaceOwner, arp: ArpPayload): void {
    if (normalizeMac(arp.senderMac) !== normalizeMac(frame.sourceMac)) {
      this.dropFrame(frame, "ARP sender hardware address does not match the Ethernet source MAC.");
      return;
    }
    if (arp.senderIPv4 !== "0.0.0.0" && isValidUnicastMacAddress(arp.senderMac)) {
      this.learnArpAddress(owner, arp.senderIPv4, arp.senderMac);
    }
    const localAddress = owner.networkInterface.ipv4?.address;
    const localMac = normalizeMac(owner.networkInterface.macAddress ?? "");
    if (arp.operation === "request") {
      this.recordEvent("arp.request.received", `ARP request for ${arp.targetIPv4} received.`, {
        sourceDeviceId: owner.device.id,
        sourceInterfaceId: owner.networkInterface.id,
        frameId: frame.id,
        details: { senderIPv4: arp.senderIPv4, targetIPv4: arp.targetIPv4 },
      });
      if (localAddress !== arp.targetIPv4 || !isValidUnicastMacAddress(owner.networkInterface.macAddress)) {
        return;
      }
      const reply: ArpPayload = {
        protocol: "arp",
        operation: "reply",
        senderIPv4: localAddress,
        targetIPv4: arp.senderIPv4,
        senderMac: owner.networkInterface.macAddress,
        targetMac: arp.senderMac,
      };
      this.createFrame({
        source: { deviceId: owner.device.id, interfaceId: owner.networkInterface.id },
        destinationMac: arp.senderMac,
        etherType: ETHERNET_ARP_TYPE,
        payload: reply,
        payloadSizeBytes: 28,
      });
      this.recordEvent("arp.reply.sent", `ARP reply sent for ${localAddress}.`, {
        sourceDeviceId: owner.device.id,
        sourceInterfaceId: owner.networkInterface.id,
        details: { targetIPv4: arp.senderIPv4 },
      });
      return;
    }

    if (arp.targetIPv4 !== localAddress || normalizeMac(arp.targetMac) !== localMac) {
      return;
    }
    const pending = this.pendingArp.get(arpKey(owner.device.id, owner.networkInterface.id, arp.senderIPv4));
    this.learnArpAddress(owner, arp.senderIPv4, arp.senderMac);
    if (!pending) {
      return;
    }
    this.pendingArp.delete(pending.key);
    this.queue = this.queue.filter((event) =>
      !(event.type === "arp.timeout" && event.key === pending.key),
    );
    this.recordEvent("arp.resolution.completed", `ARP resolved ${arp.senderIPv4} to ${normalizeMac(arp.senderMac)}.`, {
      sourceDeviceId: owner.device.id,
      sourceInterfaceId: owner.networkInterface.id,
      details: { ipv4Address: arp.senderIPv4, macAddress: normalizeMac(arp.senderMac) },
    });
    for (const ref of pending.attemptRefs) {
      const job = this.pingJobs.get(ref.pingId);
      if (job) {
        this.sendIcmpEchoRequest(job, ref.attemptNumber, normalizeMac(arp.senderMac));
      }
    }
  }

  private processIcmpFrame(
    frame: EthernetFrame,
    owner: InterfaceOwner,
    packet: Extract<EthernetFramePayload, { protocol: "icmp" }>,
  ): void {
    if (packet.ttl <= 0) {
      this.dropFrame(frame, "IPv4 TTL expired.");
      return;
    }
    if (owner.networkInterface.ipv4?.address !== packet.destinationIPv4) {
      this.dropFrame(frame, "IPv4 destination address does not match the receiving interface.");
      return;
    }
    if (!["pc", "server", "router"].includes(owner.device.kind)) {
      this.dropFrame(frame, `Device type "${owner.device.kind}" does not implement ICMP echo behavior.`);
      return;
    }
    if (packet.type === "echo-request") {
      this.recordEvent("icmp.echo-request.received", `ICMP echo request received by ${owner.device.name}.`, {
        sourceDeviceId: owner.device.id,
        sourceInterfaceId: owner.networkInterface.id,
        frameId: frame.id,
        pingId: packet.pingId,
        details: {
          sourceIPv4: packet.sourceIPv4,
          destinationIPv4: packet.destinationIPv4,
          attemptNumber: packet.attemptNumber,
        },
      });
      if (!isValidUnicastMacAddress(owner.networkInterface.macAddress)) {
        this.dropFrame(frame, "ICMP destination interface has no valid unicast MAC address.");
        return;
      }
      const reply = {
        ...packet,
        sourceIPv4: packet.destinationIPv4,
        destinationIPv4: packet.sourceIPv4,
        type: "echo-reply" as const,
      };
      this.createFrame({
        source: { deviceId: owner.device.id, interfaceId: owner.networkInterface.id },
        destinationMac: frame.sourceMac,
        etherType: ETHERNET_IPV4_TYPE,
        payload: reply,
        payloadSizeBytes: packet.payloadSizeBytes + 28,
        pingId: packet.pingId,
        attemptNumber: packet.attemptNumber,
      });
      this.recordEvent("icmp.echo-reply.sent", `ICMP echo reply sent by ${owner.device.name}.`, {
        sourceDeviceId: owner.device.id,
        sourceInterfaceId: owner.networkInterface.id,
        pingId: packet.pingId,
        details: { destinationIPv4: packet.sourceIPv4, attemptNumber: packet.attemptNumber },
      });
      return;
    }

    const job = this.pingJobs.get(packet.pingId);
    const attempt = job?.result.attempts[packet.attemptNumber - 1];
    if (
      !job ||
      !attempt ||
      attempt.status !== "pending" ||
      job.result.sourceInterfaceId !== owner.networkInterface.id ||
      packet.sourceIPv4 !== job.result.destinationIPv4
    ) {
      this.dropFrame(frame, "ICMP echo reply does not match a pending ping attempt.");
      return;
    }
    const timeoutEvent = this.queue.find((event) =>
      event.type === "ping.timeout" &&
      event.pingId === packet.pingId &&
      event.attemptNumber === packet.attemptNumber,
    );
    if (timeoutEvent) {
      this.queue = this.queue.filter((event) => event !== timeoutEvent);
    }
    const sentAtUs = this.pingSentAt.get(pingAttemptKey(packet.pingId, packet.attemptNumber)) ?? this.nowUs;
    const rttMs = (this.nowUs - sentAtUs) / 1000;
    this.pingSentAt.delete(pingAttemptKey(packet.pingId, packet.attemptNumber));
    this.recordEvent("icmp.echo-reply.received", `ICMP echo reply received from ${packet.sourceIPv4}.`, {
      sourceDeviceId: owner.device.id,
      sourceInterfaceId: owner.networkInterface.id,
      frameId: frame.id,
      pingId: packet.pingId,
      details: { attemptNumber: packet.attemptNumber, rttMs },
    });
    this.completePingAttempt(packet.pingId, packet.attemptNumber, "success", null, null, rttMs);
  }

  private learnArpAddress(owner: InterfaceOwner, ipv4Address: string, macAddress: string): void {
    if (parseIpv4Address(ipv4Address) === null || !isValidUnicastMacAddress(macAddress)) {
      return;
    }
    const key = arpKey(owner.device.id, owner.networkInterface.id, ipv4Address);
    const entry: InternalArpEntry = {
      deviceId: owner.device.id,
      interfaceId: owner.networkInterface.id,
      ipv4Address,
      macAddress: normalizeMac(macAddress),
      learnedAtUs: this.nowUs,
      expiresAtUs: this.nowUs + ARP_CACHE_AGING_TIME_US,
    };
    this.arpCache.set(key, entry);
    this.recordEvent("arp.cache.learned", `${owner.device.name} learned an ARP entry for ${ipv4Address}.`, {
      sourceDeviceId: owner.device.id,
      sourceInterfaceId: owner.networkInterface.id,
      details: { ipv4Address, macAddress: entry.macAddress },
    });
  }

  private getArpEntry(key: string): InternalArpEntry | undefined {
    const entry = this.arpCache.get(key);
    if (!entry) {
      return undefined;
    }
    if (entry.expiresAtUs <= this.nowUs) {
      this.arpCache.delete(key);
      this.recordEvent("arp.cache.expired", `ARP cache entry for ${entry.ipv4Address} expired.`, {
        sourceDeviceId: entry.deviceId,
        sourceInterfaceId: entry.interfaceId,
        details: { ipv4Address: entry.ipv4Address },
      });
      return undefined;
    }
    return entry;
  }

  private learnMacAddress(switchDeviceId: string, macAddress: string, interfaceId: string): void {
    if (!isValidUnicastMacAddress(macAddress)) {
      return;
    }
    let table = this.switchTables.get(switchDeviceId);
    if (!table) {
      table = new Map();
      this.switchTables.set(switchDeviceId, table);
    }
    const normalized = normalizeMac(macAddress);
    const previous = table.get(normalized);
    const entry: SwitchMacEntry = {
      switchDeviceId,
      macAddress: normalized,
      interfaceId,
      learnedAtUs: this.nowUs,
      expiresAtUs: this.nowUs + MAC_TABLE_AGING_TIME_US,
    };
    table.set(normalized, entry);
    if (!previous || previous.interfaceId !== interfaceId) {
      this.recordEvent(previous ? "switch.mac.moved" : "switch.mac.learned", `Switch learned ${normalized} on interface ${interfaceId}.`, {
        sourceDeviceId: switchDeviceId,
        sourceInterfaceId: interfaceId,
        details: { macAddress: normalized, previousInterfaceId: previous?.interfaceId ?? null },
      });
    }
  }

  private getLiveMacEntry(table: Map<string, SwitchMacEntry>, macAddress: string): SwitchMacEntry | undefined {
    const normalized = normalizeMac(macAddress);
    const entry = table.get(normalized);
    if (!entry) {
      return undefined;
    }
    if (entry.expiresAtUs <= this.nowUs) {
      table.delete(normalized);
      this.recordEvent("switch.mac.aged", `Switch MAC entry for ${normalized} aged out.`, {
        sourceDeviceId: entry.switchDeviceId,
        sourceInterfaceId: entry.interfaceId,
        details: { macAddress: normalized },
      });
      return undefined;
    }
    return entry;
  }

  private expireRuntimeCaches(): void {
    for (const [switchId, table] of this.switchTables) {
      for (const [macAddress, entry] of table) {
        if (entry.expiresAtUs <= this.nowUs) {
          table.delete(macAddress);
          this.recordEvent("switch.mac.aged", `Switch MAC entry for ${macAddress} aged out.`, {
            sourceDeviceId: switchId,
            sourceInterfaceId: entry.interfaceId,
            details: { macAddress },
          });
        }
      }
    }
    for (const [key, entry] of this.arpCache) {
      if (entry.expiresAtUs <= this.nowUs) {
        this.arpCache.delete(key);
        this.recordEvent("arp.cache.expired", `ARP cache entry for ${entry.ipv4Address} expired.`, {
          sourceDeviceId: entry.deviceId,
          sourceInterfaceId: entry.interfaceId,
          details: { ipv4Address: entry.ipv4Address },
        });
      }
    }
  }

  private canTransmitFrom(endpoint: EndpointRef): boolean {
    const owner = this.interfaceOwners.get(endpoint.interfaceId);
    const state = this.physicalNetwork.interfaces.get(endpoint.interfaceId);
    return Boolean(
      owner &&
      owner.device.id === endpoint.deviceId &&
      owner.device.hardware.poweredOn &&
      owner.networkInterface.interfaceType === "ethernet" &&
      owner.networkInterface.adminEnabled &&
      isValidUnicastMacAddress(owner.networkInterface.macAddress) &&
      state?.availability === "available" &&
      state.operational === "up" &&
      state.physicalLink === "connected" &&
      this.interfaceLinks.has(endpointKey(endpoint)),
    );
  }

  private isLayer2Switch(device: NetworkDevice): boolean {
    return device.kind === "ethernet-switch" &&
      getDeviceModel(device.modelId).capabilities.includes("layer-2-switching");
  }

  private getRemoteEndpoint(link: InterfaceLink, local: EndpointRef): EndpointRef | null {
    if (endpointKey(link.endpointA) === endpointKey(local)) {
      return link.endpointB;
    }
    if (endpointKey(link.endpointB) === endpointKey(local)) {
      return link.endpointA;
    }
    return null;
  }

  private dropFrame(frame: EthernetFrame, reason: string): void {
    if (frame.state === "dropped") {
      return;
    }
    frame.state = "dropped";
    frame.dropReason = reason;
    this.recordEvent("ethernet.frame.dropped", `${getFrameKind(frame.payload)} dropped: ${reason}`, {
      frameId: frame.id,
      pingId: frame.payload.protocol === "icmp" ? frame.payload.pingId : undefined,
      sourceDeviceId: frame.egressInterfaceId
        ? this.interfaceOwners.get(frame.egressInterfaceId)?.device.id
        : undefined,
      sourceInterfaceId: frame.egressInterfaceId ?? undefined,
      details: { reason, etherType: frame.etherType },
    });
  }

  private recordEvent(
    type: string,
    description: string,
    fields: {
      sourceDeviceId?: string;
      sourceInterfaceId?: string;
      destinationDeviceId?: string;
      destinationInterfaceId?: string;
      connectionId?: string;
      frameId?: string;
      pingId?: string;
      details?: Readonly<Record<string, string | number | boolean | null>>;
    } = {},
  ): SimulationEvent {
    this.nextEventSequence += 1;
    const event: SimulationEvent = {
      id: `event-${this.nextEventSequence.toString().padStart(8, "0")}`,
      sequenceNumber: this.nextEventSequence,
      timestampUs: this.nowUs,
      type,
      description,
      ...fields,
      details: { ...fields.details },
    };
    this.eventHistory.push(event);
    if (this.eventHistory.length > MAX_EVENT_HISTORY) {
      this.eventHistory.splice(0, this.eventHistory.length - MAX_EVENT_HISTORY);
    }
    return event;
  }

  private trimFrameHistory(): void {
    if (this.frames.size <= MAX_FRAME_HISTORY) {
      return;
    }
    const activeFrameIds = new Set([...this.transmissions.values()].map((transmission) => transmission.frameId));
    for (const [frameId, frame] of this.frames) {
      if (this.frames.size <= MAX_FRAME_HISTORY) {
        break;
      }
      if (!activeFrameIds.has(frameId) && ["completed", "dropped", "received", "forwarded"].includes(frame.state)) {
        this.frames.delete(frameId);
      }
    }
  }

  private getMacTableSnapshot(): MacTableEntry[] {
    const entries: MacTableEntry[] = [];
    for (const table of this.switchTables.values()) {
      for (const entry of table.values()) {
        if (entry.expiresAtUs > this.nowUs) {
          entries.push({ ...entry, vlanId: null });
        }
      }
    }
    return entries;
  }

  private getArpCacheSnapshot(): ArpCacheEntry[] {
    return [...this.arpCache.values()]
      .filter((entry) => entry.expiresAtUs > this.nowUs)
      .map((entry) => ({ ...entry }));
  }
}

function clonePingResult(result: PingResult): PingResult {
  return {
    ...result,
    attempts: result.attempts.map((attempt: PingAttemptResult) => ({ ...attempt })),
  };
}
