import { ProviderError } from "@/lib/providers/types";
import {
  ASPECT_RATIOS,
  DURATIONS,
  RESOLUTIONS,
  type AspectRatio,
  type CreateGenerationInput,
  type Duration,
  type Resolution,
} from "@/lib/types";

export class RequestError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 400, code = "bad_request") {
    super(message);
    this.name = "RequestError";
    this.status = status;
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalUrl(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") {
    throw new RequestError(`${field} must be a URL string.`);
  }
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new RequestError(`${field} is not a valid URL.`);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new RequestError(`${field} must start with https:// or http://`);
  }
  return url.toString();
}

function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
  field: string,
): T {
  if (value === undefined) return fallback;
  if (typeof value === "string" && (allowed as readonly string[]).includes(value)) {
    return value as T;
  }
  throw new RequestError(
    `${field} must be one of: ${allowed.join(", ")}.`,
  );
}

export function parseCreateInput(payload: unknown): CreateGenerationInput {
  if (!isRecord(payload)) {
    throw new RequestError("Request body must be a JSON object.");
  }

  const prompt = typeof payload.prompt === "string" ? payload.prompt.trim() : "";
  if (!prompt) {
    throw new RequestError("A prompt is required.");
  }
  if (prompt.length > 2000) {
    throw new RequestError("Prompts are limited to 2000 characters.");
  }

  const startFrameUrl = optionalUrl(payload.startFrameUrl, "startFrameUrl");
  const endFrameUrl = optionalUrl(payload.endFrameUrl, "endFrameUrl");

  if (startFrameUrl && endFrameUrl && startFrameUrl === endFrameUrl) {
    throw new RequestError(
      "The start and end frames must be different images.",
    );
  }

  const model = typeof payload.model === "string" ? payload.model.trim() : "";
  if (model && !/^[a-zA-Z0-9._:-]{1,64}$/.test(model)) {
    throw new RequestError("model is not a valid model id.");
  }

  return {
    prompt,
    model,
    aspectRatio: oneOf<AspectRatio>(
      payload.aspectRatio,
      ASPECT_RATIOS,
      "16:9",
      "aspectRatio",
    ),
    resolution: oneOf<Resolution>(
      payload.resolution,
      RESOLUTIONS,
      "720p",
      "resolution",
    ),
    duration: oneOf<Duration>(payload.duration, DURATIONS, "5s", "duration"),
    loop: payload.loop === true,
    startFrameUrl,
    endFrameUrl,
  };
}

export function jsonError(error: unknown): Response {
  if (error instanceof RequestError) {
    return Response.json(
      { error: error.message, code: error.code },
      { status: error.status },
    );
  }
  if (error instanceof ProviderError) {
    return Response.json(
      { error: error.message, code: error.code, hint: error.hint },
      { status: error.status },
    );
  }
  console.error("[vikon] unhandled error", error);
  return Response.json(
    { error: "Something went wrong on the server." },
    { status: 500 },
  );
}
