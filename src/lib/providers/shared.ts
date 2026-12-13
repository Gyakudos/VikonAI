import "server-only";

import {
  historyEntriesFor,
  historyPageFor,
  rememberGeneration,
  videoIsStale,
} from "@/lib/history";
import { saveMediaFile } from "@/lib/media";
import { ProviderError } from "@/lib/providers/types";
import type {
  CreateGenerationInput,
  Generation,
  GenerationListResponse,
  GenerationRequestShape,
  GenerationState,
  ProviderId,
} from "@/lib/types";

type Raw = Record<string, unknown>;

export function asRecord(value: unknown): Raw | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Raw)
    : undefined;
}

export function firstString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}

export function firstNumber(...values: unknown[]): number | undefined {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) {
      return Number(value);
    }
  }
  return undefined;
}

export function normalizeState(value: unknown): GenerationState {
  const state = String(value ?? "").toLowerCase();
  if (
    state === "completed" ||
    state === "complete" ||
    state === "succeeded" ||
    state === "success" ||
    state === "succeed" ||
    state === "done"
  ) {
    return "completed";
  }
  if (
    state === "failed" ||
    state === "failure" ||
    state === "fail" ||
    state === "error" ||
    state === "canceled" ||
    state === "cancelled"
  ) {
    return "failed";
  }
  if (
    state === "dreaming" ||
    state === "running" ||
    state === "processing" ||
    state === "in_progress" ||
    state === "generating"
  ) {
    return "dreaming";
  }
  return "queued";
}

export function normalizeVideo(raw: Raw): string | undefined {
  const assets = asRecord(raw.assets);
  const output = raw.output;
  const outputRecord = asRecord(output);
  const outputList = Array.isArray(output) ? output : [];

  return firstString(
    assets?.video,
    raw.videoUrl,
    raw.video_url,
    raw.download_url,
    outputRecord?.video,
    outputRecord?.videoUrl,
    outputRecord?.url,
    typeof output === "string" ? output : undefined,
    ...outputList.map((entry) =>
      typeof entry === "string" ? entry : firstString(asRecord(entry)?.url),
    ),
  );
}

export function normalizeFailure(raw: Raw): string | undefined {
  const error = raw.error;
  return firstString(
    raw.failure_reason,
    raw.failureReason,
    raw.failureCode,
    raw.failure_code,
    raw.task_status_msg,
    typeof error === "string" ? error : undefined,
    asRecord(error)?.message,
    asRecord(error)?.detail,
  );
}

export function requestShape(input: CreateGenerationInput): GenerationRequestShape {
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

export function normalizeRequest(raw: Raw): Generation["request"] {
  const request = asRecord(raw.request) ?? asRecord(raw.input) ?? raw;
  const keyframes = asRecord(raw.keyframes) ?? asRecord(request.keyframes);
  const frame0 = firstString(
    asRecord(keyframes?.frame0)?.url,
    raw.startFrameUrl,
    request.startFrameUrl,
  );
  const frame1 = firstString(
    asRecord(keyframes?.frame1)?.url,
    raw.endFrameUrl,
    request.endFrameUrl,
  );

  return {
    prompt: firstString(request.prompt),
    aspect_ratio: firstString(request.aspect_ratio, request.aspectRatio),
    resolution: firstString(request.resolution),
    duration: firstString(request.duration),
    loop: typeof request.loop === "boolean" ? request.loop : undefined,
    keyframes:
      frame0 || frame1
        ? {
            ...(frame0
              ? { frame0: { type: "image" as const, url: frame0 } }
              : {}),
            ...(frame1
              ? { frame1: { type: "image" as const, url: frame1 } }
              : {}),
          }
        : undefined,
  };
}

export function normalizeGeneration(
  value: unknown,
  provider: ProviderId,
): Generation {
  const raw = asRecord(value) ?? {};
  const id = firstString(raw.id, raw.generation_id, raw.generationId, raw.task_id);
  if (!id) {
    throw new ProviderError(
      "The provider returned a generation without an id.",
      502,
      "bad_response",
    );
  }

  return {
    id,
    state: normalizeState(raw.state ?? raw.status ?? raw.task_status),
    failure_reason: normalizeFailure(raw) ?? null,
    created_at: firstString(raw.created_at, raw.createdAt, raw.created),
    assets: {
      video: normalizeVideo(raw),
      image: firstString(asRecord(raw.assets)?.image),
      progress_video: firstString(asRecord(raw.assets)?.progress_video),
    },
    model: firstString(raw.model, raw.model_name),
    provider,
    progress: firstNumber(raw.progress),
    request: normalizeRequest(raw),
  };
}

/* ------------------------------------------------------------------ */
/* HTTP                                                                */
/* ------------------------------------------------------------------ */

function errorDetail(body: unknown): { detail?: string; code?: string } {
  const raw = asRecord(body);
  if (!raw) return {};

  const nested = asRecord(raw.error) ?? asRecord(raw.base_resp) ?? raw;
  const code = firstString(
    nested.code,
    nested.status_code,
    raw.code,
    raw.status_code,
  );
  const detail = firstString(
    nested.message,
    nested.status_msg,
    typeof raw.error === "string" ? raw.error : undefined,
    raw.message,
    raw.msg,
    raw.detail,
  );
  return { detail, code };
}

export function providerError(
  providerLabel: string,
  status: number,
  body?: unknown,
): ProviderError {
  const { detail, code } = errorDetail(body);
  const label = detail || `${providerLabel} request failed (${status}).`;

  if (status === 401 || status === 403) {
    return new ProviderError(
      label,
      status,
      "invalid_api_key",
      `Check the ${providerLabel} API key in Settings.`,
    );
  }
  if (status === 402 || status === 429) {
    return new ProviderError(
      label,
      status,
      status === 402 ? "insufficient_credits" : "rate_limited",
      status === 402
        ? `Add credits to your ${providerLabel} account.`
        : "Wait a moment and try again.",
    );
  }
  if (status === 404) {
    return new ProviderError(label, 404, "not_found");
  }
  if (status >= 500) {
    return new ProviderError(
      label,
      status,
      "upstream_error",
      `${providerLabel} had a server error — usually temporary.`,
    );
  }
  return new ProviderError(label, status, code ?? "request_failed");
}

export interface RequestOptions {
  providerLabel: string;
  timeoutMs?: number;
  headers?: Record<string, string>;
}

export async function requestJson<T>(
  url: string,
  init: RequestInit,
  options: RequestOptions,
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 30_000;

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        accept: "application/json",
        ...options.headers,
        ...init.headers,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new ProviderError(
      timedOut
        ? `${options.providerLabel} did not respond in time.`
        : `Could not reach ${options.providerLabel}.`,
      502,
      timedOut ? "timeout" : "network_error",
      timedOut
        ? "The render may still be running upstream — try refreshing later."
        : error instanceof Error
          ? error.message
          : undefined,
    );
  }

  let body: unknown = null;
  const text = await response.text();
  if (text.trim()) {
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      body = text;
    }
  }

  if (!response.ok) {
    throw providerError(options.providerLabel, response.status, body);
  }

  return body as T;
}

