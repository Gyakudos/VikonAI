import type { Generation } from "@/lib/types";

const ASPECT_CLASSES: Record<string, string> = {
  "16:9": "aspect-video",
  "9:16": "aspect-[9/16]",
  "1:1": "aspect-square",
  "4:3": "aspect-[4/3]",
  "3:4": "aspect-[3/4]",
  "21:9": "aspect-[21/9]",
};

export function aspectClassName(ratio?: string): string {
  return ASPECT_CLASSES[ratio ?? "16:9"] ?? "aspect-video";
}

export function modelLabel(model?: string): string {
  if (model === "ray-3.2") return "Ray 3.2";
  if (model === "ray-flash-2") return "Ray 2 Flash";
  if (model === "ray-2") return "Ray 2";
  return model ?? "Ray 3.2";
}

export function statusLabel(state: Generation["state"]): string {
  switch (state) {
    case "queued":
      return "Queued";
    case "dreaming":
      return "Dreaming";
    case "completed":
      return "Ready";
    case "failed":
      return "Failed";
    default:
      return "Unknown";
  }
}

export function isPending(generation: Generation): boolean {
  return (
    generation.state === "queued" || generation.state === "dreaming"
  );
}

export function estimatedProgress(
  generation: Generation,
  now: number,
): number {
  if (generation.state === "completed") return 100;
  if (generation.state === "failed") return 100;

  const createdAt = generation.created_at
    ? Date.parse(generation.created_at)
    : Number.NaN;

  if (Number.isNaN(createdAt)) {
    return generation.state === "queued" ? 8 : 35;
  }

  const elapsed = Math.max(0, (now - createdAt) / 1000);

  if (generation.state === "queued") {
    return Math.min(24, 6 + elapsed * 0.5);
  }

  return Math.min(95, 22 + elapsed * 0.55);
}

export function formatElapsed(
  createdAt: string | undefined,
  now: number,
): string {
  if (!createdAt) return "0s";
  const started = Date.parse(createdAt);
  if (Number.isNaN(started)) return "0s";

  const seconds = Math.max(0, Math.round((now - started) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}m ${rest.toString().padStart(2, "0")}s`;
}

export function timeAgo(iso?: string): string {
  if (!iso) return "";
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "";

  const diff = Math.max(0, Date.now() - then);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(then).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}
