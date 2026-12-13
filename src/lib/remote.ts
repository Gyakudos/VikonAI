import "server-only";

import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";

import { readRemoteSetting } from "@/lib/settings";
import type { RemoteInfo, RemoteUrl, TailscaleState } from "@/lib/types";

const TAILSCALE_TIMEOUT_MS = 1500;
const TAILSCALE_CACHE_MS = 30_000;

function tailscaleCandidates(): string[] {
  const candidates = [
    process.env.TAILSCALE_BIN,
    "tailscale",
    process.env.ProgramFiles
      ? `${process.env.ProgramFiles}\\Tailscale\\tailscale.exe`
      : undefined,
    process.env["ProgramFiles(x86)"]
      ? `${process.env["ProgramFiles(x86)"]}\\Tailscale\\tailscale.exe`
      : undefined,
    "C:\\Program Files\\Tailscale\\tailscale.exe",
  ];
  return Array.from(
    new Set(candidates.filter((value): value is string => Boolean(value))),
  );
}

function execText(command: string, args: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      {
        timeout: TAILSCALE_TIMEOUT_MS,
        windowsHide: true,
        maxBuffer: 2 * 1024 * 1024,
      },
      (error, stdout) => {
        const text = String(stdout ?? "").trim();
        if (text) {
          resolve(text);
          return;
        }
        resolve(error ? null : text || null);
      },
    );
  });
}

async function runTailscale(args: string[]): Promise<string | null> {
  for (const command of tailscaleCandidates()) {
    const output = await execText(command, args);
    if (output) return output;
  }
  return null;
}

let cachedTailscale: { expires: number; value: TailscaleState } | null = null;

/**
 * Reads the local Tailscale client once per cache window. The CLI is the only
 * reliable source for the MagicDNS name, and it is cheap (~40 ms) when running.
 */
async function readTailscale(): Promise<TailscaleState> {
  if (cachedTailscale && cachedTailscale.expires > Date.now()) {
    return cachedTailscale.value;
  }

  const [ipOutput, statusOutput] = await Promise.all([
    runTailscale(["ip", "-4"]),
    runTailscale(["status", "--json"]),
  ]);

  let hostName: string | null = null;
  let dnsName: string | null = null;
  let ip: string | null =
    ipOutput?.split(/\s+/).find((value) => /^\d{1,3}(\.\d{1,3}){3}$/.test(value)) ??
    null;
  let running = false;

  if (statusOutput) {
    try {
      const status = JSON.parse(statusOutput) as {
        BackendState?: string;
        Self?: {
          HostName?: string;
          DNSName?: string;
          TailscaleIPs?: string[];
        };
      };
      const self = status.Self;
      running = status.BackendState === "Running";
      hostName = self?.HostName?.trim() || null;
      dnsName = self?.DNSName?.replace(/\.$/, "") || null;
      ip =
        ip ??
        self?.TailscaleIPs?.find((value) => /^\d{1,3}(\.\d{1,3}){3}$/.test(value)) ??
        null;
    } catch {
      // A malformed status response should not break the dialog.
    }
  }

  const installed =
    Boolean(ipOutput || statusOutput) ||
    tailscaleCandidates().some((command) => {
      try {
        return command !== "tailscale" && fs.existsSync(command);
      } catch {
        return false;
      }
    });

  const value: TailscaleState = {
    installed,
    running: running && Boolean(ip),
    hostName,
    dnsName,
    ip,
  };

  cachedTailscale = { expires: Date.now() + TAILSCALE_CACHE_MS, value };
  return value;
}

function isTailscaleAddress(address: string): boolean {
  const [first, second] = address.split(".").map(Number);
  // Tailscale hands out addresses from the 100.64.0.0/10 CGNAT range.
  return first === 100 && second >= 64 && second <= 127;
}

function lanAddresses(): Array<{ name: string; address: string }> {
  const results: Array<{ name: string; address: string }> = [];

  for (const [name, entries] of Object.entries(os.networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (String(entry.family) !== "IPv4" || entry.internal) continue;
      if (entry.address.startsWith("169.254.")) continue;
      if (isTailscaleAddress(entry.address)) continue;
      results.push({ name, address: entry.address });
    }
  }

  return results;
}

/**
 * Snapshot for the Mobile access dialog. The URLs are computed even while
 * remote mode is off so the user can see what the address will be.
 */
export async function remoteInfo(): Promise<RemoteInfo> {
  const setting = readRemoteSetting();
  const tailscale = await readTailscale();
  const urls: RemoteUrl[] = [];

  const add = (kind: RemoteUrl["kind"], label: string, host: string) => {
    const url = `http://${host}:${setting.port}`;
    if (!urls.some((entry) => entry.url === url)) {
      urls.push({ kind, label, url });
    }
  };

  if (tailscale.dnsName) {
    add("tailscale-dns", "Tailscale name", tailscale.dnsName);
  }
  if (tailscale.ip) {
    add("tailscale", "Tailscale IP", tailscale.ip);
  }
  for (const lan of lanAddresses()) {
    add("lan", `LAN · ${lan.name}`, lan.address);
  }

  return {
    enabled: setting.enabled,
    active:
      process.env.VIKON_REMOTE_ACTIVE === "1" ||
      process.env.VIKON_REMOTE === "1",
    envOverride: setting.envOverride,
    port: setting.port,
    urls,
    tailscale,
  };
}
