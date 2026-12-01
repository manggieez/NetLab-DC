import type { ComponentType } from "react";
import {
  Cable,
  Computer,
  EthernetPort,
  Network,
  Phone,
  PhoneCall,
  Router,
  Server,
  Terminal,
  type LucideProps,
} from "lucide-react";

type DeviceIcon = ComponentType<LucideProps>;

function TelephoneWallJack({ size = 16, strokeWidth = 1.8, ...props }: LucideProps) {
  return (
    <svg
      {...props}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 3.75h14A1.25 1.25 0 0 1 20.25 5v14A1.25 1.25 0 0 1 19 20.25H5A1.25 1.25 0 0 1 3.75 19V5A1.25 1.25 0 0 1 5 3.75Z" />
      <path d="M8 9v2M12 9v2M16 9v2M8 15h8v3H8zM10 15v-2h4v2" />
    </svg>
  );
}

function CoaxWallJack({ size = 16, strokeWidth = 1.8, ...props }: LucideProps) {
  return (
    <svg
      {...props}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 3.75h14A1.25 1.25 0 0 1 20.25 5v14A1.25 1.25 0 0 1 19 20.25H5A1.25 1.25 0 0 1 3.75 19V5A1.25 1.25 0 0 1 5 3.75Z" />
      <circle cx="12" cy="12" r="4.25" />
      <circle cx="12" cy="12" r="1.25" />
      <path d="M12 16.25v2" />
    </svg>
  );
}

export const deviceIconRegistry: Readonly<Record<string, DeviceIcon>> = {
  "router-basic-v1": Router,
  "switch-l2-basic-v1": EthernetPort,
  "switch-l3-basic-v1": Network,
  "pc-basic-v1": Computer,
  "server-basic-v1": Server,
  "analog-phone-basic-v1": Phone,
  "telephone-socket-basic-v1": TelephoneWallJack,
  "voice-gateway-basic-v1": PhoneCall,
  "console-terminal-basic-v1": Terminal,
  "cable-modem-basic-v1": Cable,
  "coax-outlet-basic-v1": CoaxWallJack,
};

export function getDeviceIcon(modelId: string): DeviceIcon {
  const icon = deviceIconRegistry[modelId];
  if (!icon) {
    throw new Error(`No device palette icon is registered for "${modelId}".`);
  }
  return icon;
}
