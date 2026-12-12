"use client";

import { useMemo, useState, type FormEvent, type KeyboardEvent } from "react";

import {
  ArrowRightIcon,
  CameraIcon,
  ChevronDownIcon,
  ImageIcon,
  KeyIcon,
  SparklesIcon,
} from "@/components/icons";
import {
  Button,
  FieldLabel,
  Segmented,
  Spinner,
  Toggle,
  cn,
} from "@/components/ui";
import {
  ASPECT_RATIOS,
  CAMERA_MOVES,
  DURATIONS,
  PROMPT_IDEAS,
  RESOLUTIONS,
  type AspectRatio,
  type CreateGenerationInput,
  type Duration,
  type ModelOption,
  type ProviderId,
  type Resolution,
} from "@/lib/types";

const RATIO_LABELS: Record<AspectRatio, string> = {
  "16:9": "Landscape",
  "9:16": "Portrait",
  "1:1": "Square",
  "4:3": "Classic",
  "3:4": "Tall",
  "21:9": "Cinema",
};

function RatioGlyph({ ratio }: { ratio: AspectRatio }) {
  const [w, h] = ratio.split(":").map(Number);
  const scale = 18 / Math.max(w, h);
  return (
    <span className="flex h-6 w-6 items-center justify-center">
      <span
        className="rounded-[2px] border border-current"
        style={{
          width: Math.max(6, Math.round(w * scale)),
          height: Math.max(6, Math.round(h * scale)),
        }}
      />
    </span>
  );
}

