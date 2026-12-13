import "server-only";

import { mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

import { configDir } from "@/lib/settings";

const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * Synchronous providers (Gemini Omni) and the OpenAI content endpoint return
 * bytes instead of a hosted URL. Those renders are written here and served
 * back through /api/media/[id] so the player and downloads stay stable.
 */
export function mediaDir(): string {
  return path.join(configDir(), "media");
}

export function isValidMediaId(id: string): boolean {
  return ID_PATTERN.test(id);
}

export function mediaFilePath(id: string): string {
  if (!isValidMediaId(id)) {
    throw new Error("Invalid media id.");
  }
  return path.join(mediaDir(), `${id}.mp4`);
}

export function saveMediaFile(id: string, bytes: Uint8Array | Buffer): string {
  const file = mediaFilePath(id);
  mkdirSync(mediaDir(), { recursive: true, mode: 0o700 });
  writeFileSync(file, bytes, { mode: 0o600 });
  return `/api/media/${id}`;
}

export function deleteMediaFile(id: string): void {
  if (!isValidMediaId(id)) return;
  rmSync(mediaFilePath(id), { force: true });
}

export function mediaStat(id: string): { size: number; mtime: Date } | null {
  if (!isValidMediaId(id)) return null;
  try {
    const stat = statSync(mediaFilePath(id));
    return stat.isFile() ? { size: stat.size, mtime: stat.mtime } : null;
  } catch {
    return null;
  }
}
