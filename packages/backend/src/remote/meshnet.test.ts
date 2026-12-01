// Finding the Meshnet address (docs/specs/2026-12-01-mobile-view-over-meshnet.md, Finding the Meshnet address).
import type { NetworkInterfaceInfo } from "node:os";
import { describe, expect, it } from "vitest";
import { inMeshnetRange, meshnetAddress } from "./meshnet";

const v4 = (address: string): NetworkInterfaceInfo => ({
  address, family: "IPv4", netmask: "255.192.0.0", mac: "00:00:00:00:00:00", internal: false, cidr: `${address}/10`,
});
const v6 = (address: string): NetworkInterfaceInfo => ({
  address, family: "IPv6", netmask: "ffff:ffff:ffff:ffff::", mac: "00:00:00:00:00:00", internal: false,
  cidr: `${address}/64`, scopeid: 0,
});

describe("meshnetAddress", () => {
  it("picks NordLynx's 100.64.0.0/10 IPv4, whatever its case, over another interface's", () => {
    expect(meshnetAddress({
      "Tailscale": [v4("100.101.1.2")],
      "Ethernet": [v4("192.168.1.20")],
      "NordLynx": [v6("fe80::1"), v4("100.74.12.9")],
    })).toBe("100.74.12.9");
    expect(meshnetAddress({ nordlynx: [v4("100.127.255.254")] })).toBe("100.127.255.254");
  });

  it("falls back to the first 100.64/10 address when no interface is NordLynx, as macOS's utun", () => {
    expect(meshnetAddress({
      en0: [v4("192.168.1.20")],
      utun4: [v6("fe80::2"), v4("100.88.3.4")],
      utun5: [v4("100.99.9.9")],
    })).toBe("100.88.3.4");
  });

  it("ignores NordLynx's 10.x (a VPN without Meshnet), 100.128.x, 100.63.x and IPv6", () => {
    expect(meshnetAddress({ NordLynx: [v4("10.5.0.2"), v6("fd00::1")] })).toBeNull();
    expect(meshnetAddress({ eth0: [v4("100.128.0.1"), v4("100.63.255.255")] })).toBeNull();
  });

  it("counts only NordLynx when it's there: without its Meshnet address, another interface's 100.64/10 doesn't count", () => {
    expect(meshnetAddress({ NordLynx: [v4("10.5.0.2")], Tailscale: [v4("100.101.1.2")] })).toBeNull();
    expect(meshnetAddress({ NordLynx: [v4("169.254.10.20")], eth0: [v4("100.64.3.7")] })).toBeNull();
    expect(meshnetAddress({ NordLynx: [], utun3: [v4("100.88.3.4")] })).toBeNull();
  });

  it("is null with no such address, and with no interfaces", () => {
    expect(meshnetAddress({ lo: [v4("127.0.0.1")], en0: [v4("192.168.1.20")] })).toBeNull();
    expect(meshnetAddress({})).toBeNull();
  });

  it("reads the machine's own interfaces by default without throwing", () => {
    const found = meshnetAddress();
    expect(found === null || inMeshnetRange(found)).toBe(true);
  });
});

describe("inMeshnetRange", () => {
  it("is 100.64.0.0 to 100.127.255.255 only, on well-formed IPv4", () => {
    expect(inMeshnetRange("100.64.0.0")).toBe(true);
    expect(inMeshnetRange("100.127.255.255")).toBe(true);
    expect(inMeshnetRange("100.63.255.255")).toBe(false);
    expect(inMeshnetRange("100.128.0.0")).toBe(false);
    expect(inMeshnetRange("100.64.0")).toBe(false);
    expect(inMeshnetRange("100.64.0.256")).toBe(false);
    expect(inMeshnetRange("::ffff:100.64.0.1")).toBe(false);
  });
});
