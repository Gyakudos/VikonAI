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
    kind: "hosted",
  },
  {
    id: "runway",
    label: "Runway",
    blurb: "Gen-4.5 video models",
    kind: "hosted",
  },
  {
    id: "google",
    label: "Google Omni",
    blurb: "Gemini Omni Flash",
    kind: "hosted",
  },
  {
    id: "kling",
    label: "Kling",
    blurb: "Kling 2.6 video",
    kind: "hosted",
  },
  {
    id: "minimax",
    label: "MiniMax Hailuo",
    blurb: "Hailuo H3 video",
    kind: "hosted",
  },
  {
    id: "openai",
    label: "OpenAI Sora",
    blurb: "Sora 2 · retired API",
    kind: "hosted",
  },
  {
    id: "custom",
    label: "Self-hosted",
    blurb: "Your own GPU worker",
    kind: "self-hosted",
  },
] as const;

export type ProviderId = (typeof PROVIDERS)[number]["id"];

export const RESOLUTIONS = ["360p", "540p", "720p", "1080p"] as const;
export type Resolution = (typeof RESOLUTIONS)[number];

export const DURATIONS = ["5s", "10s"] as const;
export type Duration = (typeof DURATIONS)[number];

export interface ProviderCapabilities {
  aspectRatios: readonly AspectRatio[];
  resolutions: readonly Resolution[];
  durations: readonly Duration[];
  loop: boolean;
  startFrame: boolean;
  endFrame: boolean;
  /** Short line shown under the composer options. */
  note?: string;
}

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
  maskedSecret?: string | null;
  models: ModelOption[];
  detail: string;
  baseUrl?: string | null;
  capabilities: ProviderCapabilities;
}

export interface SettingsPayload {
  provider: ProviderId;
  providerEnvOverride: boolean;
  providers: Record<ProviderId, ProviderState>;
  configPath: string;
}

export interface PublicConfig {
  provider: ProviderId;
  providerLabel: string;
  configured: boolean;
  models: ModelOption[];
  capabilities: ProviderCapabilities;
  docsUrl: string;
  notice?: string;
}

export type RemoteUrlKind = "tailscale-dns" | "tailscale" | "lan";

export interface RemoteUrl {
  kind: RemoteUrlKind;
  label: string;
  url: string;
}

export interface TailscaleState {
  installed: boolean;
  running: boolean;
  hostName: string | null;
  dnsName: string | null;
  ip: string | null;
}

export interface RemoteInfo {
  enabled: boolean;
  active: boolean;
  envOverride: boolean;
  port: number;
  urls: RemoteUrl[];
  tailscale: TailscaleState;
}

export interface RemoteUpdate extends RemoteInfo {
  /** The new listener settings need an app restart to take effect. */
  restartRequired: boolean;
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
