// This desktop's NordVPN Meshnet address (docs/specs/2026-12-01-mobile-view-over-meshnet.md, Finding the Meshnet
// address). Meshnet gives each device an IPv4 address in 100.64.0.0/10. On Windows and Linux it sits on an interface
// named NordLynx; on macOS it's a `utun`, so without that name the first address in the range wins. A connected VPN
// without Meshnet gives NordLynx a 10.x address, which never counts.
import { networkInterfaces, type NetworkInterfaceInfo } from "node:os";

type Interfaces = NodeJS.Dict<NetworkInterfaceInfo[]>;

/** Whether `address` is an IPv4 address in 100.64.0.0/10 (100.64.0.0 – 100.127.255.255). */
export function inMeshnetRange(address: string): boolean {
  const parts = address.split(".");
  if (parts.length !== 4 || !parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255)) return false;
  const [a, b] = parts.map(Number) as [number, number];
  return a === 100 && b >= 64 && b <= 127;
}

const isIpv4 = (info: NetworkInterfaceInfo) => info.family === "IPv4" || (info.family as unknown) === 4;

/**
 * The Meshnet IPv4 address, or null when Meshnet isn't up. Pure: pass the interfaces to test it.
 *
 * When an interface is named NordLynx, only its address counts: NordVPN connected without Meshnet (10.x), or
 * disconnected (a link-local address), means Meshnet isn't up, even with Tailscale or a carrier-NAT address elsewhere
 * in 100.64.0.0/10. Only when no interface has that name, as on macOS, does the first address in the range count.
 */
export function meshnetAddress(interfaces: Interfaces = networkInterfaces()): string | null {
  const entries = Object.entries(interfaces);
  const nordlynx = entries.filter(([name]) => name.toLowerCase().includes("nordlynx"));
  return (
    (nordlynx.length > 0 ? nordlynx : entries)
      .flatMap(([, infos]) => infos ?? [])
      .find((info) => isIpv4(info) && inMeshnetRange(info.address))?.address ?? null
  );
}
