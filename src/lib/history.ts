import "server-only";

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

import { configDir } from "@/lib/settings";
import type { Generation, GenerationListResponse, ProviderId } from "@/lib/types";

/**
 * The Agents API has no "list generations" endpoint, so the studio keeps its
 * own index of renders it created. Entries are refreshed by id as they are
 * polled, which also mints fresh presigned video URLs.
 */

const FILENAME = "history.json";
const MAX_ENTRIES = 120;
const STALE_VIDEO_MS = 50 * 60 * 1000;

interface StoredEntry {
  generation: Generation;
  refreshedAt: number;
}

interface StoredFile {
  version?: unknown;
  entries?: unknown;
}

function historyPath(): string {
  return path.join(configDir(), FILENAME);
}

function isGeneration(value: unknown): value is Generation {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { id?: unknown }).id === "string"
  );
}

function isEntry(value: unknown): value is StoredEntry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as { generation?: unknown; refreshedAt?: unknown };
  return (
    isGeneration(entry.generation) &&
    typeof entry.refreshedAt === "number" &&
    Number.isFinite(entry.refreshedAt)
  );
}

function readEntries(): StoredEntry[] {
  try {
    const parsed = JSON.parse(readFileSync(historyPath(), "utf8")) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return [];
    }
    const entries = (parsed as StoredFile).entries;
    return Array.isArray(entries) ? entries.filter(isEntry) : [];
  } catch {
    return [];
  }
}

function writeEntries(entries: StoredEntry[]): void {
  const dir = configDir();
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const target = historyPath();
  const temp = `${target}.tmp`;
  const payload = `${JSON.stringify(
    { version: 1, entries: entries.slice(0, MAX_ENTRIES) },
    null,
    2,
  )}\n`;
  writeFileSync(temp, payload, { encoding: "utf8", mode: 0o600 });
  renameSync(temp, target);
}

export interface HistoryEntry {
  generation: Generation;
  refreshedAt: number;
}

export function historyEntries(): HistoryEntry[] {
  return readEntries();
}

/** Local renders belonging to one provider (older entries were Luma-only). */
export function historyEntriesFor(provider: ProviderId): HistoryEntry[] {
  return readEntries().filter(
    (entry) => (entry.generation.provider ?? "luma") === provider,
  );
}

export function historyPageFor(
  provider: ProviderId,
  limit: number,
  offset: number,
): GenerationListResponse {
  const entries = historyEntriesFor(provider);
  const safeLimit = Math.min(Math.max(Math.trunc(limit) || 24, 1), 100);
  const safeOffset = Math.max(Math.trunc(offset) || 0, 0);

  return {
    has_more: safeOffset + safeLimit < entries.length,
    count: entries.length,
    limit: safeLimit,
    offset: safeOffset,
    generations: entries
      .slice(safeOffset, safeOffset + safeLimit)
      .map((entry) => entry.generation),
  };
}

export function rememberedGeneration(id: string): Generation | undefined {
  return readEntries().find((entry) => entry.generation.id === id)?.generation;
}

export function rememberGeneration(generation: Generation): void {
  const entries = readEntries();
  const index = entries.findIndex(
    (entry) => entry.generation.id === generation.id,
  );

  if (index >= 0) {
    const previous = entries[index].generation;
    entries[index] = {
      generation: {
        ...previous,
        ...generation,
        // A poll can omit fields the create response/previous poll had.
        request: generation.request ?? previous.request,
        provider: generation.provider ?? previous.provider,
        assets: {
          ...previous.assets,
          ...(generation.assets?.video
            ? { video: generation.assets.video }
            : {}),
          ...(generation.assets?.image
            ? { image: generation.assets.image }
            : {}),
          ...(generation.assets?.progress_video
            ? { progress_video: generation.assets.progress_video }
            : {}),
        },
      },
      refreshedAt: Date.now(),
    };
  } else {
    entries.unshift({ generation, refreshedAt: Date.now() });
  }

  writeEntries(entries);
}

export function forgetGeneration(id: string): void {
  writeEntries(
    readEntries().filter((entry) => entry.generation.id !== id),
  );
}

export function historyPage(
  limit: number,
  offset: number,
): GenerationListResponse {
  const entries = readEntries();
  const safeLimit = Math.min(Math.max(Math.trunc(limit) || 24, 1), 100);
  const safeOffset = Math.max(Math.trunc(offset) || 0, 0);

  return {
    has_more: safeOffset + safeLimit < entries.length,
    count: entries.length,
    limit: safeLimit,
    offset: safeOffset,
    generations: entries
      .slice(safeOffset, safeOffset + safeLimit)
      .map((entry) => entry.generation),
  };
}

export function videoIsStale(refreshedAt: number): boolean {
  return Date.now() - refreshedAt > STALE_VIDEO_MS;
}
