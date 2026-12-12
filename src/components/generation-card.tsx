"use client";

import type { MouseEvent } from "react";

import {
  AlertIcon,
  CopyIcon,
  PlayIcon,
  TrashIcon,
} from "@/components/icons";
import { IconButton, ProgressBar, StatusPill, cn } from "@/components/ui";
import {
  aspectClassName,
  estimatedProgress,
  formatElapsed,
  modelLabel,
  timeAgo,
} from "@/lib/format";
import type { Generation } from "@/lib/types";

export interface GenerationCardProps {
  generation: Generation;
  now: number;
  active: boolean;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onToast: (message: string) => void;
}

export function GenerationCard({
  generation,
  now,
  active,
  onSelect,
  onDelete,
  onToast,
}: GenerationCardProps) {
  const ratio = generation.request?.aspect_ratio ?? "16:9";
  const video = generation.assets?.video;
  const pending =
    generation.state === "queued" || generation.state === "dreaming";
  const progress = estimatedProgress(generation, now);

  async function copyPrompt(event: MouseEvent) {
    event.stopPropagation();
    const prompt = generation.request?.prompt;
    if (!prompt) return;
    try {
      await navigator.clipboard.writeText(prompt);
      onToast("Prompt copied to clipboard");
    } catch {
      onToast("Could not copy — select the text manually");
    }
  }

  return (
    <article
      role="button"
      tabIndex={0}
      aria-label={`Open generation: ${generation.request?.prompt ?? "untitled"}`}
      onClick={() => onSelect(generation.id)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect(generation.id);
        }
      }}
      className={cn(
        "group relative cursor-pointer overflow-hidden rounded-2xl border bg-[#0b0b12]/70 text-left transition duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300/50",
        active
          ? "border-violet-300/40 shadow-[0_0_0_1px_rgba(167,139,250,0.15),0_20px_50px_-30px_rgba(139,92,246,0.6)]"
          : "border-white/[0.07] hover:border-white/20",
      )}
    >
      <div
        className={cn(
          "relative overflow-hidden bg-black",
          aspectClassName(ratio),
        )}
      >
        {generation.state === "completed" && video ? (
          <video
            src={video}
            muted
            loop
            playsInline
            preload="metadata"
            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
            onMouseEnter={(event) => {
              void event.currentTarget.play().catch(() => undefined);
            }}
            onMouseLeave={(event) => {
              event.currentTarget.pause();
              event.currentTarget.currentTime = 0;
            }}
          />
        ) : (
          <div className="absolute inset-0">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_25%_15%,rgba(139,92,246,0.35),transparent_55%),radial-gradient(circle_at_80%_85%,rgba(34,211,238,0.2),transparent_55%)]" />
            {pending ? (
              <div className="absolute inset-0 animate-shimmer bg-[linear-gradient(110deg,transparent_20%,rgba(255,255,255,0.07)_40%,transparent_60%)] bg-[length:220%_100%]" />
            ) : null}
            <div className="absolute inset-0 flex items-center justify-center">
              {generation.state === "failed" ? (
                <span className="flex h-10 w-10 items-center justify-center rounded-full border border-red-400/30 bg-red-500/10 text-red-300">
                  <AlertIcon className="h-4 w-4" />
                </span>
              ) : (
                <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/[0.05] text-white/70">
                  <PlayIcon className="h-4 w-4 translate-x-px" />
                </span>
              )}
            </div>
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/80 to-transparent" />

        <div className="absolute left-2.5 top-2.5">
          <StatusPill state={generation.state} className="backdrop-blur" />
        </div>

        <div className="absolute right-2 flex gap-1 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
          <IconButton
            label="Copy prompt"
            onClick={(event) => void copyPrompt(event)}
            className="h-7 w-7"
          >
            <CopyIcon className="h-3 w-3" />
          </IconButton>
          <IconButton
            label="Delete generation"
            onClick={(event) => {
              event.stopPropagation();
              onDelete(generation.id);
            }}
            className="h-7 w-7 hover:border-red-400/40 hover:text-red-200"
          >
            <TrashIcon className="h-3 w-3" />
          </IconButton>
        </div>

        {pending ? (
          <div className="absolute inset-x-2.5 bottom-2.5">
            <ProgressBar value={progress} className="h-1" />
            <p className="mt-1.5 text-[10px] text-zinc-400">
              {generation.state === "queued" ? "Queued" : "Dreaming"} ·{" "}
              {formatElapsed(generation.created_at, now)}
            </p>
          </div>
        ) : null}
      </div>

      <div className="space-y-2 p-3.5">
        <p className="line-clamp-2 min-h-[2.4em] text-xs leading-relaxed text-zinc-300">
          {generation.request?.prompt ?? "Untitled shot"}
        </p>
        <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-400">
          <span className="truncate">
            {modelLabel(generation.model)} · {ratio}
            {generation.request?.duration
              ? ` · ${generation.request.duration}`
              : ""}
          </span>
          <span className="shrink-0">{timeAgo(generation.created_at)}</span>
        </div>
      </div>
    </article>
  );
}
