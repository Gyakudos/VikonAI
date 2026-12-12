import { connection } from "next/server";

import { RequestError, jsonError } from "@/lib/api";
import { providerFor } from "@/lib/providers";
import type { ProviderId } from "@/lib/types";

type Json = Record<string, unknown>;

function readProvider(value: unknown): ProviderId | undefined {
  return value === "luma" || value === "custom" ? value : undefined;
}

function readCandidate(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const key = value.trim();
  if (/\s/.test(key)) {
    throw new RequestError("The API key can't contain spaces.");
  }
  return key;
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
    const baseUrl =
      typeof body.baseUrl === "string" && body.baseUrl.trim()
        ? body.baseUrl.trim()
        : undefined;

    const { detail } = await provider.verify(
      readCandidate(body.apiKey),
      baseUrl,
    );

    return Response.json({ ok: true, detail });
  } catch (error) {
    return jsonError(error);
  }
}
