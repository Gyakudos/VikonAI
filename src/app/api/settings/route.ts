import { connection } from "next/server";

import { RequestError, jsonError } from "@/lib/api";
import { settingsSnapshot } from "@/lib/providers";
import {
  clearApiKey,
  clearCustomConfig,
  readCustomState,
  readKeyState,
  readProviderSetting,
  saveApiKey,
  saveCustomConfig,
  saveProvider,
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
  if (value === "luma" || value === "custom") return value;
  throw new RequestError("provider must be luma or custom.");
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

function readBaseUrl(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new RequestError("Enter the worker URL.");
  }
  const raw = value.trim();
  if (raw.length > 500) {
    throw new RequestError("That worker URL is too long.");
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new RequestError(
      "The worker URL is not valid — include https:// or http://.",
    );
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new RequestError("The worker URL must start with https:// or http://.");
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

    const lumaKey = payload.lumaApiKey ?? payload.apiKey;
    if (lumaKey !== undefined) {
      if (readKeyState().envOverride) {
        throw new RequestError(
          "LUMA_AGENTS_API_KEY is set in the environment, so the saved key can't be changed here.",
          409,
          "env_override",
        );
      }
      saveApiKey(readSecret(lumaKey, "Luma API key"));
    }

    if (payload.custom !== undefined) {
      if (readCustomState().envOverride) {
        throw new RequestError(
          "VIKON_CUSTOM_BASE_URL is set in the environment, so the saved worker settings can't be changed here.",
          409,
          "env_override",
        );
      }
      const custom = readBody(payload.custom);
      const apiKey =
        custom.apiKey === undefined || custom.apiKey === ""
          ? undefined
          : readSecret(custom.apiKey, "worker API key");

      saveCustomConfig({
        baseUrl: readBaseUrl(custom.baseUrl),
        ...(apiKey !== undefined ? { apiKey } : {}),
        models: readModels(custom.models),
      });
    }

    return Response.json(settingsSnapshot());
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request) {
  await connection();

  try {
    const provider = new URL(request.url).searchParams.get("provider") ?? "luma";

    if (provider === "custom") {
      if (readCustomState().envOverride) {
        throw new RequestError(
          "VIKON_CUSTOM_BASE_URL is set in the environment, so there is nothing saved to remove.",
          409,
          "env_override",
        );
      }
      clearCustomConfig();
    } else if (provider === "luma") {
      if (readKeyState().envOverride) {
        throw new RequestError(
          "LUMA_AGENTS_API_KEY is set in the environment, so there is no saved key to remove.",
          409,
          "env_override",
        );
      }
      clearApiKey();
    } else {
      throw new RequestError("provider must be luma or custom.");
    }

    return Response.json(settingsSnapshot());
  } catch (error) {
    return jsonError(error);
  }
}
