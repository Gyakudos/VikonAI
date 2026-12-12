import "server-only";

import {
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

import type { ApiKeySource, ProviderId } from "@/lib/types";

interface StoredCustom {
  baseUrl?: unknown;
  apiKey?: unknown;
  models?: unknown;
}

interface StoredConfig {
  version?: unknown;
  provider?: unknown;
  lumaApiKey?: unknown;
  custom?: StoredCustom;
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

export const DEFAULT_CUSTOM_MODELS = ["wan-2.2"];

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
    !config.provider
  );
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

function isProviderId(value: string | undefined): value is ProviderId {
  return value === "luma" || value === "custom";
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
/* Luma key                                                            */
/* ------------------------------------------------------------------ */

function lumaEnvKey(): string | undefined {
  // The Agents API key (luma-api-…) is the current format. Fall back to the
  // legacy Dream Machine variable so existing setups keep working.
  return env("LUMA_AGENTS_API_KEY") ?? env("LUMA_API_KEY");
}

function lumaFileKey(): string | undefined {
  return text(readRaw().lumaApiKey);
}

export function readKeyState(): KeyState {
  const configPathValue = configPath();
  const fromEnv = lumaEnvKey();
  if (fromEnv) {
    return {
      key: fromEnv,
      source: "environment",
      envOverride: true,
      configPath: configPathValue,
    };
  }
  const fromFile = lumaFileKey();
  if (fromFile) {
    return {
      key: fromFile,
      source: "file",
      envOverride: false,
      configPath: configPathValue,
    };
  }
  return { source: "none", envOverride: false, configPath: configPathValue };
}

export function effectiveApiKey(): string | undefined {
  return readKeyState().key;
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
  writeRaw({ ...readRaw(), lumaApiKey: key });
}

export function clearApiKey(): void {
  const config = { ...readRaw() };
  delete config.lumaApiKey;
  if (isEmptyConfig(config)) {
    rmSync(configPath(), { force: true });
    return;
  }
  writeRaw(config);
}

/* ------------------------------------------------------------------ */
/* Custom endpoint (self-hosted worker)                                */
/* ------------------------------------------------------------------ */

function customEnv(): {
  baseUrl?: string;
  apiKey?: string;
  models?: string[];
} {
  return {
    baseUrl: env("VIKON_CUSTOM_BASE_URL"),
    apiKey: env("VIKON_CUSTOM_API_KEY"),
    models: modelList(env("VIKON_CUSTOM_MODELS")),
  };
}

export function readCustomState(): CustomState {
  const configPathValue = configPath();
  const stored = readRaw().custom ?? {};
  const fromEnv = customEnv();

  const fileBaseUrl = text(stored.baseUrl);
  const fileKey = text(stored.apiKey);
  const fileModels = modelList(stored.models);

  const baseUrl = fromEnv.baseUrl ?? fileBaseUrl;
  const key = fromEnv.apiKey ?? fileKey;
  const models =
    fromEnv.models ?? fileModels ?? [...DEFAULT_CUSTOM_MODELS];

  const envOverride = Boolean(fromEnv.baseUrl || fromEnv.apiKey);
  const source: ApiKeySource = envOverride
    ? "environment"
    : baseUrl || key
      ? "file"
      : "none";

  return {
    key,
    baseUrl,
    models,
    source,
    envOverride,
    configPath: configPathValue,
  };
}

export function hasCustomEndpoint(): boolean {
  const state = readCustomState();
  return Boolean(state.baseUrl);
}

export function saveCustomConfig(next: {
  baseUrl?: string;
  apiKey?: string;
  models?: string[];
}): void {
  const current = readRaw();
  const existing = current.custom ?? {};
  const custom: StoredCustom = {
    baseUrl:
      next.baseUrl !== undefined ? text(next.baseUrl) : text(existing.baseUrl),
    apiKey:
      next.apiKey !== undefined ? text(next.apiKey) : text(existing.apiKey),
    models: next.models ?? modelList(existing.models),
  };
  writeRaw({ ...current, custom });
}

export function clearCustomConfig(): void {
  const config = { ...readRaw() };
  delete config.custom;
  if (isEmptyConfig(config)) {
    rmSync(configPath(), { force: true });
    return;
  }
  writeRaw(config);
}

/* ------------------------------------------------------------------ */

export function maskApiKey(key: string): string {
  if (key.length <= 10) return "••••••••";
  return `${key.slice(0, 4)}…${key.slice(-4)}`;
}
