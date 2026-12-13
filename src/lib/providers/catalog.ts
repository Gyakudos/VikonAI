import type {
  ModelOption,
  ProviderCapabilities,
  ProviderId,
} from "@/lib/types";

export type CredentialKey = "apiKey" | "apiSecret" | "baseUrl";

export interface CredentialField {
  key: CredentialKey;
  label: string;
  placeholder: string;
  hint?: string;
  secret?: boolean;
  required?: boolean;
  /** Environment variables that override the saved value (first match wins). */
  env: string[];
}

export interface ProviderCatalogEntry {
  id: ProviderId;
  label: string;
  short: string;
  blurb: string;
  docsUrl: string;
  keysUrl: string;
  keysLabel: string;
  fields: CredentialField[];
  capabilities: ProviderCapabilities;
  models: ModelOption[];
  /** Shown in Settings and the composer when the upstream API changed. */
  notice?: string;
  /** Where the key is checked: "api" means Test connection is a real request. */
  verifyHint: string;
}

const ALL_RATIOS = ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"] as const;
const ALL_RESOLUTIONS = ["360p", "540p", "720p", "1080p"] as const;
const BOTH_DURATIONS = ["5s", "10s"] as const;

export const PROVIDER_CATALOG: Record<ProviderId, ProviderCatalogEntry> = {
  luma: {
    id: "luma",
    label: "Luma Ray 3.2",
    short: "Luma",
    blurb: "Hosted Luma Ray models",
    docsUrl: "https://docs.agents.lumalabs.ai",
    keysUrl: "https://platform.lumalabs.ai",
    keysLabel: "Luma platform",
    fields: [
      {
        key: "apiKey",
        label: "Luma Agents API key",
        placeholder: "luma-api-…",
        required: true,
        secret: true,
        env: ["LUMA_AGENTS_API_KEY", "LUMA_API_KEY"],
        hint: "Agents API keys start with luma-api-. Keys from the old Dream Machine API are rejected.",
      },
    ],
    capabilities: {
      aspectRatios: ALL_RATIOS,
      resolutions: ALL_RESOLUTIONS,
      durations: BOTH_DURATIONS,
      loop: true,
      startFrame: true,
      endFrame: true,
      note: "Ray 3.2 can't combine a 10-second clip with anchor frames or looping.",
    },
    models: [{ id: "ray-3.2", label: "Ray 3.2", blurb: "Luma's latest model" }],
    verifyHint: "Reads your credit balance from the Agents API.",
  },
  runway: {
    id: "runway",
    label: "Runway",
    short: "Runway",
    blurb: "Runway Gen-4.5 and Gen-4 Turbo",
    docsUrl: "https://docs.dev.runwayml.com",
    keysUrl: "https://dev.runway.com",
    keysLabel: "Runway Dev portal",
    fields: [
      {
        key: "apiKey",
        label: "Runway API key",
        placeholder: "key_…",
        required: true,
        secret: true,
        env: ["RUNWAY_API_KEY", "RUNWAYML_API_SECRET"],
        hint: "Create an API key in the Runway Dev portal. Every request is billed in Runway credits.",
      },
    ],
    capabilities: {
      aspectRatios: ["16:9", "9:16"],
      resolutions: ["720p", "1080p"],
      durations: BOTH_DURATIONS,
      loop: false,
      startFrame: true,
      endFrame: false,
      note: "Gen-4.5 renders 16:9 or 9:16; start-frame input uses the image_to_video endpoint.",
    },
    models: [
      { id: "gen4.5", label: "Gen-4.5", blurb: "Best quality, 5s / 10s" },
      { id: "gen4_turbo", label: "Gen-4 Turbo", blurb: "Faster and cheaper" },
    ],
    verifyHint: "Checks the key with a read-only avatar listing.",
  },
  google: {
    id: "google",
    label: "Google Omni",
    short: "Google",
    blurb: "Gemini Omni Flash video",
    docsUrl: "https://ai.google.dev/gemini-api/docs/omni",
    keysUrl: "https://aistudio.google.com/apikey",
    keysLabel: "Google AI Studio",
    fields: [
      {
        key: "apiKey",
        label: "Google AI Studio API key",
        placeholder: "AIza…",
        required: true,
        secret: true,
        env: ["GEMINI_API_KEY", "GOOGLE_API_KEY"],
        hint: "Omni renders synchronously and returns the video inline, so clips can take a minute to arrive.",
      },
    ],
    capabilities: {
      aspectRatios: ["16:9", "9:16"],
      resolutions: ["360p", "720p", "1080p"],
      durations: BOTH_DURATIONS,
      loop: false,
      startFrame: true,
      endFrame: true,
      note: "First and last frame interpolation is supported for clips up to 10s.",
    },
    models: [
      {
        id: "gemini-omni-1.2-flash",
        label: "Omni 1.2 Flash",
        blurb: "Native audio, 3–15s",
      },
    ],
    notice:
      "Veo 3.1 preview was retired on Oct 22, 2026 — this slot now targets Gemini Omni Flash.",
    verifyHint: "Lists Gemini models and checks for the Omni model.",
  },
  kling: {
    id: "kling",
    label: "Kling",
    short: "Kling",
    blurb: "Kling video generation",
    docsUrl: "https://kling.ai/document-api",
    keysUrl: "https://kling.ai/dev",
    keysLabel: "Kling AI platform",
    fields: [
      {
        key: "apiKey",
        label: "Kling access key",
        placeholder: "Access key",
        required: true,
        secret: true,
        env: ["KLING_ACCESS_KEY"],
      },
      {
        key: "apiSecret",
        label: "Kling secret key",
        placeholder: "Secret key",
        required: true,
        secret: true,
        env: ["KLING_SECRET_KEY"],
        hint: "The secret is used to sign short-lived HS256 JWTs locally; it is never sent to Kling.",
      },
    ],
    capabilities: {
      aspectRatios: ["16:9", "9:16", "1:1"],
      resolutions: ["720p", "1080p"],
      durations: BOTH_DURATIONS,
      loop: false,
      startFrame: true,
      endFrame: true,
      note: "1080p uses Kling's pro mode; 720p uses standard mode.",
    },
    models: [
      { id: "kling-v2-6", label: "Kling 2.6", blurb: "Latest Kling model" },
      { id: "kling-v2-5-turbo", label: "Kling 2.5 Turbo", blurb: "Faster renders" },
    ],
    verifyHint: "Signs a JWT and lists one recent task.",
  },
  minimax: {
    id: "minimax",
    label: "MiniMax Hailuo",
    short: "MiniMax",
    blurb: "MiniMax Hailuo H3",
    docsUrl: "https://platform.minimax.io/docs/api-reference/video-generation-v2-create",
    keysUrl: "https://platform.minimax.io/user-center/basic-information/interface-key",
    keysLabel: "MiniMax platform",
    fields: [
      {
        key: "apiKey",
        label: "MiniMax API key",
        placeholder: "API key",
        required: true,
        secret: true,
        env: ["MINIMAX_API_KEY"],
        hint: "Uses the Hailuo H3 video API with native audio. Camera commands like [Push in] work in the prompt.",
      },
    ],
    capabilities: {
      aspectRatios: ALL_RATIOS,
      resolutions: ["720p", "1080p"],
      durations: BOTH_DURATIONS,
      loop: false,
      startFrame: true,
      endFrame: true,
      note: "720p maps to 768P and 1080p maps to 2K on MiniMax; frames follow their own aspect ratio.",
    },
    models: [
      {
        id: "MiniMax-H3",
        label: "Hailuo H3",
        blurb: "Best quality, native audio, 5s / 10s",
      },
      {
        id: "MiniMax-H3-Highspeed",
        label: "Hailuo H3 Highspeed",
        blurb: "Faster, lower cost",
      },
      {
        id: "MiniMax-H3-Lite",
        label: "Hailuo H3 Lite",
        blurb: "Lightweight previews",
      },
    ],
    verifyHint: "Checks the key with a read-only task lookup.",
  },
  openai: {
    id: "openai",
    label: "OpenAI Sora",
    short: "Sora",
    blurb: "Sora 2 video API (retired)",
    docsUrl: "https://platform.openai.com/docs/guides/video-generation",
    keysUrl: "https://platform.openai.com/api-keys",
    keysLabel: "OpenAI platform",
    fields: [
      {
        key: "apiKey",
        label: "OpenAI API key",
        placeholder: "sk-…",
        required: true,
        secret: true,
        env: ["OPENAI_API_KEY"],
        hint: "The Videos API was shut down on Sep 24, 2026. Keep this only for an OpenAI-compatible replacement endpoint.",
      },
    ],
    capabilities: {
      aspectRatios: ["16:9", "9:16"],
      resolutions: ["720p", "1080p"],
      durations: BOTH_DURATIONS,
      loop: false,
      startFrame: false,
      endFrame: false,
      note: "Sora maps 5s to the 4s preset and 10s to the 12s preset.",
    },
    models: [
      { id: "sora-2", label: "Sora 2", blurb: "Standard quality" },
      { id: "sora-2-pro", label: "Sora 2 Pro", blurb: "Higher fidelity" },
    ],
    notice:
      "OpenAI retired the Sora 2 Videos API on Sep 24, 2026. Renders will fail unless the endpoint is restored or pointed at a compatible API.",
    verifyHint: "Checks /v1/models — the Sora Videos API is retired.",
  },
  custom: {
    id: "custom",
    label: "Self-hosted",
    short: "Worker",
    blurb: "Your own GPU worker",
    docsUrl: "https://github.com/Gyakudos/VikonAI/blob/main/worker/README.md",
    keysUrl: "https://github.com/Gyakudos/VikonAI/blob/main/worker/README.md",
    keysLabel: "Worker contract",
    fields: [
      {
        key: "baseUrl",
        label: "Worker URL",
        placeholder: "https://abc-8000.proxy.runpod.net",
        required: true,
        env: ["VIKON_CUSTOM_BASE_URL"],
        hint: "The app calls /v1 under this address. Paste the URL printed by your GPU host.",
      },
      {
        key: "apiKey",
        label: "Worker API key",
        placeholder: "Matches VIKON_WORKER_KEY",
        secret: true,
        env: ["VIKON_CUSTOM_API_KEY"],
      },
    ],
    capabilities: {
      aspectRatios: ALL_RATIOS,
      resolutions: ALL_RESOLUTIONS,
      durations: BOTH_DURATIONS,
      loop: true,
      startFrame: true,
      endFrame: true,
      note: "Capabilities depend on the models your worker serves.",
    },
    models: [{ id: "wan-2.2", label: "Wan 2.2", blurb: "Worker default" }],
    verifyHint: "Calls the worker health endpoint.",
  },
};

export function catalogFor(id: ProviderId): ProviderCatalogEntry {
  return PROVIDER_CATALOG[id];
}

export function modelsForCatalog(id: ProviderId): ModelOption[] {
  return PROVIDER_CATALOG[id].models;
}

export function supportsRatio(id: ProviderId, ratio: string): boolean {
  return (PROVIDER_CATALOG[id].capabilities.aspectRatios as readonly string[]).includes(
    ratio,
  );
}
