export type SimulationStatus = "idle" | "running" | "paused" | "completed";
export type EthernetFrameState = "created" | "transmitting" | "received" | "forwarded" | "completed" | "dropped";
export type SimulationPacketKind = "ARP request" | "ARP reply" | "ICMP echo request" | "ICMP echo reply" | "Ethernet frame";

export type ArpPayload = {
  protocol: "arp";
  operation: "request" | "reply";
  senderIPv4: string;
  targetIPv4: string;
  senderMac: string;
  targetMac: string;
};

export type IcmpPayload = {
  protocol: "icmp";
  sourceIPv4: string;
  destinationIPv4: string;
  ttl: number;
  type: "echo-request" | "echo-reply";
  identifier: string;
  pingId: string;
  attemptNumber: number;
  payloadSizeBytes: number;
};

export type EthernetFramePayload = ArpPayload | IcmpPayload | {
  protocol: "opaque";
  data: string;
};

export interface EthernetFrame {
  id: string;
  traceId: string;
  sourceMac: string;
  destinationMac: string;
  etherType: number;
  payload: EthernetFramePayload;
  payloadSizeBytes: number;
  frameSizeBytes: number;
  ingressInterfaceId: string | null;
  egressInterfaceId: string | null;
  createdAtUs: number;
  state: EthernetFrameState;
  hopCount: number;
  associatedEventId: string;
  dropReason: string | null;
}

export interface SimulationEvent {
  id: string;
  sequenceNumber: number;
  timestampUs: number;
  type: string;
  description: string;
  sourceDeviceId?: string;
  sourceInterfaceId?: string;
  destinationDeviceId?: string;
  destinationInterfaceId?: string;
  connectionId?: string;
  frameId?: string;
  pingId?: string;
  details: Readonly<Record<string, string | number | boolean | null>>;
}

export interface SimulationTransmission {
  id: string;
  connectionId: string;
  frameId: string;
  fromDeviceId: string;
  fromInterfaceId: string;
  toDeviceId: string;
  toInterfaceId: string;
  progress: number;
  packetKind: SimulationPacketKind;
  pingId: string | null;
}

export interface PingAttemptResult {
  attemptNumber: number;
  status: "pending" | "success" | "failed";
  rttMs: number | null;
  errorCode: string | null;
  message: string | null;
}

export interface PingResult {
  id: string;
  sourceDeviceId: string;
  sourceInterfaceId: string;
  destinationIPv4: string;
  status: "pending" | "completed";
  attemptCount: number;
  receivedCount: number;
  attempts: PingAttemptResult[];
  startedAtUs: number;
  completedAtUs: number | null;
}

export interface InterfaceTrafficCounters {
  interfaceId: string;
  transmittedFrames: number;
  receivedFrames: number;
  transmittedBytes: number;
  receivedBytes: number;
}

export interface MacTableEntry {
  switchDeviceId: string;
  macAddress: string;
  interfaceId: string;
  learnedAtUs: number;
  expiresAtUs: number;
  vlanId: null;
}

export interface ArpCacheEntry {
  deviceId: string;
  interfaceId: string;
  ipv4Address: string;
  macAddress: string;
  learnedAtUs: number;
  expiresAtUs: number;
}

export interface SimulationSnapshot {
  status: SimulationStatus;
  nowUs: number;
  pendingEventCount: number;
  events: readonly SimulationEvent[];
  frames: readonly EthernetFrame[];
  activeTransmissions: readonly SimulationTransmission[];
  pingResults: readonly PingResult[];
  interfaceCounters: readonly InterfaceTrafficCounters[];
  macTable: readonly MacTableEntry[];
  arpCache: readonly ArpCacheEntry[];
}

export interface SendPingCommand {
  sourceDeviceId: string;
  sourceInterfaceId: string;
  destinationIPv4: string;
  count?: number;
  intervalMs?: number;
  timeoutMs?: number;
  payloadSizeBytes?: number;
}

export interface SendEthernetFrameCommand {
  sourceDeviceId: string;
  sourceInterfaceId: string;
  destinationMac: string;
  etherType: number;
  payload?: string;
  payloadSizeBytes?: number;
}