function isHttpUrl(value: string): boolean {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export interface ComposerProps {
  configured: boolean;
  submitting: boolean;
  provider: ProviderId;
  providerLabel: string;
  models: ModelOption[];
  onGenerate: (input: CreateGenerationInput) => Promise<void>;
}

export function Composer({
  configured,
  submitting,
  provider,
  providerLabel,
  models,
  onGenerate,
}: ComposerProps) {
  const [prompt, setPrompt] = useState("");
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("16:9");
  const [model, setModel] = useState<string>(models[0]?.id ?? "");
  const [resolution, setResolution] = useState<Resolution>("720p");
  const [duration, setDuration] = useState<Duration>("5s");
  const [loop, setLoop] = useState(false);
  const [camera, setCamera] = useState("");
  const [startFrame, setStartFrame] = useState("");
  const [endFrame, setEndFrame] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  // Keep the selection valid when the active provider swaps its model list.
  const activeModel = models.some((entry) => entry.id === model)
    ? model
    : (models[0]?.id ?? "");

  const trimmedPrompt = prompt.trim();
  const startValid = isHttpUrl(startFrame.trim());
  const endValid = isHttpUrl(endFrame.trim());
  const canSubmit =
    configured &&
    !submitting &&
    trimmedPrompt.length > 0 &&
    activeModel.length > 0 &&
    startValid &&
    endValid;

  const cameraPhrase = useMemo(() => {
    const move = CAMERA_MOVES.find((entry) => entry.label === camera);
    return move?.phrase ?? "";
  }, [camera]);

  async function handleSubmit(event?: FormEvent) {
    event?.preventDefault();
    if (submitting) return;

    if (!trimmedPrompt) {
      setLocalError("Describe the shot before generating.");
      return;
    }
    if (!startValid || !endValid) {
      setLocalError("Frame URLs must start with https:// or http://.");
      return;
    }
    if (!configured) {
      setLocalError("Connect a video provider in Settings to start rendering.");
      return;
    }
    if (!activeModel) {
      setLocalError("Pick a model before generating.");
      return;
    }

    setLocalError(null);
    await onGenerate({
      prompt: cameraPhrase
        ? `${trimmedPrompt}, ${cameraPhrase}`
        : trimmedPrompt,
      model: activeModel,
      aspectRatio,
      resolution,
      duration,
      loop,
      startFrameUrl: startFrame.trim() || undefined,
      endFrameUrl: endFrame.trim() || undefined,
    });
  }

  function handlePromptKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      void handleSubmit();
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[#0b0b12]/80 shadow-[0_30px_80px_-40px_rgba(0,0,0,0.9)] backdrop-blur-xl"
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />

      <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] text-violet-200">
            <SparklesIcon className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-zinc-100">
              Compose a shot
            </h2>
            <p className="text-[11px] text-zinc-400">
              Text to video · {providerLabel}
            </p>
          </div>
        </div>
        <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.12em] text-zinc-400">
          {provider === "custom"
            ? "Self-hosted"
            : activeModel === "ray-3.2"
              ? "Ray 3.2"
              : "Quality"}
        </span>
      </div>

      <div className="space-y-5 p-5">
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <FieldLabel htmlFor="prompt">Prompt</FieldLabel>
            <span className="text-[11px] tabular-nums text-zinc-400">
              {prompt.length}/2000
            </span>
          </div>
          <div className="relative">
            <textarea
              id="prompt"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              onKeyDown={handlePromptKeyDown}
              maxLength={2000}
              rows={5}
              placeholder="A slow push through a rain-soaked neon alley in Tokyo, reflections rippling in puddles, cinematic 35mm…"
              className="w-full resize-none rounded-2xl border border-white/10 bg-black/40 px-4 py-3.5 text-[15px] leading-relaxed text-zinc-100 shadow-inner outline-none transition placeholder:text-zinc-400 focus:border-violet-400/50 focus:ring-2 focus:ring-violet-500/15"
            />
            <div className="pointer-events-none absolute inset-x-4 bottom-2.5 flex justify-end">
              <span className="rounded-md bg-black/50 px-1.5 py-0.5 text-[10px] text-zinc-400">
                ⌘↵ to render
              </span>
            </div>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {PROMPT_IDEAS.map((idea) => (
              <button
                key={idea.label}
                type="button"
                onClick={() => setPrompt(idea.prompt)}
                className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] text-zinc-400 transition hover:border-violet-300/30 hover:bg-violet-400/10 hover:text-violet-100"
              >
                {idea.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <FieldLabel>Aspect ratio</FieldLabel>
          <div className="grid grid-cols-4 gap-1.5">
            {ASPECT_RATIOS.map((ratio) => {
              const active = ratio === aspectRatio;
              return (
                <button
                  key={ratio}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setAspectRatio(ratio)}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-xl border px-1 py-2.5 transition",
                    active
                      ? "border-violet-300/40 bg-violet-400/10 text-violet-100 shadow-[0_0_0_1px_rgba(167,139,250,0.15)]"
                      : "border-white/[0.06] bg-black/25 text-zinc-400 hover:border-white/15 hover:text-zinc-200",
                  )}
                >
                  <RatioGlyph ratio={ratio} />
                  <span className="text-[10px] font-medium leading-none">
                    {ratio}
                  </span>
                  <span className="text-[9px] leading-none">
                    {RATIO_LABELS[ratio]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <FieldLabel htmlFor="camera">Camera move</FieldLabel>
            <div className="relative">
              <CameraIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <select
                id="camera"
                value={camera}
                onChange={(event) => setCamera(event.target.value)}
                className="h-11 w-full appearance-none rounded-xl border border-white/[0.08] bg-black/40 pl-9 pr-8 text-sm text-zinc-200 outline-none transition focus:border-violet-400/50 focus:ring-2 focus:ring-violet-500/15"
              >
                {CAMERA_MOVES.map((move) => (
                  <option key={move.label} value={move.label}>
                    {move.label}
                  </option>
                ))}
              </select>
              <ChevronDownIcon className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            </div>
          </div>
          <div>
            <FieldLabel>Duration</FieldLabel>
            <Segmented
              label="Duration"
              value={duration}
              onChange={setDuration}
              options={DURATIONS.map((value) => ({
                value,
                label: value === "5s" ? "5 seconds" : "10 seconds",
              }))}
              className="h-11 items-center"
            />
          </div>
        </div>

        <details className="group rounded-2xl border border-white/[0.07] bg-black/25">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-xs font-medium uppercase tracking-[0.14em] text-zinc-400 transition hover:text-zinc-300 [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
              Quality & inputs
            </span>
            <ChevronDownIcon className="h-4 w-4 transition-transform duration-300 group-open:rotate-180" />
          </summary>

          <div className="space-y-4 border-t border-white/[0.06] p-4">
            <div>
              <FieldLabel
                hint={
                  models.length > 1
                    ? "Each option maps to a model id"
                    : "Set the model id in Settings"
                }
              >
                Model
              </FieldLabel>
              <div
                className={cn(
                  "grid gap-1.5",
                  models.length > 1 ? "grid-cols-2" : "grid-cols-1",
                )}
              >
                {models.map((option) => {
                  const active = option.id === activeModel;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setModel(option.id)}
                      className={cn(
                        "rounded-xl border px-3 py-2.5 text-left transition",
                        active
                          ? "border-violet-300/40 bg-violet-400/10"
                          : "border-white/[0.06] bg-black/25 hover:border-white/15",
                      )}
                    >
                      <span
                        className={cn(
                          "block text-sm font-medium",
                          active ? "text-violet-100" : "text-zinc-300",
                        )}
                      >
                        {option.label}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-zinc-400">
                        {option.blurb ?? option.id}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <FieldLabel hint="Higher = slower render">Resolution</FieldLabel>
              <Segmented
                label="Resolution"
                value={resolution}
                onChange={setResolution}
                options={RESOLUTIONS.map((value) => ({
                  value,
                  label: value,
                }))}
              />
            </div>

            <Toggle
              checked={loop}
              onChange={setLoop}
              label="Loop the clip"
              description="Blend the last frame back into the first"
            />

            <div className="space-y-3">
              <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-400">
                <ImageIcon className="h-3.5 w-3.5" />
                Image to video
                <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[9px] normal-case tracking-normal text-zinc-400">
                  optional
                </span>
              </div>
              <div>
                <FieldLabel htmlFor="start-frame">Start frame URL</FieldLabel>
                <input
                  id="start-frame"
                  type="url"
                  value={startFrame}
                  onChange={(event) => setStartFrame(event.target.value)}
                  placeholder="https://…/first-frame.jpg"
                  className={cn(
                    "h-11 w-full rounded-xl border bg-black/40 px-3.5 text-sm text-zinc-200 outline-none transition placeholder:text-zinc-400 focus:ring-2 focus:ring-violet-500/15",
                    startValid
                      ? "border-white/[0.08] focus:border-violet-400/50"
                      : "border-red-400/50",
                  )}
                />
              </div>
              <div>
                <FieldLabel htmlFor="end-frame">End frame URL</FieldLabel>
                <input
                  id="end-frame"
                  type="url"
                  value={endFrame}
                  onChange={(event) => setEndFrame(event.target.value)}
                  placeholder="https://…/last-frame.jpg"
                  className={cn(
                    "h-11 w-full rounded-xl border bg-black/40 px-3.5 text-sm text-zinc-200 outline-none transition placeholder:text-zinc-400 focus:ring-2 focus:ring-violet-500/15",
                    endValid
                      ? "border-white/[0.08] focus:border-violet-400/50"
                      : "border-red-400/50",
                  )}
                />
              </div>
              <p className="text-[11px] leading-relaxed text-zinc-400">
                Frames must be publicly reachable image URLs. End frame
                requires a start frame.
              </p>
            </div>
          </div>
        </details>

        {localError ? (
          <p className="rounded-xl border border-red-400/20 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
            {localError}
          </p>
        ) : null}

        {!configured ? (
          <div className="flex gap-2.5 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] px-3.5 py-3 text-xs leading-relaxed text-amber-200/90">
            <KeyIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              {provider === "custom" ? (
                <>
                  Add your worker URL in{" "}
                  <code className="font-mono text-amber-100">Settings</code> (or
                  set{" "}
                  <code className="font-mono text-amber-100">
                    VIKON_CUSTOM_BASE_URL
                  </code>
                  ) to unlock rendering.
                </>
              ) : (
                <>
                  Add your Luma API key in{" "}
                  <code className="font-mono text-amber-100">Settings</code> (or
                  set{" "}
                  <code className="font-mono text-amber-100">
                    LUMA_AGENTS_API_KEY
                  </code>
                  ) to unlock rendering.
                </>
              )}
            </span>
          </div>
        ) : null}

        <div>
          <Button
            type="submit"
            variant="primary"
            size="lg"
            disabled={!canSubmit}
            className="group w-full"
          >
            {submitting ? (
              <>
                <Spinner className="h-4 w-4" />
                Queuing render…
              </>
            ) : (
              <>
                <SparklesIcon className="h-4 w-4" />
                Generate video
                <ArrowRightIcon className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </>
            )}
          </Button>
          <p className="mt-2.5 text-center text-[11px] text-zinc-400">
            {provider === "custom"
              ? "Renders run on your own worker — time depends on the GPU"
              : "Renders typically finish in 30–90 seconds · uses Luma credits"}
          </p>
        </div>
      </div>
    </form>
  );
}
