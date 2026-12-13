"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import Link from "next/link";

import { Composer } from "@/components/composer";
import { Featured } from "@/components/featured";
import { GenerationCard } from "@/components/generation-card";
import { MobileDialog } from "@/components/mobile-dialog";
import { SettingsDialog } from "@/components/settings-dialog";
import {
  AlertIcon,
  ArrowUpRightIcon,
  CheckIcon,
  KeyIcon,
  LogoMark,
  PhoneIcon,
  RefreshIcon,
  SparklesIcon,
  XIcon,
} from "@/components/icons";
import { Button, Spinner, cn } from "@/components/ui";
import { ApiError, apiFetch, errorMessage } from "@/lib/client";
import { isPending } from "@/lib/format";
import { catalogFor } from "@/lib/providers/catalog";
import {
  ASPECT_RATIOS,
  DURATIONS,
  RESOLUTIONS,
  type AspectRatio,
  type CreateGenerationInput,
  type Duration,
  type Generation,
  type GenerationListResponse,
  type ModelOption,
  type ProviderCapabilities,
  type ProviderId,
  type PublicConfig,
  type Resolution,
} from "@/lib/types";

interface Alert {
  message: string;
  hint?: string;
}

function mergeGenerations(
  incoming: Generation[],
  existing: Generation[],
): Generation[] {
  const map = new Map<string, Generation>();
  for (const generation of existing) {
    map.set(generation.id, generation);
  }
  for (const generation of incoming) {
    const current = map.get(generation.id);
    map.set(generation.id, current ? { ...current, ...generation } : generation);
  }
  return Array.from(map.values()).sort(
    (a, b) =>
      (Date.parse(b.created_at ?? "") || 0) -
      (Date.parse(a.created_at ?? "") || 0),
  );
}

