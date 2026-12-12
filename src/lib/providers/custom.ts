import "server-only";

import { ProviderError } from "@/lib/providers/types";
import { readCustomState } from "@/lib/settings";
import type {
  CreateGenerationInput,
  Generation,
  GenerationListResponse,
  GenerationState,
} from "@/lib/types";

const CREATE_TIMEOUT_MS = 240_000;
const DEFAULT_TIMEOUT_MS = 30_000;
const ID_PATTERN = /^[a-zA-Z0-9_-]{1,96}$/;

function normalizeBaseUrl(raw: string | undefined): string {
  if (!raw?.trim()) {
    throw new ProviderError(
      "The self-hosted worker URL is not configured.",
      501,
      "missing_endpoint",
      "Add your worker URL in Settings → Self-hosted, or set VIKON_CUSTOM_BASE_URL.",
    );
  }

  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new ProviderError(
      "The worker URL is not a valid URL.",
      400,
      "bad_endpoint",
      "Use the full address, for example https://abc-8000.proxy.runpod.net.",
    );
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new ProviderError(
      "The worker URL must start with https:// or http://.",
      400,
      "bad_endpoint",
    );
  }

  return url.toString().replace(/\/+$/, "");
}

async function readError(response: Response): Promise<ProviderError> {
  let detail = "";
  try {
    const body = (await response.json()) as {
      detail?: unknown;
      message?: unknown;
      error?: unknown;
    };
    if (typeof body.detail === "string") detail = body.detail;
    else if (typeof body.message === "string") detail = body.message;
    else if (typeof body.error === "string") detail = body.error;
    else if (
      body.error &&
      typeof body.error === "object" &&
      typeof (body.error as { message?: unknown }).message === "string"
    ) {
      detail = (body.error as { message: string }).message;
    }
  } catch {
    // Non-JSON error body.
  }

  const status = response.status;

  if (status === 401 || status === 403) {
    return new ProviderError(
      detail || "The worker rejected the API key.",
      status,
      "invalid_api_key",
      "Check the worker key in Settings, or the VIKON_WORKER_KEY value on the server.",
    );
  }
  if (status === 404) {
    return new ProviderError(
      detail || "The worker does not expose that endpoint.",
      404,
      "bad_endpoint",
      "Make sure the URL points at the Vikon worker and exposes /v1.",
    );
  }
  if (status === 429) {
    return new ProviderError(
      detail || "The worker is busy.",
      status,
      "rate_limited",
      "Wait for the current render to finish, or add more workers.",
    );
  }
  if (status >= 500) {
    return new ProviderError(
      detail || "The worker had a server error.",
      status,
      "upstream_error",
      "Check the worker logs on the GPU box.",
    );
  }
  return new ProviderError(
    detail || `Worker request failed with status ${status}.`,
    status,
    "request_failed",
  );
}

async function workerRequest<T>(
  path: string,
  init: RequestInit = {},
  options: {
    baseUrl?: string;
    key?: string;
    timeoutMs?: number;
  } = {},
): Promise<T> {
  const state = readCustomState();
  const baseUrl = normalizeBaseUrl(options.baseUrl ?? state.baseUrl);
  const key = options.key ?? state.key;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  let response: Response;
  try {
    response = await fetch(`${baseUrl}/v1${path}`, {
      ...init,
      headers: {
        accept: "application/json",
        ...(key ? { authorization: `Bearer ${key}` } : {}),
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...init.headers,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new ProviderError(
      timedOut
        ? "The worker did not respond in time."
        : "Could not reach the self-hosted worker.",
      502,
      timedOut ? "timeout" : "network_error",
      timedOut
        ? "Cold starts can take a while. Try again, or keep the worker warm."
        : error instanceof Error
          ? error.message
          : undefined,
    );
  }

  if (!response.ok) throw await readError(response);
  if (response.status === 204) return undefined as T;

  try {
    return (await response.json()) as T;
  } catch {
    throw new ProviderError(
      "The worker returned a response that was not JSON.",
      502,
      "bad_response",
    );
  }
}

/* ------------------------------------------------------------------ */
/* Normalization                                                       */
/* ------------------------------------------------------------------ */

type Raw = Record<string, unknown>;

function asRecord(value: unknown): Raw | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Raw)
    : undefined;
}

function firstString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}

