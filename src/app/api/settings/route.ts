import { connection } from "next/server";

import { RequestError, jsonError } from "@/lib/api";
import { catalogFor } from "@/lib/providers/catalog";
import { settingsSnapshot } from "@/lib/providers";
import {
  clearProviderCredentials,
  isProviderId,
  readProviderCredentials,
  readProviderSetting,
  saveProvider,
  saveProviderCredentials,
} from "@/lib/settings";
import type { ProviderId } from "@/lib/types";

type Json = Record<string, unknown>;

function readBody(value: unknown): Json {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new RequestError("Request body must be a JSON object.");
  }
  return value as Json;
}

function readProviderId(value: unknown): ProviderId {
  if (typeof value === "string" && isProviderId(value)) return value;
  throw new RequestError("Choose a supported provider.");
}

function readSecret(value: unknown, label: string): string {
  if (typeof value !== "string") {
    throw new RequestError(`Enter a ${label}.`);
  }
  const key = value.trim();
  if (!key) throw new RequestError(`Enter a ${label}.`);
  if (/\s/.test(key)) {
    throw new RequestError(`The ${label} can't contain spaces.`);
  }
  if (key.length < 8) {
    throw new RequestError(`That doesn't look like a valid ${label}.`);
  }
  if (key.length > 256) {
    throw new RequestError(`That ${label} is too long.`);
  }
  return key;
}

function readBaseUrl(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new RequestError(`Enter the ${label}.`);
  }
  const raw = value.trim();
  if (raw.length > 500) {
    throw new RequestError(`That ${label} is too long.`);
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new RequestError(
      `The ${label} is not valid — include https:// or http://.`,
    );
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new RequestError(`The ${label} must start with https:// or http://.`);
  }
  return raw.replace(/\/+$/, "");
}

function readModels(value: unknown): string[] {
  const list = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(",")
      : null;
  if (!list) throw new RequestError("Enter at least one model id.");

  const models = list
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter(Boolean);

  if (models.length === 0) {
    throw new RequestError("Enter at least one model id.");
  }
  if (models.length > 8) {
    throw new RequestError("Keep the model list to 8 entries or fewer.");
  }
  for (const model of models) {
    if (!/^[a-zA-Z0-9._:-]{1,64}$/.test(model)) {
      throw new RequestError(
        `"${model}" is not a valid model id. Use letters, numbers, dots, dashes or underscores.`,
      );
    }
  }

  return Array.from(new Set(models));
}

function assertEditable(id: ProviderId): void {
  const state = readProviderCredentials(id);
  if (state.envOverride) {
    throw new RequestError(
      `Environment variables control the ${catalogFor(id).label} credentials, so they can't be changed here.`,
      409,
      "env_override",
    );
  }
}

function saveCredentials(id: ProviderId, value: unknown): void {
  const catalog = catalogFor(id);
  const body = readBody(value);
  const next: {
    apiKey?: string;
    apiSecret?: string;
    baseUrl?: string;
    models?: string[];
  } = {};

  for (const field of catalog.fields) {
    if (!(field.key in body)) continue;
    const raw = body[field.key];

    if (raw === undefined || raw === null || raw === "") {
      next[field.key] = "";
      continue;
    }

    next[field.key] =
      field.key === "baseUrl"
        ? readBaseUrl(raw, field.label.toLowerCase())
        : readSecret(raw, field.label.toLowerCase());
  }

  if (id === "custom" && "models" in body) {
    next.models = readModels(body.models);
  }

  if (Object.keys(next).length === 0) return;
  assertEditable(id);
  saveProviderCredentials(id, next);
}

export async function GET() {
  await connection();
  return Response.json(settingsSnapshot());
}

export async function PUT(request: Request) {
  await connection();

  try {
    const payload = readBody(await request.json().catch(() => null));

    if ("provider" in payload) {
      if (readProviderSetting().envOverride) {
        throw new RequestError(
          "VIKON_PROVIDER is set in the environment, so the active provider can't be changed here.",
          409,
          "env_override",
        );
      }
      saveProvider(readProviderId(payload.provider));
    }

    if (payload.providers !== undefined) {
      for (const [id, value] of Object.entries(readBody(payload.providers))) {
        if (!isProviderId(id)) {
          throw new RequestError(`"${id}" is not a supported provider.`);
        }
        saveCredentials(id, value);
      }
    }

    // Compatibility with the old single-provider payload.
    if (payload.lumaApiKey !== undefined || payload.apiKey !== undefined) {
      saveCredentials("luma", {
        apiKey: payload.lumaApiKey ?? payload.apiKey,
      });
    }

    if (payload.custom !== undefined) {
      saveCredentials("custom", payload.custom);
    }

    return Response.json(settingsSnapshot());
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request) {
  await connection();

  try {
    const provider = readProviderId(
      new URL(request.url).searchParams.get("provider") ?? "luma",
    );

    assertEditable(provider);
    clearProviderCredentials(provider);

    return Response.json(settingsSnapshot());
  } catch (error) {
    return jsonError(error);
  }
}
