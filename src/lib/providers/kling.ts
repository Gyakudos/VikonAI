import "server-only";

import { createHmac } from "node:crypto";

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
  asRecord,
  firstString,
  listFromLocalHistory,
  remember,
  requestJson,
  requestShape,
} from "@/lib/providers/shared";

const PROVIDER = "kling";
const BASE_URL = "https://api.klingai.com";
const LABEL = "Kling";
const REQUEST_TIMEOUT_MS = 30_000;
const CREATE_TIMEOUT_MS = 60_000;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

type Raw = Record<string, unknown>;
type TaskPath = "text2video" | "image2video";

interface KlingCredentials {
  accessKey: string;
  secretKey: string;
}

function credentials(): KlingCredentials | undefined {
  const state = readProviderCredentials(PROVIDER);
  if (!state.apiKey || !state.apiSecret) return undefined;
  return { accessKey: state.apiKey, secretKey: state.apiSecret };
}

function resolveCredentials(candidate?: ProviderCandidate): KlingCredentials {
  const accessKey = candidate?.apiKey?.trim();
  const secretKey = candidate?.apiSecret?.trim();
  const stored = credentials();

  if (accessKey && secretKey) return { accessKey, secretKey };
  if (stored) return stored;

  throw new ProviderError(
    "Kling credentials are not configured.",
    501,
    "missing_api_key",
    "Add the Kling access key and secret key in Settings (or set KLING_ACCESS_KEY and KLING_SECRET_KEY).",
  );
}

function base64url(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

function signToken({ accessKey, secretKey }: KlingCredentials): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64url(
    JSON.stringify({ iss: accessKey, exp: now + 1800, nbf: now - 5 }),
  );
  const body = `${header}.${payload}`;
  const signature = createHmac("sha256", secretKey)
    .update(body)
    .digest("base64url");
  return `${body}.${signature}`;
}

async function klingRequest<T>(
  path: string,
  init: RequestInit = {},
  options: {
    candidate?: ProviderCandidate;
    timeoutMs?: number;
    allowMissing?: boolean;
  } = {},
): Promise<T> {
  const token = signToken(resolveCredentials(options.candidate));
  const data = await requestJson<T>(`${BASE_URL}${path}`, init, {
    providerLabel: LABEL,
    timeoutMs: options.timeoutMs ?? REQUEST_TIMEOUT_MS,
    headers: {
      authorization: `Bearer ${token}`,
      ...(init.body ? { "content-type": "application/json" } : {}),
    },
  });

  const record = asRecord(data);
  const code = record?.code;
  if (typeof code === "number" && code !== 0) {
    if (options.allowMissing && (code === 1201 || code === 1203)) {
      throw new ProviderError(
        firstString(record?.message) ?? "Kling task not found.",
        404,
        "not_found",
      );
    }
    throw new ProviderError(
      firstString(record?.message) ?? "Kling rejected the request.",
      502,
      "provider_error",
    );
  }

  return data;
}

function seconds(input: CreateGenerationInput): string {
  return input.duration === "10s" ? "10" : "5";
}

function buildBody(input: CreateGenerationInput, image: boolean): Raw {
  const startFrame = input.startFrameUrl?.trim();
  const endFrame = input.endFrameUrl?.trim();

  if (image && !startFrame) {
    throw new ProviderError(
      "Kling image-to-video needs a start frame.",
      400,
      "bad_request",
      "Add a start frame URL, or remove the end frame.",
    );
  }

  const body: Raw = {
    model_name: input.model,
    prompt: input.prompt.trim(),
    negative_prompt: "",
    mode: input.resolution === "1080p" ? "pro" : "std",
    duration: seconds(input),
  };

  if (image) {
    body.image = startFrame;
    if (endFrame) body.image_tail = endFrame;
  } else {
    body.aspect_ratio = input.aspectRatio;
  }

  return body;
}

function normalizeStatus(value: unknown): Generation["state"] {
  const status = String(value ?? "").toLowerCase();
  if (status === "succeed" || status === "succeeded" || status === "success") {
    return "completed";
  }
  if (status === "failed" || status === "fail" || status === "cancelled") {
    return "failed";
  }
  if (status === "processing") return "dreaming";
  return "queued";
}