function pick<T extends string>(
  value: string | undefined,
  allowed: readonly T[],
  fallback: T,
): T {
  return value && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function inputFromGeneration(generation: Generation): CreateGenerationInput {
  const request = generation.request;
  return {
    prompt: request?.prompt ?? "",
    model: generation.model ?? "",
    aspectRatio: pick<AspectRatio>(
      request?.aspect_ratio,
      ASPECT_RATIOS,
      "16:9",
    ),
    resolution: pick<Resolution>(request?.resolution, RESOLUTIONS, "720p"),
    duration: pick<Duration>(request?.duration, DURATIONS, "5s"),
    loop: request?.loop === true,
    startFrameUrl: request?.keyframes?.frame0?.url,
    endFrameUrl: request?.keyframes?.frame1?.url,
  };
}

function Toast({
  message,
  onClose,
}: {
  message: string;
  onClose: () => void;
}) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
      <div className="pointer-events-auto flex max-w-md items-center gap-2.5 rounded-full border border-white/15 bg-[#12121a]/95 px-4 py-2.5 text-xs text-zinc-200 shadow-2xl backdrop-blur-xl">
        <CheckIcon className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
        <span className="leading-snug">{message}</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss notification"
          className="ml-1 text-zinc-400 transition hover:text-white"
        >
          <XIcon className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

export function Studio({ initialConfig }: { initialConfig: PublicConfig }) {
  const [jobs, setJobs] = useState<Generation[]>([]);
  const [provider, setProvider] = useState<ProviderId>(initialConfig.provider);
  const [providerLabel, setProviderLabel] = useState(
    initialConfig.providerLabel,
  );
  const [models, setModels] = useState<ModelOption[]>(initialConfig.models);
  const [capabilities, setCapabilities] = useState<ProviderCapabilities>(
    initialConfig.capabilities,
  );
  const [docsUrl, setDocsUrl] = useState(initialConfig.docsUrl);
  const [notice, setNotice] = useState(initialConfig.notice);
  const [configured, setConfigured] = useState(initialConfig.configured);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(
    initialConfig.configured,
  );
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [featuredId, setFeaturedId] = useState<string | null>(null);
  const [alert, setAlert] = useState<Alert | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = window.setTimeout(() => setToast(null), 4000);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const loadHistory = useCallback(
    async (options?: { silent?: boolean; force?: boolean }) => {
      if (!configured && !options?.force) {
        setLoadingHistory(false);
        return;
      }
      if (options?.silent) setRefreshing(true);
      else setLoadingHistory(true);
      setHistoryError(null);

      try {
        const data = await apiFetch<GenerationListResponse>(
          "/api/generations?limit=30",
        );
        setJobs((prev) => mergeGenerations(data.generations, prev));
        setFeaturedId((current) => current ?? data.generations[0]?.id ?? null);
      } catch (error) {
        setHistoryError(errorMessage(error));
      } finally {
        setLoadingHistory(false);
        setRefreshing(false);
      }
    },
    [configured],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => void loadHistory(), 0);
    return () => window.clearTimeout(timer);
  }, [loadHistory]);

  const pendingKey = jobs
    .filter(isPending)
    .map((generation) => generation.id)
    .join(",");

  useEffect(() => {
    if (!pendingKey) return;
    const ids = pendingKey.split(",");
    let cancelled = false;

    const poll = async () => {
      const results = await Promise.allSettled(
        ids.map((id) => apiFetch<Generation>(`/api/generations/${id}`)),
      );
      if (cancelled) return;

      const updates = new Map<string, Generation>();
      results.forEach((result, index) => {
        if (result.status === "fulfilled") {
          updates.set(ids[index], result.value);
        }
      });
      if (updates.size === 0) return;

      setJobs((prev) => {
        let changed = false;
        const next = prev.map((job) => {
          const fresh = updates.get(job.id);
          if (!fresh) return job;
          if (
            job.state !== fresh.state ||
            job.assets?.video !== fresh.assets?.video ||
            job.assets?.progress_video !== fresh.assets?.progress_video ||
            job.failure_reason !== fresh.failure_reason
          ) {
            changed = true;
            return { ...job, ...fresh };
          }
          return job;
        });
        return changed ? next : prev;
      });
    };

    void poll();
    const timer = window.setInterval(() => void poll(), 4000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [pendingKey]);

  async function submitInput(input: CreateGenerationInput) {
    setSubmitting(true);
    setAlert(null);

    try {
      const generation = await apiFetch<Generation>("/api/generations", {
        method: "POST",
        body: JSON.stringify(input),
      });
      setJobs((prev) => mergeGenerations([generation], prev));
      setFeaturedId(generation.id);
      setNow(Date.now());
      showToast("Render queued — it will update automatically");

      if (
        typeof window !== "undefined" &&
        window.matchMedia("(max-width: 1023px)").matches
      ) {
        document
          .getElementById("screening-room")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    } catch (error) {
      setAlert({
        message: errorMessage(error),
        hint: error instanceof ApiError ? error.hint : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGenerate(input: CreateGenerationInput) {
    await submitInput(input);
  }

  async function handleRetry(generation: Generation) {
    await submitInput(inputFromGeneration(generation));
  }

  async function handleDelete(id: string) {
    const previous = jobs;
    setJobs((prev) => prev.filter((job) => job.id !== id));
    setFeaturedId((current) => (current === id ? null : current));

    try {
      await apiFetch<void>(`/api/generations/${id}`, { method: "DELETE" });
      showToast("Generation deleted");
    } catch (error) {
      setJobs(previous);
      setAlert({ message: errorMessage(error) });
    }
  }

  function handleSelect(id: string) {
    setFeaturedId(id);
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 1023px)").matches
    ) {
      document
        .getElementById("screening-room")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  const handleSettingsSaved = useCallback(
    (nextConfigured: boolean, message: string) => {
      setAlert(null);
      showToast(message);

      void apiFetch<PublicConfig>("/api/config")
        .then((next) => {
          const providerChanged = next.provider !== provider;
          setProvider(next.provider);
          setProviderLabel(next.providerLabel);
          setModels(next.models);
          setCapabilities(next.capabilities);
          setDocsUrl(next.docsUrl);
          setNotice(next.notice);
          setConfigured(next.configured);

          if (!next.configured) {
            setJobs([]);
            setFeaturedId(null);
            setHistoryError(null);
            setLoadingHistory(false);
            return;
          }

          if (providerChanged) {
            setJobs([]);
            setFeaturedId(null);
            setHistoryError(null);
          }

          void loadHistory({ silent: true, force: true });
        })
        .catch((cause: unknown) => {
          setConfigured(nextConfigured);
          setAlert({ message: errorMessage(cause) });
        });
    },
    [loadHistory, provider, showToast],
  );

  const featured = jobs.find((job) => job.id === featuredId) ?? jobs[0] ?? null;
  const pendingCount = jobs.filter(isPending).length;
  const catalog = catalogFor(provider);

  return (
    <div className="relative flex min-h-screen flex-col">
      <div className="pointer-events-none fixed inset-0 -z-10 bg-[#050508]">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(76,29,149,0.28),transparent_55%),radial-gradient(ellipse_at_80%_20%,rgba(8,145,178,0.12),transparent_50%)]" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.018)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.018)_1px,transparent_1px)] bg-[size:64px_64px] [mask-image:radial-gradient(ellipse_at_top,black,transparent_75%)]" />
      </div>

      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#050508]/70 backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <LogoMark className="h-8 w-8" />
            <span className="flex items-baseline gap-2">
              <span className="text-[15px] font-semibold tracking-[0.18em] text-zinc-100">
                VIKON
              </span>
              <span className="hidden rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-[0.14em] text-zinc-400 sm:inline">
                Studio
              </span>
            </span>
          </Link>

          <nav className="hidden items-center gap-6 text-xs text-zinc-400 md:flex">
            <a href="#screening-room" className="transition hover:text-white">
              Screening room
            </a>
            <a href="#renders" className="transition hover:text-white">
              My renders
            </a>
            <a
              href={docsUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 transition hover:text-white"
            >
              API docs
              <ArrowUpRightIcon className="h-3 w-3" />
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <span
              className={cn(
                "hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] sm:inline-flex",
                configured
                  ? "border-emerald-300/20 bg-emerald-400/[0.07] text-emerald-200"
                  : "border-amber-300/20 bg-amber-300/[0.07] text-amber-200",
              )}
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  configured ? "bg-emerald-300" : "bg-amber-300",
                )}
              />
              {configured ? `${providerLabel} connected` : "Provider required"}
            </span>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(true);
                setSettingsOpen(false);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] px-3 text-xs font-medium text-zinc-200 transition hover:border-cyan-300/30 hover:bg-cyan-400/[0.08] hover:text-cyan-100"
              aria-label="Mobile access"
            >
              <PhoneIcon className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Mobile</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSettingsOpen(true);
                setMobileOpen(false);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] px-3 text-xs font-medium text-zinc-200 transition hover:border-white/25 hover:bg-white/[0.09]"
            >
              <KeyIcon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {configured
                  ? "Settings"
                  : provider === "custom"
                    ? "Connect worker"
                    : `Connect ${catalog.short}`}
              </span>
              <span className="sm:hidden">Key</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-20 pt-10 sm:px-6 sm:pt-14">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] text-zinc-400">
              <span className="h-1.5 w-1.5 rounded-full bg-violet-300 shadow-[0_0_10px_rgba(196,181,253,0.9)]" />
              {providerLabel} · {(models[0]?.label ?? "No model")}
            </div>
            <h1 className="mt-4 max-w-2xl text-balance text-4xl font-semibold leading-[1.02] tracking-[-0.035em] text-zinc-50 sm:text-[56px]">
              Describe it.
              <br />
              <span className="bg-gradient-to-r from-violet-200 via-fuchsia-200 to-cyan-200 bg-clip-text text-transparent">
                Watch it move.
              </span>
            </h1>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-zinc-400 sm:text-[15px]">
              Vikon turns a sentence into a cinematic clip — text or image to
              video, up to 1080p, complete with camera moves. Your renders live
              in one screening room.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5 text-[11px] text-zinc-400 lg:justify-end">
            {[
              "Text → video",
              capabilities.startFrame ? "Image → video" : null,
              capabilities.durations.length > 1 ? "5s / 10s" : null,
              `Up to ${capabilities.resolutions[capabilities.resolutions.length - 1] ?? "1080p"}`,
            ]
              .filter((item): item is string => Boolean(item))
              .map((item) => (
                <span
                  key={item}
                  className="rounded-full border border-white/[0.07] bg-white/[0.025] px-2.5 py-1"
                >
                  {item}
                </span>
              ))}
          </div>
        </div>

        {alert ? (
          <div className="mt-7 flex items-start justify-between gap-4 rounded-2xl border border-red-400/25 bg-red-500/[0.08] px-4 py-3.5 text-sm text-red-100">
            <div className="flex gap-3">
              <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-red-300" />
              <div>
                <p className="font-medium">{alert.message}</p>
                {alert.hint ? (
                  <p className="mt-1 text-xs leading-relaxed text-red-200/70">
                    {alert.hint}
                  </p>
                ) : null}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAlert(null)}
              aria-label="Dismiss error"
              className="mt-0.5 text-red-300/70 transition hover:text-red-100"
            >
              <XIcon className="h-4 w-4" />
            </button>
          </div>
        ) : null}

        {notice ? (
          <div className="mt-5 flex gap-3 rounded-2xl border border-amber-300/20 bg-amber-300/[0.05] px-4 py-3.5 text-xs leading-relaxed text-amber-100/90">
            <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <span>{notice}</span>
          </div>
        ) : null}

        <div className="mt-8 grid items-start gap-5 lg:grid-cols-[minmax(0,430px)_minmax(0,1fr)]">
          <Composer
            configured={configured}
            submitting={submitting}
            provider={provider}
            providerLabel={providerLabel}
            models={models}
            capabilities={capabilities}
            onGenerate={handleGenerate}
          />

          <div id="screening-room" className="scroll-mt-24 lg:sticky lg:top-24">
            <Featured
              generation={featured}
              now={now}
              onRetry={handleRetry}
              onDelete={(id) => void handleDelete(id)}
              onToast={showToast}
            />
          </div>
        </div>

        <section id="renders" className="mt-12 scroll-mt-24">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <h2 className="text-sm font-semibold tracking-tight text-zinc-100">
                My renders
              </h2>
              <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] tabular-nums text-zinc-400">
                {jobs.length}
              </span>
              {pendingCount > 0 ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-300/20 bg-violet-400/[0.07] px-2 py-0.5 text-[10px] text-violet-200">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-violet-300" />
                  {pendingCount} rendering
                </span>
              ) : null}
            </div>

            {configured ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void loadHistory({ silent: true })}
                disabled={refreshing || loadingHistory}
              >
                {refreshing ? (
                  <Spinner className="h-3.5 w-3.5" />
                ) : (
                  <RefreshIcon className="h-3.5 w-3.5" />
                )}
                Refresh
              </Button>
            ) : null}
          </div>

          {historyError ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/20 bg-amber-300/[0.05] px-4 py-3 text-xs text-amber-200/90">
              <span className="flex items-center gap-2">
                <AlertIcon className="h-4 w-4" />
                Couldn&apos;t load your render history: {historyError}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void loadHistory({ silent: true })}
              >
                Retry
              </Button>
            </div>
          ) : null}

          {!configured ? (
            <SetupCard
              provider={provider}
              providerLabel={providerLabel}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          ) : loadingHistory && jobs.length === 0 ? (
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {[0, 1, 2].map((index) => (
                <div
                  key={index}
                  className="overflow-hidden rounded-2xl border border-white/[0.06] bg-white/[0.02]"
                >
                  <div className="aspect-video animate-pulse bg-white/[0.04]" />
                  <div className="space-y-2 p-3.5">
                    <div className="h-3 w-4/5 animate-pulse rounded bg-white/[0.06]" />
                    <div className="h-3 w-1/2 animate-pulse rounded bg-white/[0.04]" />
                  </div>
                </div>
              ))}
            </div>
          ) : jobs.length === 0 ? (
            <div className="mt-4 flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.015] px-6 py-14 text-center">
              <SparklesIcon className="h-6 w-6 text-zinc-400" />
              <p className="mt-3 text-sm font-medium text-zinc-300">
                No renders yet
              </p>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-zinc-400">
                Your first shot will appear here. Try one of the prompt ideas
                above and hit generate.
              </p>
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {jobs.map((generation) => (
                <GenerationCard
                  key={generation.id}
                  generation={generation}
                  now={now}
                  active={generation.id === featured?.id}
                  onSelect={handleSelect}
                  onDelete={(id) => void handleDelete(id)}
                  onToast={showToast}
                />
              ))}
            </div>
          )}
        </section>
      </main>

      <footer className="border-t border-white/[0.06] bg-black/20">
        <div className="mx-auto flex w-full max-w-7xl flex-col items-center justify-between gap-3 px-4 py-6 text-[11px] text-zinc-400 sm:flex-row sm:px-6">
          <p>
            Vikon Studio · AI video generation
            {provider === "custom"
              ? " · self-hosted worker"
              : ` powered by ${providerLabel}`}
          </p>
          <div className="flex items-center gap-4">
            <a
              href={catalog.keysUrl}
              target="_blank"
              rel="noreferrer"
              className="transition hover:text-zinc-300"
            >
              {catalog.keysLabel}
            </a>
            <a
              href={docsUrl}
              target="_blank"
              rel="noreferrer"
              className="transition hover:text-zinc-300"
            >
              Documentation
            </a>
          </div>
        </div>
      </footer>

      {settingsOpen ? (
        <SettingsDialog
          onClose={() => setSettingsOpen(false)}
          onSaved={handleSettingsSaved}
        />
      ) : null}

      {mobileOpen ? (
        <MobileDialog onClose={() => setMobileOpen(false)} />
      ) : null}

      {toast ? <Toast message={toast} onClose={() => setToast(null)} /> : null}
    </div>
  );
}

