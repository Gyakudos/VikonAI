import "server-only";

import { forgetGeneration, rememberedGeneration } from "@/lib/history";
import { ProviderError, type ProviderCandidate } from "@/lib/providers/types";
import { readProviderCredentials } from "@/lib/settings";
import type {
  CreateGenerationInput,
  Generation,
  GenerationListResponse,
  ModelOption,
  Resolution,
} from "@/lib/types";
import {
  asRecord,
  firstString,
  listFromLocalHistory,
  remember,
  requestJson,
  requestShape,
} from "@/lib/providers/shared";

const PROVIDER = "minimax";
const BASE_URL = "https://api.minimax.io";
const LABEL = "MiniMax";
const REQUEST_TIMEOUT_MS = 30_000;
const CREATE_TIMEOUT_MS = 60_000;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

type Raw = Record<string, unknown>;

const RESOLUTIONS: Record<Resolution, string> = {
  "360p": "480P",
  "540p": "480P",
  "720p": "768P",
  "1080p": "2K",
};

function credentials() {
  return readProviderCredentials(PROVIDER);
}

function apiKey(candidate?: ProviderCandidate): string {
  const key = candidate?.apiKey?.trim() || credentials().apiKey;
  if (!key) {
    throw new ProviderError(
      "The MiniMax API key is not configured.",
      501,
      "missing_api_key",
      "Create a key at https://platform.minimax.io and add it in Settings (or set MINIMAX_API_KEY and restart).",
    );
  }
  return key;
}

async function minimaxRequest<T>(
  path: string,
  init: RequestInit = {},
  options: { key?: string; timeoutMs?: number } = {},
): Promise<T> {
  return requestJson<T>(`${BASE_URL}${path}`, init, {
    providerLabel: LABEL,
    timeoutMs: options.timeoutMs ?? REQUEST_TIMEOUT_MS,
    headers: {
      authorization: `Bearer ${options.key ?? apiKey()}`,
      ...(init.body ? { "content-type": "application/json" } : {}),
    },
  });
}

function durationSeconds(input: CreateGenerationInput): number {
  return input.duration === "10s" ? 10 : 5;
}

function buildBody(input: CreateGenerationInput): Raw {
  const startFrame = input.startFrameUrl?.trim();
  const endFrame = input.endFrameUrl?.trim();
  const content: Raw[] = [{ type: "text", text: input.prompt.trim() }];

  if (startFrame) {
    content.push({
      type: "image_url",
      image_url: { url: startFrame },
      role: "first_frame",
    });
  }
  if (endFrame) {
    if (!startFrame) {
      throw new ProviderError(
        "MiniMax needs a start frame when an end frame is set.",
        400,
        "bad_request",
        "Add a start frame URL, or remove the end frame.",
      );
    }
    content.push({
      type: "image_url",
      image_url: { url: endFrame },
      role: "last_frame",
    });
  }

  return {
    model: input.model,
    content,
    resolution: RESOLUTIONS[input.resolution],
    duration: durationSeconds(input),
    ratio: startFrame || endFrame ? "adaptive" : input.aspectRatio,
    generate_audio: true,
  };
}

function normalizeStatus(value: unknown): Generation["state"] {
  const status = String(value ?? "").toLowerCase();
  if (status === "succeeded" || status === "success") return "completed";
  if (status === "failed" || status === "cancelled" || status === "canceled") {
    return "failed";
  }
  if (status === "running" || status === "processing") return "dreaming";
  return "queued";
}

function normalizeTask(value: unknown, stored?: Generation): Generation {
  const raw = asRecord(value) ?? {};
  const task = asRecord(raw.task) ?? raw;
  const id = firstString(task.id, task.task_id) ?? stored?.id ?? "";
  if (!id) {
    throw new ProviderError(
      "MiniMax returned a task without an id.",
      502,
      "bad_response",
    );
  }

  const content = asRecord(task.content);
  const error = asRecord(task.error);
  const created = task.created_at;
  const createdAt =
    typeof created === "number" && Number.isFinite(created)
      ? new Date(created * 1000).toISOString()
      : firstString(created) ?? stored?.created_at;

  return {
    ...stored,
    id,
    state: normalizeStatus(task.status),
    failure_reason:
      firstString(error?.message, task.failure_reason) ??
      stored?.failure_reason ??
      null,
    created_at: createdAt,
    assets: {
      ...stored?.assets,
      ...(firstString(content?.url)
        ? { video: firstString(content?.url) }
        : {}),
    },
    model: firstString(task.model) ?? stored?.model,
    provider: PROVIDER,
    request: stored?.request,
  };
}

export function isMinimaxConfigured(): boolean {
  return Boolean(credentials().apiKey);
}

export function minimaxModels(): ModelOption[] {
  return [
    {
      id: "MiniMax-H3",
      label: "Hailuo H3",
      blurb: "Best quality, native audio, 5s / 10s",
    },
    {
      id: "MiniMax-H3-Highspeed",
      label: "Hailuo H3 Highspeed",
      blurb: "Faster, lower cost",
    },
    {
      id: "MiniMax-H3-Lite",
      label: "Hailuo H3 Lite",
      blurb: "Lightweight previews",
    },
  ];
}

export async function createMinimaxGeneration(
  input: CreateGenerationInput,
): Promise<Generation> {
  const body = buildBody(input);
  const data = await minimaxRequest<Raw>(
    "/v2/video_generation",
    { method: "POST", body: JSON.stringify(body) },
    { timeoutMs: CREATE_TIMEOUT_MS },
  );

  const id = firstString(data.task_id, data.id);
  if (!id) {
    throw new ProviderError(
      "MiniMax returned a task without an id.",
      502,
      "bad_response",
    );
  }

  const generation: Generation = {
    id,
    state: "queued",
    failure_reason: null,
    created_at: new Date().toISOString(),
    assets: {},
    model: input.model,
    provider: PROVIDER,
    request: requestShape(input),
  };

  remember(generation);
  return generation;
}

export async function getMinimaxGeneration(id: string): Promise<Generation> {
  if (!ID_PATTERN.test(id)) {
    throw new ProviderError("Invalid MiniMax task id.", 400, "bad_request");
  }
  const stored = rememberedGeneration(id);
  const data = await minimaxRequest<Raw>(
    `/v2/query/video_generation/${encodeURIComponent(id)}`,
  );
  const generation = normalizeTask(data, stored);
  remember(generation);
  return generation;
}

export function listMinimaxGenerations(
  limit: number,
  offset: number,
): Promise<GenerationListResponse> {
  return listFromLocalHistory(PROVIDER, getMinimaxGeneration, limit, offset);
}

export function deleteMinimaxGeneration(id: string): Promise<void> {
  forgetGeneration(id);
  return Promise.resolve();
}

export async function verifyMinimax(
  candidate?: ProviderCandidate,
): Promise<{ detail: string }> {
  try {
    await minimaxRequest<Raw>(
      "/v2/query/video_generation/0",
      {},
      { key: apiKey(candidate), timeoutMs: 15_000 },
    );
    return { detail: "MiniMax accepted the key." };
  } catch (error) {
    // A missing task proves the key worked; authentication failures are 401.
    if (
      error instanceof ProviderError &&
      (error.status === 400 || error.status === 404)
    ) {
      return { detail: "MiniMax accepted the key." };
    }
    throw error;
  }
}