/* ------------------------------------------------------------------ */
/* Local history playback                                              */
/* ------------------------------------------------------------------ */

/**
 * Providers without a list endpoint use the local index. Pending renders are
 * re-polled here, and remote video URLs older than the refresh window are
 * re-minted by calling get() again.
 */
export async function listFromLocalHistory(
  provider: ProviderId,
  get: (id: string) => Promise<Generation>,
  limit: number,
  offset: number,
): Promise<GenerationListResponse> {
  const entries = historyEntriesFor(provider);
  const safeLimit = Math.min(Math.max(Math.trunc(limit) || 24, 1), 100);
  const safeOffset = Math.max(Math.trunc(offset) || 0, 0);
  const page = entries.slice(safeOffset, safeOffset + safeLimit);

  const refreshed = await Promise.all(
    page.map(async (entry) => {
      const generation = entry.generation;
      const active =
        generation.state === "queued" || generation.state === "dreaming";
      const remote = Boolean(
        generation.assets?.video?.startsWith("http"),
      );
      const expiring = remote && videoIsStale(entry.refreshedAt);
      if (!active && !expiring) return generation;

      try {
        return await get(generation.id);
      } catch {
        return generation;
      }
    }),
  );

  return {
    ...historyPageFor(provider, safeLimit, safeOffset),
    generations: refreshed,
  };
}

export function remember(generation: Generation): void {
  rememberGeneration(generation);
}

/* ------------------------------------------------------------------ */
/* Media                                                               */
/* ------------------------------------------------------------------ */

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

export async function fetchImage(url: string): Promise<{
  data: string;
  mimeType: string;
}> {
  let response: Response;
  try {
    response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    throw new ProviderError(
      "Could not download the reference image.",
      400,
      "bad_input",
      "Make sure the start/end frame URL is publicly reachable.",
    );
  }

  if (!response.ok) {
    throw new ProviderError(
      `The reference image returned HTTP ${response.status}.`,
      400,
      "bad_input",
    );
  }

  const mimeType = response.headers.get("content-type")?.split(";")[0] ?? "";
  if (!mimeType.startsWith("image/")) {
    throw new ProviderError(
      "The start/end frame URL is not an image.",
      400,
      "bad_input",
    );
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.byteLength > MAX_IMAGE_BYTES) {
    throw new ProviderError(
      "The reference image is larger than 20 MB.",
      400,
      "bad_input",
    );
  }

  return { data: buffer.toString("base64"), mimeType };
}

export async function storeMedia(
  id: string,
  bytes: Uint8Array | Buffer,
): Promise<string> {
  return saveMediaFile(id, bytes);
}