function SetupCard({
  provider,
  providerLabel,
  onOpenSettings,
}: {
  provider: ProviderId;
  providerLabel: string;
  onOpenSettings: () => void;
}) {
  const catalog = catalogFor(provider);
  const isCustom = provider === "custom";
  const requiredField = catalog.fields.find((field) => field.required);
  const envName = requiredField?.env[0] ?? "API_KEY";
  const steps = isCustom
    ? [
        {
          title: "Run a video worker",
          body: "Deploy worker/ from this project on a GPU box. It exposes a small /v1 job API.",
        },
        {
          title: "Add the endpoint",
          body: "Open Settings → Self-hosted and paste the worker URL (plus a key if you set one).",
        },
        {
          title: "Start rendering",
          body: "The worker queues the job and the studio polls until the clip is ready.",
        },
      ]
    : [
        {
          title: `Create a ${catalog.short} key`,
          body: `Sign in to ${catalog.keysLabel} and create an API key with access to ${catalog.blurb.toLowerCase()}.`,
        },
        {
          title: "Paste it into Settings",
          body: `Use Connect ${catalog.short} in the header. The key is saved on this computer only.`,
        },
        {
          title: "Start rendering",
          body: "The key takes effect right away — no restart, no rebuild needed.",
        },
      ];

  return (
    <div className="mt-4 overflow-hidden rounded-2xl border border-amber-300/20 bg-amber-300/[0.04]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-300/15 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-300/25 bg-amber-300/10 text-amber-200">
            <KeyIcon className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-medium text-amber-100">
              {isCustom
                ? "Connect your worker to start rendering"
                : `Connect ${catalog.label} to start rendering`}
            </p>
            <p className="text-[11px] text-amber-200/60">
              The studio is ready — it just needs a provider ({providerLabel} is
              selected).
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={onOpenSettings}
            className="border-amber-300/25 bg-amber-300/10 text-amber-100 hover:border-amber-300/40 hover:bg-amber-300/20"
          >
            {isCustom ? "Add worker URL" : "Add API key"}
          </Button>
          <a
            href={catalog.keysUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-amber-200/80 transition hover:text-amber-100"
          >
            {catalog.keysLabel}
            <ArrowUpRightIcon className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>

      <div className="grid gap-4 p-5 sm:grid-cols-3">
        {steps.map((step, index) => (
          <div key={step.title} className="flex gap-2.5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-amber-300/20 bg-amber-300/10 text-[11px] font-medium text-amber-200">
              {index + 1}
            </span>
            <div>
              <p className="text-xs font-medium text-amber-100">{step.title}</p>
              <p className="mt-1 text-[11px] leading-relaxed text-amber-200/60">
                {step.body}
              </p>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 px-5 pb-5 text-[11px] text-amber-200/60">
        <span>Automating it?</span>
        <code className="rounded border border-white/10 bg-black/40 px-2 py-1 font-mono text-[10px] text-zinc-300">
          {isCustom ? "VIKON_CUSTOM_BASE_URL=https://…" : `${envName}=…`}
        </code>
        <span>
          {isCustom
            ? "as an environment variable overrides the saved worker URL."
            : "as an environment variable overrides the saved key."}
        </span>
      </div>
    </div>
  );
}
