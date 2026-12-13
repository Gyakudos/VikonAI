"use client";

import { useEffect, useState } from "react";

import {
  AlertIcon,
  CheckIcon,
  ExternalLinkIcon,
  KeyIcon,
  XIcon,
} from "@/components/icons";
import { Button, FieldLabel, Spinner, cn } from "@/components/ui";
import { apiFetch, errorMessage } from "@/lib/client";
import { catalogFor, type CredentialKey } from "@/lib/providers/catalog";
import {
  PROVIDERS,
  type ProviderId,
  type ProviderState,
  type SettingsPayload,
} from "@/lib/types";

interface SettingsDialogProps {
  onClose: () => void;
  onSaved: (configured: boolean, message: string) => void;
}

type Drafts = Partial<Record<CredentialKey, string>>;

export function SettingsDialog({ onClose, onSaved }: SettingsDialogProps) {
  const [settings, setSettings] = useState<SettingsPayload | null>(null);
  const [tab, setTab] = useState<ProviderId>("luma");
  const [drafts, setDrafts] = useState<Drafts>({});
  const [models, setModels] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  function applySettings(data: SettingsPayload, nextTab = data.provider) {
    setSettings(data);
    setTab(nextTab);
    setModels(data.providers.custom.models.map((model) => model.id).join(", "));
  }

  useEffect(() => {
    let cancelled = false;

    apiFetch<SettingsPayload>("/api/settings")
      .then((data) => {
        if (!cancelled) applySettings(data);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(errorMessage(cause));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKeyDown);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose, saving]);

  const catalog = catalogFor(tab);
  const current: ProviderState | null = settings ? settings.providers[tab] : null;
  const envOverride = current?.envOverride ?? false;
  const providerLocked = settings?.providerEnvOverride ?? false;
  const canEdit = !loading && settings !== null && !envOverride;

  const requiredReady = catalog.fields
    .filter((field) => field.required)
    .every(
      (field) =>
        Boolean(drafts[field.key]?.trim()) ||
        (field.key === "baseUrl"
          ? Boolean(current?.baseUrl)
          : Boolean(current?.maskedKey)),
    );

  const draftReady =
    catalog.fields.some((field) => Boolean(drafts[field.key]?.trim())) ||
    Boolean(current?.configured && requiredReady) ||
    (tab === "custom" && Boolean(drafts.baseUrl?.trim()));

  function handleTab(next: ProviderId) {
    if (providerLocked) return;
    setTab(next);
    setDrafts({});
    setError(null);
    setNotice(null);
    setConfirmRemove(false);
    setReveal(false);
  }

  function setDraft(key: CredentialKey, value: string) {
    setDrafts((previous) => ({ ...previous, [key]: value }));
    setConfirmRemove(false);
    setError(null);
  }

  function reset() {
    setDrafts({});
    setConfirmRemove(false);
    setReveal(false);
  }

  async function handleSave() {
    if (!settings || !canEdit || saving || !draftReady) return;

    setSaving(true);
    setError(null);
    setNotice(null);

    try {
      const credentials: Record<string, string> = {};
      for (const field of catalog.fields) {
        const value = drafts[field.key]?.trim();
        if (value) credentials[field.key] = value;
      }
      if (tab === "custom" && models.trim()) credentials.models = models;

      const data = await apiFetch<SettingsPayload>("/api/settings", {
        method: "PUT",
        body: JSON.stringify({
          provider: tab,
          providers: { [tab]: credentials },
        }),
      });

      applySettings(data, data.provider);
      reset();

      const state = data.providers[data.provider];
      onSaved(
        state.configured,
        state.configured
          ? `${catalog.label} saved — you're ready to render`
          : `${catalog.label} saved — add credentials before rendering`,
      );
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  async function handleTest() {
    if (!settings || testing) return;
    if (catalog.fields.some((field) => field.required) && !requiredReady) {
      setError("Fill in the required credentials first.");
      return;
    }

    setTesting(true);
    setError(null);
    setNotice(null);

    const candidate: Record<string, string> = {};
    for (const field of catalog.fields) {
      const value = drafts[field.key]?.trim();
      if (value) candidate[field.key] = value;
    }

    try {
      const data = await apiFetch<{ ok: boolean; detail: string }>(
        "/api/settings/verify",
        {
          method: "POST",
          body: JSON.stringify({ provider: tab, ...candidate }),
        },
      );
      setNotice(data.detail || "Connection works.");
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setTesting(false);
    }
  }

  async function handleRemove() {
    if (!settings || !canEdit || saving) return;
    if (!confirmRemove) {
      setConfirmRemove(true);
      setNotice("Click remove again to delete the saved credentials.");
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const data = await apiFetch<SettingsPayload>(
        `/api/settings?provider=${tab}`,
        { method: "DELETE" },
      );
      applySettings(data, data.provider);
      reset();

      onSaved(
        data.providers[data.provider].configured,
        `Saved ${catalog.short} credentials removed`,
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  const removeVisible = current?.source === "file";
  const isActive = settings?.provider === tab;
  const saveLabel = isActive ? "Save" : "Save & use";

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/75 px-4 py-8 backdrop-blur-sm sm:items-center sm:py-12"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="relative w-full max-w-2xl overflow-hidden rounded-3xl border border-white/10 bg-[#0b0b12] shadow-[0_40px_120px_-30px_rgba(0,0,0,0.95)]"
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-violet-200/40 to-transparent" />

        <div className="flex items-start justify-between gap-4 border-b border-white/[0.06] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-violet-200">
              <KeyIcon className="h-4 w-4" />
            </span>
            <div>
              <h2
                id="settings-title"
                className="text-sm font-semibold tracking-tight text-zinc-100"
              >
                Video provider
              </h2>
              <p className="text-[11px] text-zinc-400">
                Choose where renders run. Keys stay on this computer.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="mt-0.5 text-zinc-400 transition hover:text-white"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[calc(100vh-15rem)] space-y-5 overflow-y-auto px-5 py-5">
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {settings
              ? PROVIDERS.map((provider) => {
                  const entry = settings.providers[provider.id];
                  const active = provider.id === tab;
                  const inUse = settings.provider === provider.id;
                  const noticeText = catalogFor(provider.id).notice;
                  return (
                    <button
                      key={provider.id}
                      type="button"
                      onClick={() => handleTab(provider.id)}
                      disabled={providerLocked || saving}
                      aria-pressed={active}
                      className={cn(
                        "rounded-xl border px-3 py-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-60",
                        active
                          ? "border-violet-300/40 bg-violet-400/10"
                          : "border-white/[0.06] bg-black/25 hover:border-white/15",
                      )}
                    >
                      <span className="flex items-center gap-1.5">
                        <span
                          className={cn(
                            "h-1.5 w-1.5 shrink-0 rounded-full",
                            entry.configured
                              ? "bg-emerald-300"
                              : noticeText
                                ? "bg-red-300"
                                : "bg-amber-300",
                          )}
                        />
                        <span
                          className={cn(
                            "truncate text-xs font-medium",
                            active ? "text-violet-100" : "text-zinc-300",
                          )}
                        >
                          {provider.label}
                        </span>
                        {inUse ? (
                          <span className="ml-auto rounded border border-emerald-300/20 bg-emerald-400/[0.08] px-1 py-0.5 text-[9px] uppercase tracking-[0.1em] text-emerald-200">
                            On
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-0.5 block truncate text-[10px] text-zinc-400">
                        {catalogFor(provider.id).blurb}
                      </span>
                    </button>
                  );
                })
              : null}
          </div>

          {providerLocked ? (
            <div className="flex gap-2.5 rounded-xl border border-cyan-300/20 bg-cyan-300/[0.06] px-3.5 py-3 text-xs leading-relaxed text-cyan-100/90">
              <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-cyan-200" />
              <span>
                The active provider is pinned by{" "}
                <code className="font-mono text-cyan-50">VIKON_PROVIDER</code>.
                Remove that environment variable to switch here.
              </span>
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <span
                  className={cn(
                    "h-2 w-2 rounded-full",
                    current?.configured
                      ? "bg-emerald-300 shadow-[0_0_10px_rgba(110,231,183,0.8)]"
                      : "bg-amber-300 shadow-[0_0_10px_rgba(252,211,77,0.7)]",
                  )}
                />
                <p className="truncate text-xs font-medium text-zinc-200">
                  {loading
                    ? "Checking connection…"
                    : current
                      ? current.detail
                      : "Connection status unavailable"}
                </p>
              </div>
              {current?.maskedKey ? (
                <p className="mt-0.5 font-mono text-[11px] text-zinc-400">
                  Key {current.maskedKey}
                </p>
              ) : null}
              {current?.maskedSecret ? (
                <p className="mt-0.5 font-mono text-[11px] text-zinc-400">
                  Secret {current.maskedSecret}
                </p>
              ) : null}
              {current?.baseUrl ? (
                <p className="mt-0.5 break-all font-mono text-[11px] text-zinc-400">
                  {current.baseUrl}
                </p>
              ) : null}
            </div>
            {loading ? <Spinner className="h-4 w-4 text-zinc-400" /> : null}
          </div>

          {envOverride ? (
            <div className="flex gap-2.5 rounded-xl border border-cyan-300/20 bg-cyan-300/[0.06] px-3.5 py-3 text-xs leading-relaxed text-cyan-100/90">
              <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-cyan-200" />
              <span>
                These credentials come from the environment (or a{" "}
                <code className="font-mono text-cyan-50">.env.local</code> next
                to the app). Remove that override to manage them here.
              </span>
            </div>
          ) : null}

          {catalog.notice ? (
            <div className="flex gap-2.5 rounded-xl border border-amber-300/25 bg-amber-400/[0.07] px-3.5 py-3 text-xs leading-relaxed text-amber-100/90">
              <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <span>{catalog.notice}</span>
            </div>
          ) : null}

          <div className="space-y-4">
            {catalog.fields.map((field) => {
              const value = drafts[field.key] ?? "";
              const saved =
                field.key === "baseUrl"
                  ? Boolean(current?.baseUrl)
                  : field.key === "apiSecret"
                    ? Boolean(current?.maskedSecret)
                    : Boolean(current?.maskedKey);
              const secret = Boolean(field.secret);

              return (
                <div key={field.key}>
                  <div className="mb-1.5 flex items-center justify-between">
                    <FieldLabel htmlFor={`field-${field.key}`}>
                      {field.label}
                      {field.required ? "" : " (optional)"}
                    </FieldLabel>
                    {field.key === "apiKey" ? (
                      <a
                        href={catalog.keysUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-zinc-400 transition hover:text-zinc-100"
                      >
                        {catalog.keysLabel}
                        <ExternalLinkIcon className="h-3 w-3" />
                      </a>
                    ) : null}
                  </div>
                  <div className="relative">
                    <input
                      id={`field-${field.key}`}
                      type={secret && !reveal ? "password" : field.key === "baseUrl" ? "url" : "text"}
                      value={value}
                      onChange={(event) => setDraft(field.key, event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          void handleSave();
                        }
                      }}
                      disabled={!canEdit || saving}
                      spellCheck={false}
                      autoComplete="off"
                      placeholder={
                        envOverride
                          ? "Managed by environment"
                          : saved
                            ? `${field.label} saved — leave blank to keep`
                            : field.placeholder
                      }
                      className={cn(
                        "h-11 w-full rounded-xl border border-white/[0.08] bg-black/40 px-3.5 font-mono text-sm text-zinc-200 outline-none transition placeholder:text-zinc-400 focus:border-violet-400/50 focus:ring-2 focus:ring-violet-500/15 disabled:opacity-60",
                        secret ? "pr-16" : "",
                      )}
                    />
                    {secret ? (
                      <button
                        type="button"
                        onClick={() => setReveal((value) => !value)}
                        disabled={!canEdit}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-[11px] font-medium text-zinc-400 transition hover:bg-white/[0.06] hover:text-zinc-100 disabled:pointer-events-none disabled:opacity-40"
                      >
                        {reveal ? "Hide" : "Show"}
                      </button>
                    ) : null}
                  </div>
                  {field.hint ? (
                    <p className="mt-2 text-[11px] leading-relaxed text-zinc-400">
                      {field.hint}
                    </p>
                  ) : null}
                </div>
              );
            })}

            {tab === "custom" ? (
              <div>
                <FieldLabel htmlFor="worker-models" hint="Comma separated">
                  Model ids
                </FieldLabel>
                <input
                  id="worker-models"
                  type="text"
                  value={models}
                  onChange={(event) => {
                    setModels(event.target.value);
                    setError(null);
                  }}
                  disabled={!canEdit || saving}
                  spellCheck={false}
                  autoComplete="off"
                  placeholder="wan-2.2, wan-2.2-turbo"
                  className="h-11 w-full rounded-xl border border-white/[0.08] bg-black/40 px-3.5 font-mono text-sm text-zinc-200 outline-none transition placeholder:text-zinc-400 focus:border-violet-400/50 focus:ring-2 focus:ring-violet-500/15 disabled:opacity-60"
                />
                <p className="mt-2 text-[11px] leading-relaxed text-zinc-400">
                  These become the composer&apos;s model picker for your worker.
                </p>
              </div>
            ) : null}
          </div>

          <p className="text-[11px] leading-relaxed text-zinc-400">
            {catalog.verifyHint} Credentials are stored locally and only sent to{" "}
            {catalog.short} from this machine; they never reach the browser.
          </p>

          {error ? (
            <div className="flex gap-2.5 rounded-xl border border-red-400/25 bg-red-500/[0.08] px-3.5 py-3 text-xs leading-relaxed text-red-100">
              <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-red-300" />
              <span>{error}</span>
            </div>
          ) : null}

          {notice ? (
            <div className="flex gap-2.5 rounded-xl border border-emerald-300/20 bg-emerald-400/[0.07] px-3.5 py-3 text-xs leading-relaxed text-emerald-100/90">
              <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
              <span>{notice}</span>
            </div>
          ) : null}

          {settings?.configPath ? (
            <p className="break-all text-[10px] leading-relaxed text-zinc-400">
              Settings file:{" "}
              <span className="font-mono text-zinc-400">
                {settings.configPath}
              </span>
            </p>
          ) : null}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-white/[0.06] bg-black/25 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            {removeVisible ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void handleRemove()}
                disabled={saving}
                className={cn(
                  "text-red-300 hover:bg-red-500/10 hover:text-red-200",
                  confirmRemove ? "bg-red-500/15" : "",
                )}
              >
                {confirmRemove ? "Confirm remove" : "Remove credentials"}
              </Button>
            ) : (
              <span className="hidden text-[11px] text-zinc-400 sm:block">
                Tip: ⌘/Ctrl + Enter renders from the prompt box.
              </span>
            )}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleTest()}
              disabled={loading || testing || saving || !requiredReady}
              className="h-9"
            >
              {testing ? <Spinner className="h-3.5 w-3.5" /> : null}
              Test connection
            </Button>
            {!envOverride ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() => void handleSave()}
                disabled={!canEdit || saving || !draftReady}
                className="h-9"
              >
                {saving ? (
                  <Spinner className="h-3.5 w-3.5" />
                ) : (
                  <CheckIcon className="h-3.5 w-3.5" />
                )}
                {saveLabel}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
