import "server-only";

import { deleteMediaFile } from "@/lib/media";
import { forgetGeneration, rememberedGeneration } from "@/lib/history";
import { ProviderError, type ProviderCandidate } from "@/lib/providers/types";
import { readProviderCredentials } from "@/lib/settings";
import type {
  CreateGenerationInput,
  Generation,
  GenerationListResponse,
  ModelOption,
} from "@/lib/types";
import {
  listFromLocalHistory,
  normalizeGeneration,
  remember,
  requestJson,
  requestShape,
  storeMedia,
} from "@/lib/providers/shared";

const PROVIDER = "openai";
const BASE_URL = "https://api.openai.com/v1";
const LABEL = "OpenAI Sora";
const REQUEST_TIMEOUT_MS = 30_000;
const CREATE_TIMEOUT_MS = 60_000;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

type Raw = Record<string, unknown>;

function credentials() {
  return readProviderCredentials(PROVIDER);
}

function apiKey(candidate?: ProviderCandidate): string {
  const key = candidate?.apiKey?.trim() || credentials().apiKey;
  if (!key) {
    throw new ProviderError(
      "The OpenAI API key is not configured.",
      501,
      "missing_api_key",
      "Add an OpenAI key in Settings (or set OPENAI_API_KEY and restart). The Sora Videos API is retired, so this is mainly useful with a compatible endpoint.",
    );
  }
  return key;
}

async function openaiRequest<T>(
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

function seconds(input: CreateGenerationInput): string {
  return input.duration === "10s" ? "12" : "4";
}

function size(input: CreateGenerationInput): string {
  return input.aspectRatio === "9:16" ? "720x1280" : "1280x720";
}

async function downloadContent(id: string): Promise<string | null> {
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}/videos/${encodeURIComponent(id)}/content`, {
      headers: { authorization: `Bearer ${apiKey()}` },
      cache: "no-store",
      signal: AbortSignal.timeout(120_000),
    });
  } catch {
    return null;
  }

  if (!response.ok) return null;

  try {
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.byteLength === 0) return null;
    return await storeMedia(id, bytes);
  } catch {
    return null;
  }
}

export function isOpenaiConfigured(): boolean {
  return Boolean(credentials().apiKey);
}

export function openaiModels(): ModelOption[] {
  return [
    { id: "sora-2", label: "Sora 2", blurb: "Standard quality · retired API" },
    { id: "sora-2-pro", label: "Sora 2 Pro", blurb: "Higher fidelity · retired API" },
  ];
}

export async function createOpenaiGeneration(
  input: CreateGenerationInput,
): Promise<Generation> {
  const body = {
    model: input.model,
    prompt: input.prompt.trim(),
    size: size(input),
    seconds: seconds(input),
  };

  const data = await openaiRequest<Raw>(
    "/videos",
    { method: "POST", body: JSON.stringify(body) },
    { timeoutMs: CREATE_TIMEOUT_MS },
  );

  const normalized = normalizeGeneration(data, PROVIDER);
  const generation: Generation = {
    ...normalized,
    model: normalized.model ?? input.model,
    provider: PROVIDER,
    request: requestShape(input),
  };

  remember(generation);
  return generation;
}

export async function getOpenaiGeneration(id: string): Promise<Generation> {
  if (!ID_PATTERN.test(id)) {
    throw new ProviderError("Invalid Sora video id.", 400, "bad_request");
  }

  const stored = rememberedGeneration(id);
  const data = await openaiRequest<Raw>(`/videos/${encodeURIComponent(id)}`);
  const fresh = normalizeGeneration(data, PROVIDER);

  let video = fresh.assets?.video ?? stored?.assets?.video;
  const local = video?.startsWith("/api/media/");
  if (fresh.state === "completed" && !local) {
    video = (await downloadContent(id)) ?? video;
  }

  const generation: Generation = {
    ...stored,
    ...fresh,
    provider: PROVIDER,
    request: stored?.request ?? fresh.request,
    model: fresh.model ?? stored?.model,
    failure_reason: fresh.failure_reason ?? stored?.failure_reason ?? null,
    assets: {
      ...stored?.assets,
      ...(video ? { video } : {}),
    },
  };

  remember(generation);
  return generation;
}

export function listOpenaiGenerations(
  limit: number,
  offset: number,
): Promise<GenerationListResponse> {
  return listFromLocalHistory(PROVIDER, getOpenaiGeneration, limit, offset);
}

export async function deleteOpenaiGeneration(id: string): Promise<void> {
  if (!ID_PATTERN.test(id)) {
    throw new ProviderError("Invalid Sora video id.", 400, "bad_request");
  }
  try {
    await openaiRequest<void>(`/videos/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  } catch (error) {
    if (!(error instanceof ProviderError) || error.status !== 404) throw error;
  }
  deleteMediaFile(id);
  forgetGeneration(id);
}

export async function verifyOpenai(
  candidate?: ProviderCandidate,
): Promise<{ detail: string }> {
  const data = await openaiRequest<Raw>("/models", {}, {
    key: apiKey(candidate),
    timeoutMs: 15_000,
  });
  const models = Array.isArray(data.data) ? data.data.length : undefined;

  return {
    detail:
      typeof models === "number"
        ? `OpenAI accepted the key — ${models} models visible. The Sora Videos API is retired.`
        : "OpenAI accepted the key. The Sora Videos API is retired.",
  };
}
