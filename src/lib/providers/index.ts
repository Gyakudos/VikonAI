import "server-only";

import {
  createVideoGeneration as lumaCreate,
  deleteGeneration as lumaDelete,
  getGeneration as lumaGet,
  hasLumaKey,
  listGenerations as lumaList,
  verifyLumaKey,
} from "@/lib/luma";
import { catalogFor, modelsForCatalog } from "@/lib/providers/catalog";
import {
  createCustomGeneration,
  deleteCustomGeneration,
  getCustomGeneration,
  isCustomConfigured,
  listCustomGenerations,
  verifyCustomWorker,
} from "@/lib/providers/custom";
import {
  createGoogleGeneration,
  deleteGoogleGeneration,
  getGoogleGeneration,
  isGoogleConfigured,
  listGoogleGenerations,
  verifyGoogle,
} from "@/lib/providers/google";
import {
  createKlingGeneration,
  deleteKlingGeneration,
  getKlingGeneration,
  isKlingConfigured,
  listKlingGenerations,
  verifyKling,
} from "@/lib/providers/kling";
import {
  createMinimaxGeneration,
  deleteMinimaxGeneration,
  getMinimaxGeneration,
  isMinimaxConfigured,
  listMinimaxGenerations,
  verifyMinimax,
} from "@/lib/providers/minimax";
import {
  createOpenaiGeneration,
  deleteOpenaiGeneration,
  getOpenaiGeneration,
  isOpenaiConfigured,
  listOpenaiGenerations,
  verifyOpenai,
} from "@/lib/providers/openai";
import {
  createRunwayGeneration,
  deleteRunwayGeneration,
  getRunwayGeneration,
  isRunwayConfigured,
  listRunwayGenerations,
  verifyRunway,
} from "@/lib/providers/runway";
import { ProviderError, type VideoProvider } from "@/lib/providers/types";
import {
  configPath,
  lumaKeyNeedsReplacement,
  maskApiKey,
  readProviderCredentials,
  readProviderSetting,
} from "@/lib/settings";
import {
  PROVIDERS,
  type CreateGenerationInput,
  type Generation,
  type GenerationListResponse,
  type ModelOption,
  type ProviderId,
  type ProviderState,
  type PublicConfig,
  type SettingsPayload,
} from "@/lib/types";

function prettyModelId(id: string): string {
  return id
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

export function customModels(): ModelOption[] {
  return readProviderCredentials("custom").models.map((id) => ({
    id,
    label: prettyModelId(id),
  }));
}

function catalogModels(id: ProviderId): ModelOption[] {
  return modelsForCatalog(id).map((model) => ({ ...model }));
}

const providers: Record<ProviderId, VideoProvider> = {
  luma: {
    id: "luma",
    label: catalogFor("luma").label,
    isConfigured: hasLumaKey,
    models: () => catalogModels("luma"),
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
  runway: {
    id: "runway",
    label: catalogFor("runway").label,
    isConfigured: isRunwayConfigured,
    models: () => catalogModels("runway"),
    create: createRunwayGeneration,
    get: getRunwayGeneration,
    list: listRunwayGenerations,
    remove: deleteRunwayGeneration,
    verify: verifyRunway,
  },
  google: {
    id: "google",
    label: catalogFor("google").label,
    isConfigured: isGoogleConfigured,
    models: () => catalogModels("google"),
    create: createGoogleGeneration,
    get: getGoogleGeneration,
    list: listGoogleGenerations,
    remove: deleteGoogleGeneration,
    verify: verifyGoogle,
  },
  kling: {
    id: "kling",
    label: catalogFor("kling").label,
    isConfigured: isKlingConfigured,
    models: () => catalogModels("kling"),
    create: createKlingGeneration,
    get: getKlingGeneration,
    list: listKlingGenerations,
    remove: deleteKlingGeneration,
    verify: verifyKling,
  },
  minimax: {
    id: "minimax",
    label: catalogFor("minimax").label,
    isConfigured: isMinimaxConfigured,
    models: () => catalogModels("minimax"),
    create: createMinimaxGeneration,
    get: getMinimaxGeneration,
    list: listMinimaxGenerations,
    remove: deleteMinimaxGeneration,
    verify: verifyMinimax,
  },
  openai: {
    id: "openai",
    label: catalogFor("openai").label,
    isConfigured: isOpenaiConfigured,
    models: () => catalogModels("openai"),
    create: createOpenaiGeneration,
    get: getOpenaiGeneration,
    list: listOpenaiGenerations,
    remove: deleteOpenaiGeneration,
    verify: verifyOpenai,
  },
  custom: {
    id: "custom",
    label: catalogFor("custom").label,
    isConfigured: isCustomConfigured,
    models: customModels,
    create: createCustomGeneration,
    get: getCustomGeneration,
    list: listCustomGenerations,
    remove: deleteCustomGeneration,
    verify: (candidate) => verifyCustomWorker(candidate?.apiKey, candidate?.baseUrl),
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

function providerState(id: ProviderId): ProviderState {
  const catalog = catalogFor(id);
  const credentials = readProviderCredentials(id);
  const needsReplacement =
    id === "luma" && lumaKeyNeedsReplacement(credentials.apiKey);

  const values: Record<string, string | undefined> = {
    apiKey: credentials.apiKey,
    apiSecret: credentials.apiSecret,
    baseUrl: credentials.baseUrl,
  };
  const required = catalog.fields.filter((field) => field.required);
  const configured =
    required.every((field) => Boolean(values[field.key])) && !needsReplacement;

  const secretNoun =
    id === "kling" ? "access keys" : id === "custom" ? "worker" : "API key";

  let detail: string;
  if (needsReplacement) {
    detail = "Saved key is from the old Dream Machine API — replace it";
  } else if (id === "custom") {
    detail = credentials.baseUrl
      ? credentials.envOverride
        ? "Worker URL from the environment"
        : "Worker URL saved on this computer"
      : "No worker URL yet";
  } else if (configured) {
    detail = credentials.envOverride
      ? `${secretNoun} from the environment`
      : `${secretNoun} saved on this computer`;
  } else {
    const missing = required
      .filter((field) => !values[field.key])
      .map((field) => field.label.toLowerCase());
    detail = missing.length ? `No ${missing.join(" or ")} yet` : `No ${secretNoun} yet`;
  }

  return {
    id,
    label: catalog.label,
    configured,
    source: credentials.source,
    envOverride: credentials.envOverride,
    maskedKey: credentials.apiKey ? maskApiKey(credentials.apiKey) : null,
    maskedSecret: credentials.apiSecret ? maskApiKey(credentials.apiSecret) : null,
    models: id === "custom" ? customModels() : catalogModels(id),
    detail,
    baseUrl: credentials.baseUrl ?? null,
    capabilities: catalog.capabilities,
  };
}

export function settingsSnapshot(): SettingsPayload {
  const selection = readProviderSetting();
  const states = {} as Record<ProviderId, ProviderState>;
  for (const provider of PROVIDERS) {
    states[provider.id] = providerState(provider.id);
  }

  return {
    provider: selection.provider,
    providerEnvOverride: selection.envOverride,
    providers: states,
    configPath: configPath(),
  };
}

export function publicConfig(): PublicConfig {
  const provider = activeProviderId();
  const catalog = catalogFor(provider);

  return {
    provider,
    providerLabel: providerLabel(provider),
    configured: isConfigured(provider),
    models: modelsFor(provider),
    capabilities: catalog.capabilities,
    docsUrl: catalog.docsUrl,
    notice: catalog.notice,
  };
}

export function providerOptions() {
  return PROVIDERS.map((provider) => ({ ...provider }));
}
