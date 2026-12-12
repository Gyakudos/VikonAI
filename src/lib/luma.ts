import "server-only";

import {
  forgetGeneration,
  historyEntries,
  historyPage,
  rememberGeneration,
  rememberedGeneration,
  videoIsStale,
} from "@/lib/history";
import { ProviderError } from "@/lib/providers/types";
import { effectiveApiKey, hasConfiguredKey } from "@/lib/settings";
import type {
  CreateGenerationInput,
  Generation,
  GenerationListResponse,
  GenerationRequestShape,
  GenerationState,
} from "@/lib/types";

const DEFAULT_BASE_URL = "https://agents.lumalabs.ai/v1";
const REQUEST_TIMEOUT_MS = 30_000;

export class LumaError extends ProviderError {
  constructor(message: string, status = 502, code?: string, hint?: string) {
    super(message, status, code, hint);
    this.name = "LumaError";
  }
}

export function hasLumaKey(): boolean {
  return hasConfiguredKey();
}

function baseUrl(): string {
  return (process.env.LUMA_API_BASE?.trim() || DEFAULT_BASE_URL).replace(
    /\/+$/,
    "",
  );
}

function apiKey(): string {
  const key = effectiveApiKey();
  if (!key) {
    throw new LumaError(
      "The Luma API key is not configured.",
      501,
      "missing_api_key",
      "Create an Agents API key at https://platform.lumalabs.ai, then add it in Settings (or set LUMA_AGENTS_API_KEY and restart).",
    );
  }
  return key;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function firstString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}

async function readError(response: Response): Promise<LumaError> {
  let detail = "";
  let code: string | undefined;

  try {
    const body = (await response.json()) as {
      detail?: unknown;
      message?: unknown;
      error?: unknown;
      code?: unknown;
    };

    const nested = asRecord(body.detail);
    code = firstString(nested?.code, body.code, asRecord(body.error)?.type);

    detail =
      firstString(
        typeof body.detail === "string" ? body.detail : undefined,
        nested?.message,
        body.message,
        typeof body.error === "string" ? body.error : undefined,
        asRecord(body.error)?.message,
      ) ?? "";
  } catch {
    // Response body was not JSON.
  }

  const status = response.status;

  if (status === 401 || status === 403) {
    return new LumaError(
      detail || "Luma rejected the API key.",
      status,
      "invalid_api_key",
      "Use an Agents API key from https://platform.lumalabs.ai — new keys start with luma-api-.",
    );
  }
  if (status === 429) {
    return new LumaError(
      detail || "Luma rate limit reached.",
      status,
      "rate_limited",
      "Wait a moment and try again. Concurrent generations are limited by your plan.",
    );
  }
  if (status === 402) {
    return new LumaError(
      detail || "Not enough Luma credits for this render.",
      status,
      "insufficient_credits",
      "Top up your credits at https://platform.lumalabs.ai.",
    );
  }
  if (status === 422) {
    return new LumaError(
      detail || "Luma rejected one of the request options.",
      status,
      "bad_request",
      "Check the resolution, duration and frame settings, then try again.",
    );
  }
  if (status >= 500) {
    return new LumaError(
      detail || "Luma had a server error.",
      status,
      "upstream_error",
      "This is usually temporary — try again in a few seconds.",
    );
  }
  return new LumaError(
    detail || `Luma request failed with status ${status}.`,
    status,
    code ?? "request_failed",
  );
}

