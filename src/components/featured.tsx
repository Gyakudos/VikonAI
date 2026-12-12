"use client";

import type { ReactNode } from "react";

import {
  AlertIcon,
  ClockIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FilmIcon,
  PlayIcon,
  RefreshIcon,
  SparklesIcon,
  TrashIcon,
} from "@/components/icons";
import {
  Button,
  IconButton,
  ProgressBar,
  StatusPill,
  cn,
} from "@/components/ui";
import {
  aspectClassName,
  estimatedProgress,
  formatElapsed,
  modelLabel,
} from "@/lib/format";
import type { Generation } from "@/lib/types";

function isPortrait(ratio?: string) {
  return ratio === "9:16" || ratio === "3:4";
}

function MetaChip({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-1 text-[11px] text-zinc-400">
      {children}
    </span>
  );
}

export interface FeaturedProps {
  generation: Generation | null;
  now: number;
  onRetry: (generation: Generation) => Promise<void>;
  onDelete: (id: string) => void;
  onToast: (message: string) => void;
}

export function Featured({
  generation,
  now,
  onRetry,
  onDelete,
  onToast,
}: FeaturedProps) {
  if (!generation) {
    return <EmptyStage />;
  }

  const ratio = generation.request?.aspect_ratio;
  const prompt = generation.request?.prompt ?? "Untitled shot";
  const pending =
    generation.state === "queued" || generation.state === "dreaming";
  const progress = estimatedProgress(generation, now);
  const video = generation.assets?.video;
  const portrait = isPortrait(ratio);

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt);
      onToast("Prompt copied to clipboard");
    } catch {
      onToast("Could not copy — select the text manually");
    }
  }

  return (
    <section className="flex h-full flex-col overflow-hidden rounded-3xl border border-white/[0.08] bg-[#0b0b12]/80 shadow-[0_30px_80px_-40px_rgba(0,0,0,0.9)] backdrop-blur-xl">
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] text-cyan-200">
            <FilmIcon className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-zinc-100">
              Screening room
            </h2>
            <p className="text-[11px] text-zinc-400">
              {generation.state === "completed"
                ? "Latest render"
                : pending
                  ? "Rendering now"
                  : "Needs attention"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <StatusPill state={generation.state} />
          <IconButton
            label="Delete this generation"
            onClick={() => onDelete(generation.id)}
            className="h-8 w-8 hover:border-red-400/40 hover:text-red-200"
          >
            <TrashIcon className="h-3.5 w-3.5" />
          </IconButton>
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        {generation.state === "failed" ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-red-400/20 bg-red-500/[0.06] px-6 py-12 text-center">
            <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-red-400/30 bg-red-500/10 text-red-300">
              <AlertIcon className="h-5 w-5" />
            </span>
            <h3 className="text-base font-semibold text-red-100">
              This render failed
            </h3>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-red-200/70">
              {generation.failure_reason ||
                "The provider could not finish this generation. It may have been flagged by a safety filter or hit a transient error."}
            </p>
            <Button
              variant="secondary"
              className="mt-5"
              onClick={() => void onRetry(generation)}
            >
              <RefreshIcon className="h-4 w-4" />
              Try again
            </Button>
          </div>
        ) : pending ? (
          <div className="flex flex-1 flex-col">
            <div
              className={cn(
                "relative flex w-full items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-[#07070b]",
                aspectClassName(ratio),
                portrait ? "mx-auto max-w-[340px]" : "",
              )}
            >
              {generation.assets?.progress_video ? (
                <video
                  key={generation.assets.progress_video}
                  src={generation.assets.progress_video}
                  muted
                  autoPlay
                  loop
                  playsInline
                  className="absolute inset-0 h-full w-full object-cover opacity-60"
                />
              ) : null}
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(139,92,246,0.35),transparent_55%),radial-gradient(circle_at_75%_80%,rgba(34,211,238,0.22),transparent_55%)] mix-blend-screen" />
              <div className="absolute inset-0 animate-shimmer bg-[linear-gradient(110deg,transparent_20%,rgba(255,255,255,0.06)_40%,transparent_60%)] bg-[length:220%_100%]" />
              <div className="relative flex flex-col items-center gap-4 px-6 text-center">
                <span className="relative flex h-16 w-16 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-white">
                  <span className="absolute inset-0 animate-ping rounded-full border border-violet-300/30" />
                  <PlayIcon className="h-6 w-6 translate-x-0.5" />
                </span>
                <div>
                  <p className="text-sm font-medium text-zinc-100">
                    {generation.state === "queued"
                      ? "Waiting in the queue"
                      : "Dreaming up your shot"}
                  </p>
                  <p className="mt-1 text-xs text-zinc-400">
                    {formatElapsed(generation.created_at, now)} elapsed ·{" "}
                    {Math.round(progress)}%
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-4">
              <ProgressBar value={progress} />
              <div className="mt-3 flex items-start gap-2.5 text-xs text-zinc-400">
                <ClockIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <p className="leading-relaxed">
                  This page updates automatically. You can keep composing —
                  other shots queue independently.
                </p>
              </div>
            </div>

            <div className="mt-auto pt-5">
              <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-400">
                Prompt
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-300">
                {prompt}
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <MetaChip>{modelLabel(generation.model)}</MetaChip>
                {ratio ? <MetaChip>{ratio}</MetaChip> : null}
                {generation.request?.duration ? (
                  <MetaChip>{generation.request.duration}</MetaChip>
                ) : null}
                {generation.request?.resolution ? (
                  <MetaChip>{generation.request.resolution}</MetaChip>
                ) : null}
                {generation.request?.keyframes?.frame0 ? (
                  <MetaChip>Image → video</MetaChip>
                ) : null}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-1 flex-col">
            <div
              className={cn(
                "relative w-full overflow-hidden rounded-2xl border border-white/10 bg-black",
                aspectClassName(ratio),
                portrait ? "mx-auto max-w-[340px]" : "",
              )}
            >
              {video ? (
                <video
                  key={generation.id}
                  src={video}
                  controls
                  autoPlay
                  muted
                  loop
                  playsInline
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-zinc-400">
                  No video asset returned
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {video ? (
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="flex-1"
                    onClick={() => {
                      const link = document.createElement("a");
                      link.href = video;
                      link.download = `vikon-${generation.id.slice(0, 8)}.mp4`;
                      link.target = "_blank";
                      link.rel = "noreferrer";
                      link.click();
                    }}
                  >
                    <DownloadIcon className="h-3.5 w-3.5" />
                    Download
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="flex-1"
                    onClick={() =>
                      window.open(video, "_blank", "noopener,noreferrer")
                    }
                  >
                    <ExternalLinkIcon className="h-3.5 w-3.5" />
                    Open
                  </Button>
                </>
              ) : null}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void copyPrompt()}
              >
                <CopyIcon className="h-3.5 w-3.5" />
                Copy prompt
              </Button>
            </div>

            <div className="mt-4 border-t border-white/[0.06] pt-4">
              <p className="text-sm leading-relaxed text-zinc-300">{prompt}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <MetaChip>{modelLabel(generation.model)}</MetaChip>
                {ratio ? <MetaChip>{ratio}</MetaChip> : null}
                {generation.request?.duration ? (
                  <MetaChip>{generation.request.duration}</MetaChip>
                ) : null}
                {generation.request?.resolution ? (
                  <MetaChip>{generation.request.resolution}</MetaChip>
                ) : null}
                {generation.request?.loop ? <MetaChip>Loops</MetaChip> : null}
                {generation.request?.keyframes?.frame0 ? (
                  <MetaChip>Image → video</MetaChip>
                ) : null}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function EmptyStage() {
  return (
    <section className="relative flex h-full min-h-[460px] flex-col items-center justify-center overflow-hidden rounded-3xl border border-white/[0.08] bg-[#0b0b12]/70 p-8 text-center backdrop-blur-xl">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(139,92,246,0.16),transparent_60%)]" />
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.025)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.025)_1px,transparent_1px)] bg-[size:44px_44px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_72%)]" />

      <div className="relative mb-6 flex h-20 w-20 items-center justify-center rounded-[26px] border border-white/10 bg-white/[0.04] text-violet-200 shadow-[0_0_60px_-10px_rgba(139,92,246,0.5)]">
        <SparklesIcon className="h-8 w-8" />
        <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-cyan-300 shadow-[0_0_12px_rgba(34,211,238,0.9)]" />
      </div>

      <h3 className="relative max-w-sm text-balance text-xl font-semibold tracking-tight text-zinc-100">
        Your next shot starts with a sentence
      </h3>
      <p className="relative mt-2 max-w-sm text-sm leading-relaxed text-zinc-400">
        Write a prompt on the left and Vikon will send it to your configured
        provider. Completed renders appear here in a few moments.
      </p>

      <ol className="relative mt-7 grid w-full max-w-sm gap-2 text-left">
        {[
          "Describe the scene, lighting and motion",
          "Pick a frame shape and camera move",
          "Generate, then download the MP4",
        ].map((step, index) => (
          <li
            key={step}
            className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-[11px] font-medium text-zinc-400">
              {index + 1}
            </span>
            <span className="text-xs text-zinc-400">{step}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
