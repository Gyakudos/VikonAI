import "server-only";

import { deleteMediaFile } from "@/lib/media";
import { forgetGeneration, rememberedGeneration } from "@/lib/history";
import { ProviderError, type ProviderCandidate } from "@/lib/providers/types";
import { readProviderCredentials } from "@/lib/settings";
import type {
  CreateGenerationInput,
  Generation,
  GenerationListResponse,
} from "@/lib/types";
import {
  asRecord,
  fetchImage,
  firstString,
  listFromLocalHistory,
  remember,
  requestJson,
  requestShape,
  storeMedia,
} from "@/lib/providers/shared";

const PROVIDER = "google";
const BASE_URL = "https://generativelanguage.googleapis.com/v1beta";
const MODEL = "gemini-omni-1.2-flash";
const LABEL = "Google Omni";
const REQUEST_TIMEOUT_MS = 30_000;
const RENDER_TIMEOUT_MS = 300_000;

type Raw = Record<string, unknown>;

function credentials() {
  return readProviderCredentials(PROVIDER);
}

function apiKey(candidate?: ProviderCandidate): string {
  const key = candidate?.apiKey?.trim() || credentials().apiKey;
  if (!key) {
    throw new ProviderError(
      "The Google AI Studio API key is not configured.",
      501,
      "missing_api_key",
      "Create a key at https://aistudio.google.com/apikey and add it in Settings (or set GEMINI_API_KEY and restart).",
    );
  }
  return key;
}

function googleRequest<T>(
  path: string,
  init: RequestInit = {},
  options: { key?: string; timeoutMs?: number } = {},
): Promise<T> {
  const key = options.key ?? apiKey();
  return requestJson<T>(`${BASE_URL}${path}${path.includes("?") ? "&" : "?"}key=${encodeURIComponent(key)}`, init, {
    providerLabel: LABEL,
    timeoutMs: options.timeoutMs ?? REQUEST_TIMEOUT_MS,
    headers: init.body ? { "content-type": "application/json" } : undefined,
  });
}

function newId(): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `omni_${Date.now().toString(36)}_${random}`;
}

function readVideo(value: unknown): { data: string; mimeType: string } | null {
  const steps = Array.isArray(asRecord(value)?.steps)
    ? (asRecord(value)?.steps as unknown[])
    : [];

  for (const step of steps) {
    const content = Array.isArray(asRecord(step)?.content)
      ? (asRecord(step)?.content as unknown[])
      : [];
    for (const item of content) {
      const record = asRecord(item);
      const data = firstString(record?.data);
      if (record?.type === "video" && data) {
        return {
          data,
          mimeType: firstString(record.mime_type, record.mimeType) ?? "video/mp4",
        };
      }
    }
  }
  return null;
}

export function isGoogleConfigured(): boolean {
  return Boolean(credentials().apiKey);
}

export async function createGoogleGeneration(
  input: CreateGenerationInput,
): Promise<Generation> {
  const startFrame = input.startFrameUrl?.trim();
  const endFrame = input.endFrameUrl?.trim();

  if (endFrame && !startFrame) {
    throw new ProviderError(
      "Omni needs a start frame when an end frame is set.",
      400,
      "bad_request",
      "Add a start frame URL, or remove the end frame.",
    );
  }

  const prompt = input.prompt.trim();
  const parts: unknown[] = [];

  for (const frame of [startFrame, endFrame]) {
    if (!frame) continue;
    const image = await fetchImage(frame);
    parts.push({
      type: "image",
      data: image.data,
      mime_type: image.mimeType,
    });
  }
  parts.push({ type: "text", text: prompt });

  const body = {
    model: input.model || MODEL,
    input: startFrame || endFrame ? parts : prompt,
    response_format: {
      type: "video",
      aspect_ratio: input.aspectRatio,
      resolution: input.resolution,
      duration: input.duration,
    },
  };

  const data = await googleRequest<Raw>("/interactions", {
    method: "POST",
    body: JSON.stringify(body),
  }, { timeoutMs: RENDER_TIMEOUT_MS });

  const status = firstString(data.status)?.toLowerCase();
  if (status === "failed" || status === "error") {
    throw new ProviderError(
      firstString(asRecord(data.error)?.message, data.message) ??
        "Omni could not render this prompt.",
      502,
      "provider_error",
    );
  }

  const video = readVideo(data);
  if (!video) {
    throw new ProviderError(
      "Omni returned a response without video data.",
      502,
      "bad_response",
      "Try the prompt again — the interaction may have been interrupted.",
    );
  }

  const id = newId();
  const url = await storeMedia(id, Buffer.from(video.data, "base64"));

  const generation: Generation = {
    id,
    state: "completed",
    failure_reason: null,
    created_at: new Date().toISOString(),
    assets: { video: url },
    model: input.model || MODEL,
    provider: PROVIDER,
    request: requestShape(input),
  };

  remember(generation);
  return generation;
}

export async function getGoogleGeneration(id: string): Promise<Generation> {
  const generation = rememberedGeneration(id);
  if (!generation || (generation.provider ?? "luma") !== PROVIDER) {
    throw new ProviderError(
      "That Omni render is no longer in local history.",
      404,
      "not_found",
    );
  }
  return generation;
}

export function listGoogleGenerations(
  limit: number,
  offset: number,
): Promise<GenerationListResponse> {
  return listFromLocalHistory(PROVIDER, getGoogleGeneration, limit, offset);
}

export async function deleteGoogleGeneration(id: string): Promise<void> {
  deleteMediaFile(id);
  forgetGeneration(id);
}

export async function verifyGoogle(
  candidate?: ProviderCandidate,
): Promise<{ detail: string }> {
  const key = apiKey(candidate);
  const data = await googleRequest<Raw>("/models?pageSize=1000", {}, {
    key,
    timeoutMs: 15_000,
  });

  const models = Array.isArray(data.models) ? data.models : [];
  const hasOmni = models.some((entry) => {
    const name = firstString(asRecord(entry)?.name);
    return name === MODEL || name === `models/${MODEL}` || name?.endsWith(MODEL);
  });

  return {
    detail: hasOmni
      ? "Google accepted the key and Omni is available."
      : "Google accepted the key, but Omni is not listed for this project.",
  };
}