async function lumaRequest<T>(
  path: string,
  init: RequestInit = {},
  keyOverride?: string,
): Promise<T> {
  const response = await fetch(`${baseUrl()}${path}`, {
    ...init,
    headers: {
      accept: "application/json",
      authorization: `Bearer ${keyOverride ?? apiKey()}`,
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...init.headers,
    },
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  }).catch((error: unknown) => {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new LumaError(
      timedOut
        ? "The Luma API did not respond in time."
        : "Could not reach the Luma API.",
      502,
      timedOut ? "timeout" : "network_error",
      timedOut
        ? "Luma can be slow to accept a job. Try again in a few seconds."
        : error instanceof Error
          ? error.message
          : undefined,
    );
  });

  if (!response.ok) {
    throw await readError(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

function isValidId(id: string): boolean {
  return /^[a-zA-Z0-9-]{8,64}$/.test(id);
}

function normalizeState(value: unknown): GenerationState {
  const state = String(value ?? "").toLowerCase();
  if (state === "completed") return "completed";
  if (state === "failed" || state === "canceled" || state === "cancelled") {
    return "failed";
  }
  if (
    state === "processing" ||
    state === "dreaming" ||
    state === "running" ||
    state === "generating"
  ) {
    return "dreaming";
  }
  return "queued";
}

interface RawGeneration {
  id?: unknown;
  state?: unknown;
  model?: unknown;
  created_at?: unknown;
  failure_reason?: unknown;
  failure_code?: unknown;
  output?: unknown;
}

function normalizeGeneration(raw: RawGeneration): Generation {
  const id = firstString(raw.id);
  if (!id) {
    throw new LumaError(
      "Luma returned a generation without an id.",
      502,
      "bad_response",
    );
  }

  const outputs = Array.isArray(raw.output)
    ? raw.output
        .map(asRecord)
        .filter((entry): entry is Record<string, unknown> => Boolean(entry))
    : [];

  const video = firstString(
    outputs.find((entry) => entry.type === "video")?.url,
    outputs.find(
      (entry) =>
        typeof entry.url === "string" &&
        /\.(mp4|webm|mov)(\?|$)/i.test(entry.url),
    )?.url,
    outputs[0]?.url,
  );

  const failure =
    firstString(raw.failure_reason, raw.failure_code) ?? null;

  return {
    id,
    state: normalizeState(raw.state),
    failure_reason: failure,
    created_at: firstString(raw.created_at),
    assets: video ? { video } : {},
    model: firstString(raw.model),
  };
}

function buildBody(
  input: CreateGenerationInput,
): Record<string, unknown> {
  const startFrame = input.startFrameUrl?.trim();
  const endFrame = input.endFrameUrl?.trim();

  if (input.duration === "10s" && (startFrame || endFrame)) {
    throw new LumaError(
      "Ray 3.2 can't use anchor frames with a 10-second clip.",
      400,
      "bad_request",
      "Choose a 5-second duration, or remove the start/end frame.",
    );
  }
  if (input.loop && input.duration === "10s") {
    throw new LumaError(
      "Ray 3.2 can't loop a 10-second clip.",
      400,
      "bad_request",
      "Choose a 5-second duration or turn looping off.",
    );
  }
  if (input.loop && endFrame) {
    throw new LumaError(
      "Ray 3.2 can't loop a clip that has an end frame.",
      400,
      "bad_request",
      "Remove the end frame or turn looping off.",
    );
  }

  const video: Record<string, unknown> = {
    resolution: input.resolution,
    duration: input.duration,
  };

  if (input.loop) video.loop = true;
  if (startFrame) video.start_frame = { url: startFrame };
  if (endFrame) video.end_frame = { url: endFrame };

  return {
    model: input.model || "ray-3.2",
    type: "video",
    prompt: input.prompt.trim(),
    aspect_ratio: input.aspectRatio,
    video,
  };
}

function requestShape(input: CreateGenerationInput): GenerationRequestShape {
  const startFrame = input.startFrameUrl?.trim();
  const endFrame = input.endFrameUrl?.trim();

  return {
    prompt: input.prompt,
    aspect_ratio: input.aspectRatio,
    resolution: input.resolution,
    duration: input.duration,
    loop: input.loop,
    ...(startFrame || endFrame
      ? {
          keyframes: {
            ...(startFrame
              ? { frame0: { type: "image" as const, url: startFrame } }
              : {}),
            ...(endFrame
              ? { frame1: { type: "image" as const, url: endFrame } }
              : {}),
          },
        }
      : {}),
  };
}

export async function createVideoGeneration(
  input: CreateGenerationInput,
): Promise<Generation> {
  const body = buildBody(input);
  const raw = await lumaRequest<RawGeneration>("/generations", {
    method: "POST",
    body: JSON.stringify(body),
  });

  const generation: Generation = {
    ...normalizeGeneration(raw),
    provider: "luma",
    model: firstString(raw.model) ?? input.model,
    request: requestShape(input),
  };

  rememberGeneration(generation);
  return generation;
}

export async function getGeneration(id: string): Promise<Generation> {
  if (!isValidId(id)) {
    throw new LumaError("Invalid generation id.", 400, "bad_request");
  }

  const raw = await lumaRequest<RawGeneration>(
    `/generations/${encodeURIComponent(id)}`,
  );
  const stored = rememberedGeneration(id);
  const fresh = normalizeGeneration(raw);

  const generation: Generation = {
    ...stored,
    ...fresh,
    provider: "luma",
    request: stored?.request,
    model: fresh.model ?? stored?.model,
    failure_reason: fresh.failure_reason ?? stored?.failure_reason ?? null,
    assets: {
      ...stored?.assets,
      ...(fresh.assets?.video ? { video: fresh.assets.video } : {}),
    },
  };

  rememberGeneration(generation);
  return generation;
}

export async function listGenerations(
  limit = 24,
  offset = 0,
): Promise<GenerationListResponse> {
  const entries = historyEntries();
  const safeLimit = Math.min(Math.max(Math.trunc(limit) || 24, 1), 100);
  const safeOffset = Math.max(Math.trunc(offset) || 0, 0);
  const page = entries.slice(safeOffset, safeOffset + safeLimit);

  // Poll unfinished jobs and re-mint expiring URLs for finished ones.
  const refreshed = await Promise.all(
    page.map(async (entry) => {
      const generation = entry.generation;
      const active =
        generation.state === "queued" || generation.state === "dreaming";
      const expiring = Boolean(
        generation.assets?.video && videoIsStale(entry.refreshedAt),
      );
      if (!active && !expiring) return generation;

      try {
        return await getGeneration(generation.id);
      } catch {
        return generation;
      }
    }),
  );

  return {
    ...historyPage(safeLimit, safeOffset),
    generations: refreshed,
  };
}

export async function deleteGeneration(id: string): Promise<void> {
  if (!isValidId(id)) {
    throw new LumaError("Invalid generation id.", 400, "bad_request");
  }

  try {
    await lumaRequest<void>(`/generations/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  } catch (error) {
    // A generation that is already gone should still leave the local index.
    if (!(error instanceof LumaError) || error.status !== 404) throw error;
  }

  forgetGeneration(id);
}

/**
 * Read-only call used by the settings screen. Pass a candidate key to test it
 * before saving; omit it to test the currently configured one.
 */
export async function verifyLumaKey(
  candidate?: string,
): Promise<{ credits?: number }> {
  const data = await lumaRequest<{ balance_credits?: unknown }>(
    "/credits",
    {},
    candidate,
  );
  return {
    credits:
      typeof data.balance_credits === "number"
        ? data.balance_credits
        : undefined,
  };
}
