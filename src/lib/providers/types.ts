import "server-only";

import type {
  CreateGenerationInput,
  Generation,
  GenerationListResponse,
  ModelOption,
  ProviderId,
} from "@/lib/types";

export class ProviderError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly hint?: string;

  constructor(message: string, status = 502, code?: string, hint?: string) {
    super(message);
    this.name = "ProviderError";
    this.status = status;
    this.code = code;
    this.hint = hint;
  }
}

export interface ProviderCandidate {
  apiKey?: string;
  apiSecret?: string;
  baseUrl?: string;
}

export interface ProviderSummary {
  id: ProviderId;
  label: string;
  configured: boolean;
  models: ModelOption[];
}

/**
 * Everything the studio needs from a video backend. Luma implements this
 * directly; the custom provider speaks the documented worker contract, so any
 * self-hosted server can be swapped in without touching the routes or the UI.
 */
export interface VideoProvider {
  id: ProviderId;
  label: string;
  isConfigured(): boolean;
  models(): ModelOption[];
  create(input: CreateGenerationInput): Promise<Generation>;
  get(id: string): Promise<Generation>;
  list(limit: number, offset: number): Promise<GenerationListResponse>;
  remove(id: string): Promise<void>;
  verify(candidate?: ProviderCandidate): Promise<{ detail: string }>;
}
