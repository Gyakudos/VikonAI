import "server-only";

import {
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

import { PROVIDER_CATALOG, type CredentialKey } from "@/lib/providers/catalog";
import type { ApiKeySource, ProviderId } from "@/lib/types";

interface StoredCustom {
  baseUrl?: unknown;
  apiKey?: unknown;
  models?: unknown;
}

interface StoredProvider {
  apiKey?: unknown;
  apiSecret?: unknown;
  baseUrl?: unknown;
  models?: unknown;
}

interface StoredRemote {
  enabled?: unknown;
  port?: unknown;
}

interface StoredConfig {
  version?: unknown;
  provider?: unknown;
  lumaApiKey?: unknown;
  custom?: StoredCustom;
  providers?: Record<string, StoredProvider | undefined>;
  remote?: StoredRemote;
}

export interface KeyState {
  key?: string;
  source: ApiKeySource;
  envOverride: boolean;
  configPath: string;
}

export interface CustomState extends KeyState {
  baseUrl?: string;
  models: string[];
}

export interface CredentialState {
  apiKey?: string;
  apiSecret?: string;
  baseUrl?: string;
  models: string[];
  source: ApiKeySource;
  envOverride: boolean;
  configPath: string;
}

export const DEFAULT_CUSTOM_MODELS = ["wan-2.2"];
export const DEFAULT_REMOTE_PORT = 43110;

const CONFIG_FILENAME = "config.json";
const CONFIG_VERSION = 2;

/**
 * Where the desktop shell stores local settings. Electron passes
 * VIKON_CONFIG_DIR (the OS app-data folder); plain `next dev` falls back to a
 * gitignored folder inside the project.
 */
export function configDir(): string {
  const override = process.env.VIKON_CONFIG_DIR?.trim();
  if (override) return override;
  return path.join(process.cwd(), ".vikon");
}

export function configPath(): string {
  return path.join(configDir(), CONFIG_FILENAME);
}

function env(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value || undefined;
}

function readRaw(): StoredConfig {
  try {
    const raw = readFileSync(configPath(), "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      return parsed as StoredConfig;
    }
    return {};
  } catch {
    return {};
  }
}

function writeRaw(config: StoredConfig): void {
  const dir = configDir();
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const target = configPath();
  const temp = `${target}.tmp`;
  const payload = `${JSON.stringify({ version: CONFIG_VERSION, ...config }, null, 2)}\n`;
  writeFileSync(temp, payload, { encoding: "utf8", mode: 0o600 });
  renameSync(temp, target);
}

function isEmptyConfig(config: StoredConfig): boolean {
  return (
    !config.lumaApiKey &&
    !config.custom &&
    !config.provider &&
    !config.remote &&
    (!config.providers || Object.keys(config.providers).length === 0)
  );
}

function persist(config: StoredConfig): void {
  if (isEmptyConfig(config)) {
    rmSync(configPath(), { force: true });
    return;
  }
  writeRaw(config);
}

function text(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

function modelList(value: unknown): string[] | undefined {
  const list = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(",")
      : [];
  const models = list
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter(Boolean);
  return models.length ? Array.from(new Set(models)) : undefined;
}

export function isProviderId(value: string | undefined): value is ProviderId {
  return Boolean(value && value in PROVIDER_CATALOG);
}

/* ------------------------------------------------------------------ */
/* Provider selection                                                  */
/* ------------------------------------------------------------------ */

export function readProviderSetting(): {
  provider: ProviderId;
  envOverride: boolean;
} {
  const fromEnv = env("VIKON_PROVIDER")?.toLowerCase();
  if (isProviderId(fromEnv)) {
    return { provider: fromEnv, envOverride: true };
  }
  const stored = text(readRaw().provider)?.toLowerCase();
  if (isProviderId(stored)) return { provider: stored, envOverride: false };
  return { provider: "luma", envOverride: false };
}

export function saveProvider(provider: ProviderId): void {
  writeRaw({ ...readRaw(), provider });
}

/* ------------------------------------------------------------------ */
/* Per-provider credentials                                            */
/* ------------------------------------------------------------------ */

function storedFor(
  config: StoredConfig,
  id: ProviderId,
): StoredProvider {
  if (id === "custom") {
    return config.custom ?? {};
  }
  return config.providers?.[id] ?? {};
}

function envFor(id: ProviderId): {
  apiKey?: string;
  apiSecret?: string;
  baseUrl?: string;
} {
  const values: { apiKey?: string; apiSecret?: string; baseUrl?: string } = {};
  for (const field of PROVIDER_CATALOG[id].fields) {
    for (const name of field.env) {
      const value = env(name);
      if (!value) continue;
      values[field.key as CredentialKey] = value;
      break;
    }
  }
  return values;
}

export function readProviderCredentials(id: ProviderId): CredentialState {
  const config = readRaw();
  const stored = storedFor(config, id);
  const fromEnv = envFor(id);

  const fileKey =
    text(stored.apiKey) ?? (id === "luma" ? text(config.lumaApiKey) : undefined);
  const fileSecret = text(stored.apiSecret);
  const fileBaseUrl = text(stored.baseUrl);
  const fileModels = modelList(stored.models);

  const apiKey = fromEnv.apiKey ?? fileKey;
  const apiSecret = fromEnv.apiSecret ?? fileSecret;
  const baseUrl = fromEnv.baseUrl ?? fileBaseUrl;
  const models =
    id === "custom"
      ? (fileModels ?? [...DEFAULT_CUSTOM_MODELS])
      : (PROVIDER_CATALOG[id].models.map((model) => model.id) ?? []);

  const envOverride = Boolean(
    fromEnv.apiKey || fromEnv.apiSecret || fromEnv.baseUrl,
  );
  const source: ApiKeySource = envOverride
    ? "environment"
    : apiKey || apiSecret || baseUrl
      ? "file"
      : "none";

  return {
    apiKey,
    apiSecret,
    baseUrl,
    models,
    source,
    envOverride,
    configPath: configPath(),
  };
}

export function saveProviderCredentials(
  id: ProviderId,
  next: {
    apiKey?: string;
    apiSecret?: string;
    baseUrl?: string;
    models?: string[];
  },
): void {
  const config = { ...readRaw() };

  if (id === "custom") {
    const existing = config.custom ?? {};
    config.custom = {
      baseUrl:
        next.baseUrl !== undefined ? text(next.baseUrl) : text(existing.baseUrl),
      apiKey:
        next.apiKey !== undefined ? text(next.apiKey) : text(existing.apiKey),
      models: next.models ?? modelList(existing.models),
    };
    writeRaw(config);
    return;
  }

  const existing = config.providers?.[id] ?? {};
  const stored: StoredProvider = {
    apiKey:
      next.apiKey !== undefined ? text(next.apiKey) : text(existing.apiKey),
    apiSecret:
      next.apiSecret !== undefined
        ? text(next.apiSecret)
        : text(existing.apiSecret),
    baseUrl:
      next.baseUrl !== undefined ? text(next.baseUrl) : text(existing.baseUrl),
  };

  const providers = { ...(config.providers ?? {}), [id]: stored };
  const updated: StoredConfig = { ...config, providers };

  if (id === "luma") {
    delete updated.lumaApiKey;
  }

  writeRaw(updated);
}

export function clearProviderCredentials(id: ProviderId): void {
  const config = { ...readRaw() };

  if (id === "custom") {
    delete config.custom;
    persist(config);
    return;
  }

  if (config.providers) {
    const providers = { ...config.providers };
    delete providers[id];
    if (Object.keys(providers).length > 0) config.providers = providers;
    else delete config.providers;
  }
  if (id === "luma") delete config.lumaApiKey;
  persist(config);
}

/* ------------------------------------------------------------------ */
/* Luma key (compatibility helpers)                                    */
/* ------------------------------------------------------------------ */

export function readKeyState(): KeyState {
  const state = readProviderCredentials("luma");
  return {
    key: state.apiKey,
    source: state.source,
    envOverride: state.envOverride,
    configPath: state.configPath,
  };
}

export function effectiveApiKey(): string | undefined {
  return readProviderCredentials("luma").apiKey;
}

/**
 * The Agents API keys start with `luma-api-`. Older Dream Machine keys (often
 * `user_…`) are rejected by it, so treat them as "not configured" unless the
 * user points the client at a custom base URL (for a proxy or a legacy API).
 */
export function lumaKeyNeedsReplacement(key: string | undefined): boolean {
  if (!key) return false;
  if (process.env.LUMA_API_BASE?.trim()) return false;
  return !key.startsWith("luma-api-");
}

export function hasConfiguredKey(): boolean {
  const state = readKeyState();
  return Boolean(state.key) && !lumaKeyNeedsReplacement(state.key);
}

export function saveApiKey(key: string): void {
  saveProviderCredentials("luma", { apiKey: key });
}

export function clearApiKey(): void {
  clearProviderCredentials("luma");
}

/* ------------------------------------------------------------------ */
/* Custom endpoint (self-hosted worker)                                */
/* ------------------------------------------------------------------ */

export function readCustomState(): CustomState {
  const state = readProviderCredentials("custom");
  return {
    key: state.apiKey,
    baseUrl: state.baseUrl,
    models: state.models,
    source: state.source,
    envOverride: state.envOverride,
    configPath: state.configPath,
  };
}

export function hasCustomEndpoint(): boolean {
  return Boolean(readCustomState().baseUrl);
}

export function saveCustomConfig(next: {
  baseUrl?: string;
  apiKey?: string;
  models?: string[];
}): void {
  saveProviderCredentials("custom", next);
}

export function clearCustomConfig(): void {
  clearProviderCredentials("custom");
}

/* ------------------------------------------------------------------ */
/* Mobile access (LAN / Tailscale)                                     */
/* ------------------------------------------------------------------ */

export interface RemoteSetting {
  enabled: boolean;
  port: number;
  envOverride: boolean;
}

function flag(value: string | undefined): boolean {
  if (!value) return false;
  const normalized = value.trim().toLowerCase();
  return (
    normalized === "1" ||
    normalized === "true" ||
    normalized === "yes" ||
    normalized === "on"
  );
}

function validPort(value: number): boolean {
  return Number.isInteger(value) && value >= 1024 && value <= 65535;
}

export function readRemoteSetting(): RemoteSetting {
  const stored = readRaw().remote ?? {};
  const envEnabled = flag(env("VIKON_REMOTE")) || flag(env("VIKON_LAN"));
  const envPort = Number(env("VIKON_PORT"));
  const filePort = Number(stored.port);

  const port = validPort(envPort)
    ? envPort
    : validPort(filePort)
      ? filePort
      : DEFAULT_REMOTE_PORT;

  return {
    enabled: envEnabled || stored.enabled === true,
    port,
    envOverride: envEnabled || validPort(envPort),
  };
}

export function saveRemoteSetting(next: {
  enabled: boolean;
  port: number;
}): void {
  const current = readRaw();
  writeRaw({
    ...current,
    remote: {
      ...(current.remote ?? {}),
      enabled: next.enabled,
      port: next.port,
    },
  });
}

/* ------------------------------------------------------------------ */

export function maskApiKey(key: string): string {
  if (key.length <= 10) return "••••••••";
  return `${key.slice(0, 4)}…${key.slice(-4)}`;
}
