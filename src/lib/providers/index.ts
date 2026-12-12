import "server-only";

import {
  createVideoGeneration as lumaCreate,
  deleteGeneration as lumaDelete,
  getGeneration as lumaGet,
  hasLumaKey,
  listGenerations as lumaList,
  verifyLumaKey,
} from "@/lib/luma";
import {
  createCustomGeneration,
  deleteCustomGeneration,
  getCustomGeneration,
  isCustomConfigured,
  listCustomGenerations,
  verifyCustomWorker,
} from "@/lib/providers/custom";
import { ProviderError, type VideoProvider } from "@/lib/providers/types";
import {
  configPath,
  lumaKeyNeedsReplacement,
  maskApiKey,
  readCustomState,
  readKeyState,
  readProviderSetting,
} from "@/lib/settings";
import {
  PROVIDERS,
  VIDEO_MODELS,
  type CreateGenerationInput,
  type Generation,
  type GenerationListResponse,
  type ModelOption,
  type ProviderId,
  type ProviderState,
  type PublicConfig,
  type SettingsPayload,
} from "@/lib/types";

const LUMA_MODELS: ModelOption[] = VIDEO_MODELS.map((model) => ({
  id: model.id,
  label: model.label,
  blurb: model.blurb,
}));

function prettyModelId(id: string): string {
  return id
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

export function customModels(): ModelOption[] {
  return readCustomState().models.map((id) => ({
    id,
    label: prettyModelId(id),
  }));
}

const providers: Record<ProviderId, VideoProvider> = {
  luma: {
    id: "luma",
    label: "Luma Ray 3.2",
    isConfigured: hasLumaKey,
    models: () => LUMA_MODELS,
    create: lumaCreate,
    get: lumaGet,
    list: lumaList,
    remove: lumaDelete,
    verify: async (candidate) => {
      const { credits } = await verifyLumaKey(candidate);
      return {
        detail:
          typeof credits === "number"
            ? `Luma accepted the key — ${credits.toLocaleString("en-US")} credits available.`
            : "Luma accepted the key.",
      };
    },
  },
  custom: {
    id: "custom",
    label: "Self-hosted",
    isConfigured: isCustomConfigured,
    models: customModels,
    create: createCustomGeneration,
    get: getCustomGeneration,
    list: listCustomGenerations,
    remove: deleteCustomGeneration,
    verify: verifyCustomWorker,
  },
};

export function activeProviderId(): ProviderId {
  return readProviderSetting().provider;
}

export function providerFor(id: ProviderId = activeProviderId()): VideoProvider {
  return providers[id];
}

export function providerLabel(id: ProviderId = activeProviderId()): string {
  return providers[id].label;
}

export function modelsFor(id: ProviderId = activeProviderId()): ModelOption[] {
  return providers[id].models();
}

export function isConfigured(id: ProviderId = activeProviderId()): boolean {
  return providers[id].isConfigured();
}

function resolveModel(
  provider: VideoProvider,
  requested: string | undefined,
): string {
  const models = provider.models();
  const model = requested?.trim() || models[0]?.id;
  if (!model || !models.some((entry) => entry.id === model)) {
    throw new ProviderError(
      models.length
        ? `Unknown model for ${provider.label}. Choose one of: ${models
            .map((entry) => entry.id)
            .join(", ")}.`
        : `No models are configured for ${provider.label}.`,
      400,
      "bad_request",
    );
  }
  return model;
}

export async function createGeneration(
  input: CreateGenerationInput,
): Promise<Generation> {
  const provider = providerFor();
  const generation = await provider.create({
    ...input,
    model: resolveModel(provider, input.model),
  });

  return {
    ...generation,
    provider: generation.provider ?? provider.id,
    model: generation.model ?? input.model,
  };
}

export function listGenerations(
  limit: number,
  offset: number,
): Promise<GenerationListResponse> {
  return providerFor().list(limit, offset);
}

export function getGeneration(id: string): Promise<Generation> {
  return providerFor().get(id);
}

export function deleteGeneration(id: string): Promise<void> {
  return providerFor().remove(id);
}

/* ------------------------------------------------------------------ */
/* Snapshots for the settings UI                                       */
/* ------------------------------------------------------------------ */

function stateDetail(
  configured: boolean,
  source: ProviderState["source"],
  noun: string,
): string {
  if (configured && source === "environment") {
    return `${noun} from the environment`;
  }
  if (configured) return `${noun} saved on this computer`;
  return `No ${noun} yet`;
}

export function settingsSnapshot(): SettingsPayload {
  const selection = readProviderSetting();
  const luma = readKeyState();
  const custom = readCustomState();
  const lumaNeedsReplacement = lumaKeyNeedsReplacement(luma.key);
  const lumaConfigured = Boolean(luma.key) && !lumaNeedsReplacement;

  const lumaState: ProviderState = {
    id: "luma",
    label: providers.luma.label,
    configured: lumaConfigured,
    source: luma.source,
    envOverride: luma.envOverride,
    maskedKey: luma.key ? maskApiKey(luma.key) : null,
    models: LUMA_MODELS,
    detail: lumaNeedsReplacement
      ? "Saved key is from the old Dream Machine API — replace it"
      : stateDetail(lumaConfigured, luma.source, "API key"),
  };

  const customState: ProviderState = {
    id: "custom",
    label: providers.custom.label,
    configured: Boolean(custom.baseUrl),
    source: custom.source,
    envOverride: custom.envOverride,
    maskedKey: custom.key ? maskApiKey(custom.key) : null,
    models: customModels(),
    detail: custom.baseUrl
      ? custom.envOverride
        ? "Worker URL from the environment"
        : "Worker URL saved on this computer"
      : "No worker URL yet",
    baseUrl: custom.baseUrl ?? null,
  };

  return {
    provider: selection.provider,
    providerEnvOverride: selection.envOverride,
    luma: lumaState,
    custom: customState,
    configPath: configPath(),
  };
}

export function publicConfig(): PublicConfig {
  const provider = activeProviderId();
  return {
    provider,
    providerLabel: providerLabel(provider),
    configured: isConfigured(provider),
    models: modelsFor(provider),
  };
}

export function providerOptions() {
  return PROVIDERS.map((provider) => ({ ...provider }));
}
