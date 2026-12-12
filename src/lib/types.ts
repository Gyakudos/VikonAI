export const ASPECT_RATIOS = [
  "16:9",
  "9:16",
  "1:1",
  "4:3",
  "3:4",
  "21:9",
] as const;

export type AspectRatio = (typeof ASPECT_RATIOS)[number];

export const VIDEO_MODELS = [
  { id: "ray-3.2", label: "Ray 3.2", blurb: "Luma's latest video model" },
] as const;

export type VideoModel = string;

export interface ModelOption {
  id: string;
  label: string;
  blurb?: string;
}

export const PROVIDERS = [
  {
    id: "luma",
    label: "Luma Ray 3.2",
    blurb: "Hosted Luma models",
  },
  {
    id: "custom",
    label: "Self-hosted",
    blurb: "Your own GPU worker",
  },
] as const;

export type ProviderId = (typeof PROVIDERS)[number]["id"];

export const RESOLUTIONS = ["360p", "540p", "720p", "1080p"] as const;
export type Resolution = (typeof RESOLUTIONS)[number];

export const DURATIONS = ["5s", "10s"] as const;
export type Duration = (typeof DURATIONS)[number];

export type GenerationState = "queued" | "dreaming" | "completed" | "failed";

export interface ImageKeyframe {
  type: "image";
  url: string;
}

export interface GenerationRequestShape {
  prompt?: string;
  aspect_ratio?: string;
  loop?: boolean;
  duration?: string;
  resolution?: string;
  keyframes?: {
    frame0?: ImageKeyframe;
    frame1?: ImageKeyframe;
  };
}

export interface Generation {
  id: string;
  state: GenerationState;
  failure_reason?: string | null;
  created_at?: string;
  assets?: {
    video?: string;
    image?: string;
    progress_video?: string;
  };
  model?: string;
  provider?: ProviderId;
  progress?: number;
  request?: GenerationRequestShape;
}

export interface GenerationListResponse {
  has_more?: boolean;
  count?: number;
  limit?: number;
  offset?: number;
  generations: Generation[];
}

export interface CreateGenerationInput {
  prompt: string;
  model: VideoModel;
  aspectRatio: AspectRatio;
  resolution: Resolution;
  duration: Duration;
  loop: boolean;
  startFrameUrl?: string;
  endFrameUrl?: string;
}

export interface ApiErrorBody {
  error: string;
  code?: string;
  hint?: string;
}

export type ApiKeySource = "environment" | "file" | "none";

export interface ProviderState {
  id: ProviderId;
  label: string;
  configured: boolean;
  source: ApiKeySource;
  envOverride: boolean;
  maskedKey: string | null;
  models: ModelOption[];
  detail: string;
  baseUrl?: string | null;
}

export interface SettingsPayload {
  provider: ProviderId;
  providerEnvOverride: boolean;
  luma: ProviderState;
  custom: ProviderState;
  configPath: string;
}

export interface PublicConfig {
  provider: ProviderId;
  providerLabel: string;
  configured: boolean;
  models: ModelOption[];
}

export const CAMERA_MOVES = [
  { label: "None", phrase: "" },
  { label: "Dolly in", phrase: "slow dolly in" },
  { label: "Dolly out", phrase: "slow dolly out" },
  { label: "Orbit left", phrase: "camera orbits left around the subject" },
  { label: "Orbit right", phrase: "camera orbits right around the subject" },
  { label: "Crane up", phrase: "camera cranes up and reveals the scene" },
  { label: "Pan right", phrase: "smooth pan to the right" },
  { label: "Handheld", phrase: "handheld camera, subtle movement" },
] as const;

export const PROMPT_IDEAS = [
  {
    label: "Neon Tokyo",
    prompt:
      "A quiet Tokyo alley at midnight, neon signs reflecting in rain puddles, a lone figure under a clear umbrella, cinematic 35mm, shallow depth of field",
  },
  {
    label: "Desert monolith",
    prompt:
      "A giant black monolith standing in an endless red desert at golden hour, wind lifting sand around its base, slow cinematic push-in, epic scale",
  },
  {
    label: "Hummingbird",
    prompt:
      "Extreme macro shot of a hummingbird hovering beside a dew-covered flower, iridescent feathers, soft morning backlight, ultra slow motion",
  },
  {
    label: "Clay bakery",
    prompt:
      "Stop-motion claymation fox in a tiny apron pulling a tray of croissants from a brick oven, cozy bakery, warm practical lighting, tactile handmade texture",
  },
  {
    label: "Orbital sunrise",
    prompt:
      "A lone astronaut floating above Earth as the sun crests the horizon, lens flare, visible atmosphere glow, slow majestic camera drift, IMAX realism",
  },
] as const;
