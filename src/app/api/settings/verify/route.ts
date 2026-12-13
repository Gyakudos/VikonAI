import { connection } from "next/server";

import { RequestError, jsonError } from "@/lib/api";
import { providerFor } from "@/lib/providers";
import { isProviderId } from "@/lib/settings";
import type { ProviderCandidate } from "@/lib/providers/types";
import type { ProviderId } from "@/lib/types";

type Json = Record<string, unknown>;

function readProvider(value: unknown): ProviderId | undefined {
  return typeof value === "string" && isProviderId(value) ? value : undefined;
}

function readSecret(value: unknown, label: string): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const key = value.trim();
  if (/\s/.test(key)) {
    throw new RequestError(`The ${label} can't contain spaces.`);
  }
  return key;
}

function readBaseUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const raw = value.trim();
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new RequestError("The worker URL is not valid.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new RequestError("The worker URL must start with https:// or http://.");
  }
  return raw.replace(/\/+$/, "");
}

// Makes a real, read-only call so the settings dialog can confirm a key or a
// worker before the user spends money or time on a render.
export async function POST(request: Request) {
  await connection();

  try {
    const payload = await request.json().catch(() => null);
    const body: Json =
      typeof payload === "object" && payload !== null && !Array.isArray(payload)
        ? (payload as Json)
        : {};

    const provider = providerFor(readProvider(body.provider));

    // The old payload sent the key as `apiKey`; accept both shapes.
    const candidate: ProviderCandidate = {
      apiKey: readSecret(body.apiKey, "API key"),
      apiSecret: readSecret(body.apiSecret, "secret key"),
      baseUrl: readBaseUrl(body.baseUrl),
    };

    const result = await provider.verify(candidate);
    return Response.json({ ok: true, ...result });
  } catch (error) {
    return jsonError(error);
  }
}
