import "server-only";

import { forgetGeneration, rememberedGeneration } from "@/lib/history";
import { ProviderError, type ProviderCandidate } from "@/lib/providers/types";
import { readProviderCredentials } from "@/lib/settings";
import type {
  AspectRatio,
  CreateGenerationInput,
  Generation,
  GenerationListResponse,
  ModelOption,
} from "@/lib/types";
import {
  asRecord,
  firstString,
  listFromLocalHistory,
  normalizeGeneration,
  remember,
  requestJson,
  requestShape,
} from "@/lib/providers/shared";

const PROVIDER = "runway";
const BASE_URL = "https://api.dev.runwayml.com";
const API_VERSION = "2024-11-06";
const LABEL = "Runway";
const REQUEST_TIMEOUT_MS = 30_000;
const CREATE_TIMEOUT_MS = 60_000;

const RATIO_PIXELS: Record<AspectRatio, string> = {
  "16:9": "1280:720",
  "9:16": "720:1280",
  "1:1": "960:960",
  "4:3": "1104:832",
  "3:4": "832:1104",
  "21:9": "1584:672",
};

type Raw = Record<string, unknown>;

function credentials() {
  return readProviderCredentials(PROVIDER);
}

function apiKey(candidate?: ProviderCandidate): string {
  const key = candidate?.apiKey?.trim() || credentials().apiKey;
  if (!key) {
    throw new ProviderError(
      "The Runway API key is not configured.",
      501,
      "missing_api_key",
      "Create a key at https://dev.runway.com and add it in Settings (or set RUNWAY_API_KEY and restart).",
    );
  }
  return key;
}

async function runwayRequest<T>(
  path: string,
  init: RequestInit = {},
  options: { key?: string; timeoutMs?: number } = {},
): Promise<T> {
  return requestJson<T>(`${BASE_URL}${path}`, init, {
    providerLabel: LABEL,
    timeoutMs: options.timeoutMs ?? REQUEST_TIMEOUT_MS,
    headers: {
      authorization: `Bearer ${options.key ?? apiKey()}`,
      "x-runway-version": API_VERSION,
      ...(init.body ? { "content-type": "application/json" } : {}),
    },
  });
}

function seconds(input: CreateGenerationInput): number {
  return input.duration === "10s" ? 10 : 5;
}

function buildBody(input: CreateGenerationInput, image: boolean): Raw {
  const startFrame = input.startFrameUrl?.trim();
  const endFrame = input.endFrameUrl?.trim();

  if (image && !startFrame) {
    throw new ProviderError(
      "Runway image-to-video needs a start frame.",
      400,
      "bad_request",
      "Add a start frame URL, or remove the end frame.",
    );
  }
  if (endFrame && !startFrame) {
    throw new ProviderError(
      "Runway can't use an end frame without a start frame.",
      400,
      "bad_request",
      "Add a start frame URL, or remove the end frame.",
    );
  }

  return {
    model: input.model,
    promptText: input.prompt.trim(),
    ratio: RATIO_PIXELS[input.aspectRatio],
    duration: seconds(input),
    ...(image ? { promptImage: startFrame } : {}),
  };
}

function normalizeTask(
  value: unknown,
  stored?: Generation,
): Generation {
  const normalized = normalizeGeneration(value, PROVIDER);
  return {
    ...stored,
    ...normalized,
    provider: PROVIDER,
    request: normalized.request?.prompt ? normalized.request : stored?.request,
    model: normalized.model ?? stored?.model,
    failure_reason:
      normalized.failure_reason ?? stored?.failure_reason ?? null,
    assets: {
      ...stored?.assets,
      ...(normalized.assets?.video
        ? { video: normalized.assets.video }
        : {}),
    },
  };
}

export function isRunwayConfigured(): boolean {
  return Boolean(credentials().apiKey);
}

export function runwayModels(): ModelOption[] {
  return [
    { id: "gen4.5", label: "Gen-4.5", blurb: "Best quality, 5s / 10s" },
    { id: "gen4_turbo", label: "Gen-4 Turbo", blurb: "Faster and cheaper" },
  ];
}

export async function createRunwayGeneration(
  input: CreateGenerationInput,
): Promise<Generation> {
  const image = Boolean(input.startFrameUrl?.trim() || input.endFrameUrl?.trim());
  const body = buildBody(input, image);
  const created = await runwayRequest<Raw>(
    image ? "/v1/image_to_video" : "/v1/text_to_video",
    { method: "POST", body: JSON.stringify(body) },
    { timeoutMs: CREATE_TIMEOUT_MS },
  );

  const id = firstString(created.id);
  if (!id) {
    throw new ProviderError(
      "Runway returned a task without an id.",
      502,
      "bad_response",
    );
  }

  const generation: Generation = {
    id,
    state: "queued",
    failure_reason: null,
    created_at: firstString(created.createdAt),
    assets: {},
    model: input.model,
    provider: PROVIDER,
    request: requestShape(input),
  };

  remember(generation);
  return generation;
}

export async function getRunwayGeneration(id: string): Promise<Generation> {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
    throw new ProviderError("Invalid Runway task id.", 400, "bad_request");
  }
  const stored = rememberedGeneration(id);
  const data = await runwayRequest<Raw>(`/v1/tasks/${encodeURIComponent(id)}`);
  const generation = normalizeTask(data, stored);
  remember(generation);
  return generation;
}

export function listRunwayGenerations(
  limit: number,
  offset: number,
): Promise<GenerationListResponse> {
  return listFromLocalHistory(PROVIDER, getRunwayGeneration, limit, offset);
}

export async function deleteRunwayGeneration(id: string): Promise<void> {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
    throw new ProviderError("Invalid Runway task id.", 400, "bad_request");
  }
  try {
    await runwayRequest<void>(`/v1/tasks/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  } catch (error) {
    if (!(error instanceof ProviderError) || error.status !== 404) throw error;
  }
  forgetGeneration(id);
}

export async function verifyRunway(
  candidate?: ProviderCandidate,
): Promise<{ detail: string }> {
  const data = await runwayRequest<Raw>("/v1/avatars?limit=1", {}, {
    key: apiKey(candidate),
    timeoutMs: 15_000,
  });
  const avatars = Array.isArray(asRecord(data)?.data)
    ? (asRecord(data)?.data as unknown[]).length
    : undefined;

  return {
    detail:
      typeof avatars === "number"
        ? `Runway accepted the key — ${avatars} avatar${avatars === 1 ? "" : "s"} visible.`
        : "Runway accepted the key.",
  };
}