function normalizeTask(value: unknown, stored?: Generation): Generation {
  const raw = asRecord(value) ?? {};
  const data = asRecord(raw.data) ?? raw;
  const id =
    firstString(data.task_id, data.taskId, data.id) ??
    stored?.id ??
    "";
  if (!id) {
    throw new ProviderError(
      "Kling returned a task without an id.",
      502,
      "bad_response",
    );
  }

  const result = asRecord(data.task_result);
  const videos = Array.isArray(result?.videos) ? result.videos : [];
  const video = firstString(
    ...videos.map((entry) => firstString(asRecord(entry)?.url)),
  );

  const created = data.created_at;
  const createdAt =
    typeof created === "number" && Number.isFinite(created)
      ? new Date(created).toISOString()
      : firstString(created) ?? stored?.created_at;

  return {
    ...stored,
    id,
    state: normalizeStatus(data.task_status ?? data.status),
    failure_reason:
      firstString(data.task_status_msg, data.failure_reason) ??
      stored?.failure_reason ??
      null,
    created_at: createdAt,
    assets: {
      ...stored?.assets,
      ...(video ? { video } : {}),
    },
    model: firstString(data.model_name, data.model) ?? stored?.model,
    provider: PROVIDER,
    request: stored?.request,
  };
}

function taskPaths(stored?: Generation): TaskPath[] {
  const image = Boolean(stored?.request?.keyframes);
  return image
    ? ["image2video", "text2video"]
    : ["text2video", "image2video"];
}

export function isKlingConfigured(): boolean {
  return Boolean(credentials());
}

export function klingModels(): ModelOption[] {
  return [
    { id: "kling-v2-6", label: "Kling 2.6", blurb: "Latest Kling model" },
    { id: "kling-v2-5-turbo", label: "Kling 2.5 Turbo", blurb: "Faster renders" },
  ];
}

export async function createKlingGeneration(
  input: CreateGenerationInput,
): Promise<Generation> {
  const image = Boolean(input.startFrameUrl?.trim() || input.endFrameUrl?.trim());
  const path: TaskPath = image ? "image2video" : "text2video";
  const body = buildBody(input, image);

  const data = await klingRequest<Raw>(
    `/v1/videos/${path}`,
    { method: "POST", body: JSON.stringify(body) },
    { timeoutMs: CREATE_TIMEOUT_MS },
  );

  const generation = normalizeTask(data);
  const result: Generation = {
    ...generation,
    model: input.model,
    request: requestShape(input),
  };

  remember(result);
  return result;
}

export async function getKlingGeneration(id: string): Promise<Generation> {
  if (!ID_PATTERN.test(id)) {
    throw new ProviderError("Invalid Kling task id.", 400, "bad_request");
  }

  const stored = rememberedGeneration(id);
  let lastError: unknown;

  for (const path of taskPaths(stored)) {
    try {
      const data = await klingRequest<Raw>(
        `/v1/videos/${path}/${encodeURIComponent(id)}`,
        {},
        { allowMissing: true },
      );
      const generation = normalizeTask(data, stored);
      remember(generation);
      return generation;
    } catch (error) {
      if (error instanceof ProviderError && error.status === 404) {
        lastError = error;
        continue;
      }
      throw error;
    }
  }

  throw lastError instanceof ProviderError
    ? lastError
    : new ProviderError("Kling task not found.", 404, "not_found");
}

export function listKlingGenerations(
  limit: number,
  offset: number,
): Promise<GenerationListResponse> {
  return listFromLocalHistory(PROVIDER, getKlingGeneration, limit, offset);
}

export function deleteKlingGeneration(id: string): Promise<void> {
  forgetGeneration(id);
  return Promise.resolve();
}

export async function verifyKling(
  candidate?: ProviderCandidate,
): Promise<{ detail: string }> {
  await klingRequest<Raw>(
    "/v1/videos/text2video?pageNum=1&pageSize=1",
    {},
    { candidate, timeoutMs: 15_000 },
  );
  return { detail: "Kling accepted the access and secret keys." };
}