function normalizeState(value: unknown): GenerationState {
  const state = String(value ?? "").toLowerCase();
  if (
    state === "completed" ||
    state === "complete" ||
    state === "succeeded" ||
    state === "success" ||
    state === "done"
  ) {
    return "completed";
  }
  if (
    state === "failed" ||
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

function normalizeVideo(raw: Raw): string | undefined {
  const assets = asRecord(raw.assets);
  const output = raw.output;
  const outputRecord = asRecord(output);
  const outputList = Array.isArray(output) ? output : [];

  return firstString(
    assets?.video,
    raw.videoUrl,
    raw.video_url,
    outputRecord?.video,
    outputRecord?.videoUrl,
    typeof output === "string" ? output : undefined,
    ...outputList.map((entry) =>
      typeof entry === "string" ? entry : firstString(asRecord(entry)?.url),
    ),
  );
}

function normalizeFailure(raw: Raw): string | undefined {
  const error = raw.error;
  return firstString(
    raw.failure_reason,
    raw.failureReason,
    typeof error === "string" ? error : undefined,
    asRecord(error)?.message,
  );
}

function normalizeRequest(raw: Raw): Generation["request"] {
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

function normalizeGeneration(value: unknown): Generation {
  const raw = asRecord(value) ?? {};
  const id = firstString(raw.id, raw.generation_id, raw.generationId) ?? "";
  if (!id) {
    throw new ProviderError(
      "The worker returned a generation without an id.",
      502,
      "bad_response",
    );
  }

  const progressRaw =
    typeof raw.progress === "number"
      ? raw.progress
      : typeof raw.progress === "string"
        ? Number(raw.progress)
        : undefined;

  return {
    id,
    state: normalizeState(raw.state ?? raw.status),
    failure_reason: normalizeFailure(raw) ?? null,
    created_at: firstString(raw.created_at, raw.createdAt, raw.created),
    assets: {
      video: normalizeVideo(raw),
      image: firstString(asRecord(raw.assets)?.image),
      progress_video: firstString(asRecord(raw.assets)?.progress_video),
    },
    model: firstString(raw.model),
    progress:
      typeof progressRaw === "number" && Number.isFinite(progressRaw)
        ? progressRaw
        : undefined,
    request: normalizeRequest(raw),
  };
}

function normalizeList(value: unknown): GenerationListResponse {
  const raw = asRecord(value) ?? {};
  const items = Array.isArray(raw.generations)
    ? raw.generations
    : Array.isArray(raw.items)
      ? raw.items
      : Array.isArray(value)
        ? value
        : [];

  return {
    has_more:
      raw.has_more === true || raw.hasMore === true ? true : undefined,
    generations: items.map(normalizeGeneration),
  };
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

export function isCustomConfigured(): boolean {
  return Boolean(readCustomState().baseUrl);
}

export function createCustomGeneration(
  input: CreateGenerationInput,
): Promise<Generation> {
  return workerRequest<unknown>(
    "/generations",
    {
      method: "POST",
      body: JSON.stringify({
        prompt: input.prompt,
        model: input.model,
        aspectRatio: input.aspectRatio,
        resolution: input.resolution,
        duration: input.duration,
        loop: input.loop,
        startFrameUrl: input.startFrameUrl,
        endFrameUrl: input.endFrameUrl,
      }),
    },
    { timeoutMs: CREATE_TIMEOUT_MS },
  ).then(normalizeGeneration);
}

export async function getCustomGeneration(id: string): Promise<Generation> {
  if (!ID_PATTERN.test(id)) {
    throw new ProviderError("Invalid generation id.", 400, "bad_request");
  }
  const data = await workerRequest<unknown>(`/generations/${id}`);
  return normalizeGeneration(data);
}

export async function listCustomGenerations(
  limit = 24,
  offset = 0,
): Promise<GenerationListResponse> {
  const safeLimit = Math.min(Math.max(Math.trunc(limit) || 24, 1), 100);
  const safeOffset = Math.max(Math.trunc(offset) || 0, 0);
  const data = await workerRequest<unknown>(
    `/generations?limit=${safeLimit}&offset=${safeOffset}`,
  );
  return normalizeList(data);
}

export async function deleteCustomGeneration(id: string): Promise<void> {
  if (!ID_PATTERN.test(id)) {
    throw new ProviderError("Invalid generation id.", 400, "bad_request");
  }
  await workerRequest<void>(`/generations/${id}`, { method: "DELETE" });
}

export async function verifyCustomWorker(
  candidateKey?: string,
  baseUrl?: string,
): Promise<{ detail: string }> {
  const data = await workerRequest<unknown>(
    "/health",
    {},
    { key: candidateKey, baseUrl, timeoutMs: 10_000 },
  );

  const raw = asRecord(data) ?? {};
  const model = firstString(raw.model, raw.modelId);
  const gpu = firstString(raw.gpu, asRecord(raw.device)?.name);
  const parts = [model ? `model ${model}` : null, gpu ? `GPU ${gpu}` : null].filter(
    Boolean,
  );

  return {
    detail: parts.length
      ? `Worker online — ${parts.join(", ")}.`
      : "Worker online and accepting jobs.",
  };
}
