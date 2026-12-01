import { useEffect, useState, type FormEvent } from "react";
import {
  setInterfaceIpv4Command,
  setInterfaceIpv4ModeCommand,
} from "../../domain/commands/projectCommands";
import type { NetworkInterface, ProjectDocument } from "../../domain/project/types";
import { useProjectStore } from "../../state/projectStore";

export function InterfaceIpv4Editor({
  deviceId,
  networkInterface,
}: {
  deviceId: string;
  networkInterface: NetworkInterface;
}) {
  const [address, setAddress] = useState(networkInterface.ipv4?.address ?? "");
  const [prefixLength, setPrefixLength] = useState(networkInterface.ipv4?.prefixLength.toString() ?? "");
  const [defaultGateway, setDefaultGateway] = useState(networkInterface.ipv4?.defaultGateway ?? "");
  const [dnsServer, setDnsServer] = useState(networkInterface.ipv4?.dnsServer ?? "");
  const [mode, setMode] = useState(networkInterface.ipv4Mode ?? "static");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setAddress(networkInterface.ipv4?.address ?? "");
    setPrefixLength(networkInterface.ipv4?.prefixLength.toString() ?? "");
    setDefaultGateway(networkInterface.ipv4?.defaultGateway ?? "");
    setDnsServer(networkInterface.ipv4?.dnsServer ?? "");
    setMode(networkInterface.ipv4Mode ?? "static");
    setErrorMessage(null);
  }, [
    networkInterface.ipv4?.address,
    networkInterface.ipv4?.prefixLength,
    networkInterface.ipv4?.defaultGateway,
    networkInterface.ipv4?.dnsServer,
    networkInterface.ipv4Mode,
  ]);

  function changeMode(nextMode: "static" | "dhcp") {
    try {
      useProjectStore.getState().executeProjectCommand((project) =>
        setInterfaceIpv4ModeCommand(project, deviceId, networkInterface.id, nextMode),
      );
      setMode(nextMode);
      if (nextMode === "dhcp") {
        setAddress("");
        setPrefixLength("");
        setDefaultGateway("");
        setDnsServer("");
      }
      setErrorMessage(null);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "The IPv4 addressing mode could not be changed.");
    }
  }

  function applyConfiguration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode === "dhcp") {
      return;
    }
    try {
      if (address.trim() && !prefixLength.trim()) {
        setErrorMessage("Enter an IPv4 prefix length between 0 and 32.");
        return;
      }
      const ipv4 = address.trim()
        ? {
            address: address.trim(),
            prefixLength: Number(prefixLength),
            ...(defaultGateway.trim() ? { defaultGateway: defaultGateway.trim() } : {}),
            ...(dnsServer.trim() ? { dnsServer: dnsServer.trim() } : {}),
          }
        : null;
      if (!ipv4 && (prefixLength.trim() || defaultGateway.trim() || dnsServer.trim())) {
        setErrorMessage("Enter an IPv4 address or clear the prefix, gateway, and DNS fields.");
        return;
      }
      useProjectStore.getState().executeProjectCommand((project: ProjectDocument) =>
        setInterfaceIpv4Command(project, deviceId, networkInterface.id, ipv4),
      );
      setErrorMessage(null);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "The IPv4 configuration could not be applied.");
    }
  }

  return (
    <form className="interface-ipv4-editor" onSubmit={applyConfiguration}>
      <div className="interface-ipv4-editor-heading">IPv4 configuration</div>
      <label className="interface-ipv4-mode">
        <span>Addressing mode</span>
        <select
          className="text-input"
          aria-label={`IPv4 addressing mode for ${networkInterface.name}`}
          value={mode}
          onChange={(event) => changeMode(event.currentTarget.value === "dhcp" ? "dhcp" : "static")}
        >
          <option value="dhcp">DHCP</option>
          <option value="static">Static</option>
        </select>
      </label>
      {mode === "dhcp" && (
        <p className="interface-ipv4-dhcp-status" role="status">
          {networkInterface.ipv4Mode === "dhcp" && networkInterface.ipv4
            ? `DHCP lease: ${networkInterface.ipv4.address}/${networkInterface.ipv4.prefixLength}`
            : "Waiting for a DHCP server. No lease is currently assigned."}
        </p>
      )}
      <div className="interface-ipv4-editor-fields">
        <label>
          <span>Address</span>
          <input
            className="text-input"
            aria-label={`IPv4 address for ${networkInterface.name}`}
            value={address}
            onChange={(event) => setAddress(event.currentTarget.value)}
            placeholder={mode === "static" ? "192.0.2.10" : ""}
            inputMode="decimal"
            disabled={mode === "dhcp"}
          />
        </label>
        <label>
          <span>Prefix</span>
          <input
            className="text-input"
            aria-label={`IPv4 prefix length for ${networkInterface.name}`}
            type="number"
            min={0}
            max={32}
            step={1}
            value={prefixLength}
            onChange={(event) => setPrefixLength(event.currentTarget.value)}
            placeholder={mode === "static" ? "24" : ""}
            disabled={mode === "dhcp"}
          />
        </label>
        <label className="interface-ipv4-gateway">
          <span>Default gateway (optional)</span>
          <input
            className="text-input"
            aria-label={`IPv4 default gateway for ${networkInterface.name}`}
            value={defaultGateway}
            onChange={(event) => setDefaultGateway(event.currentTarget.value)}
            placeholder={mode === "static" ? "192.0.2.1" : ""}
            inputMode="decimal"
            disabled={mode === "dhcp"}
          />
        </label>
        <label className="interface-ipv4-gateway">
          <span>DNS server (optional)</span>
          <input
            className="text-input"
            aria-label={`IPv4 DNS server for ${networkInterface.name}`}
            value={dnsServer}
            onChange={(event) => setDnsServer(event.currentTarget.value)}
            placeholder={mode === "static" ? "192.0.2.53" : ""}
            inputMode="decimal"
            disabled={mode === "dhcp"}
          />
        </label>
      </div>
      {errorMessage && <p className="interface-ipv4-error" role="alert">{errorMessage}</p>}
      {mode === "static" && (
        <div className="interface-ipv4-editor-actions">
          <button className="button button-primary button-compact" type="submit">Apply IPv4</button>
          {networkInterface.ipv4 && (
          <button
            className="button button-quiet button-compact"
            type="button"
            onClick={() => {
              try {
                useProjectStore.getState().executeProjectCommand((project) =>
                  setInterfaceIpv4Command(project, deviceId, networkInterface.id, null),
                );
                setErrorMessage(null);
              } catch (error) {
                setErrorMessage(error instanceof Error ? error.message : "The IPv4 configuration could not be cleared.");
              }
            }}
          >
            Clear
          </button>
          )}
        </div>
      )}
    </form>
  );
}
