"use client";

import { useEffect, useState } from "react";

import {
  AlertIcon,
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  PhoneIcon,
  XIcon,
} from "@/components/icons";
import { Button, FieldLabel, Spinner, cn } from "@/components/ui";
import { apiFetch, errorMessage } from "@/lib/client";
import type { RemoteInfo, RemoteUpdate } from "@/lib/types";

interface MobileDialogProps {
  onClose: () => void;
}

export function MobileDialog({ onClose }: MobileDialogProps) {
  const [remote, setRemote] = useState<RemoteInfo | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [port, setPort] = useState("43110");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [restartRequired, setRestartRequired] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    apiFetch<RemoteInfo>("/api/remote")
      .then((data) => {
        if (cancelled) return;
        setRemote(data);
        setEnabled(data.enabled);
        setPort(String(data.port));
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

  async function handleSave() {
    if (!remote || saving || remote.envOverride) return;

    const nextPort = Number(port);
    if (!Number.isInteger(nextPort) || nextPort < 1024 || nextPort > 65535) {
      setError("Choose a port between 1024 and 65535.");
      return;
    }

    setSaving(true);
    setError(null);
    setNotice(null);

    try {
      const data = await apiFetch<RemoteUpdate>("/api/remote", {
        method: "PUT",
        body: JSON.stringify({ enabled, port: nextPort }),
      });
      setRemote(data);
      setEnabled(data.enabled);
      setPort(String(data.port));
      setRestartRequired(data.restartRequired);
      setNotice(
        data.restartRequired
          ? "Saved. Restart Vikon Studio for the new listener to take effect."
          : "Mobile access settings saved.",
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(url);
      window.setTimeout(() => setCopied((current) => (current === url ? null : current)), 2000);
    } catch {
      setError("Could not copy to the clipboard.");
    }
  }

  const tailscale = remote?.tailscale;
  const envOverride = remote?.envOverride ?? false;
  const dirty =
    remote !== null &&
    (enabled !== remote.enabled || Number(port) !== remote.port);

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
        aria-labelledby="mobile-title"
        className="relative w-full max-w-2xl overflow-hidden rounded-3xl border border-white/10 bg-[#0b0b12] shadow-[0_40px_120px_-30px_rgba(0,0,0,0.95)]"
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-200/40 to-transparent" />

        <div className="flex items-start justify-between gap-4 border-b border-white/[0.06] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-cyan-200">
              <PhoneIcon className="h-4 w-4" />
            </span>
            <div>
              <h2
                id="mobile-title"
                className="text-sm font-semibold tracking-tight text-zinc-100"
              >
                Mobile access
              </h2>
              <p className="text-[11px] text-zinc-400">
                Link the companion app over Tailscale or your local network.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close mobile access"
            className="mt-0.5 text-zinc-400 transition hover:text-white"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[calc(100vh-15rem)] space-y-5 overflow-y-auto px-5 py-5">
          {loading ? (
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <Spinner className="h-4 w-4" /> Checking this computer…
            </div>
          ) : null}

          {remote ? (
            <>
              <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-xs font-medium text-zinc-200">
                    <span
                      className={cn(
                        "h-2 w-2 rounded-full",
                        remote.active
                          ? "bg-emerald-300 shadow-[0_0_10px_rgba(110,231,183,0.8)]"
                          : remote.enabled
                            ? "bg-amber-300"
                            : "bg-zinc-500",
                      )}
                    />
                    {remote.active
                      ? `Serving on port ${remote.port}`
                      : remote.enabled
                        ? "Remote access is on but needs a restart"
                        : "Remote access is off"}
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                    The desktop keeps its own window on 127.0.0.1. Turning this
                    on exposes the same studio to your phone.
                  </p>
                </div>
              </div>

              {envOverride ? (
                <div className="flex gap-2.5 rounded-xl border border-cyan-300/20 bg-cyan-300/[0.06] px-3.5 py-3 text-xs leading-relaxed text-cyan-100/90">
                  <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-cyan-200" />
                  <span>
                    <code className="font-mono text-cyan-50">VIKON_REMOTE</code>{" "}
                    or <code className="font-mono text-cyan-50">VIKON_PORT</code>{" "}
                    is set in the environment, so these controls are locked.
                  </span>
                </div>
              ) : null}

              <div className="space-y-3">
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  onClick={() => {
                    setEnabled((value) => !value);
                    setRestartRequired(false);
                    setNotice(null);
                  }}
                  disabled={envOverride || saving}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-60",
                    enabled
                      ? "border-emerald-300/25 bg-emerald-400/[0.06]"
                      : "border-white/[0.07] bg-black/25 hover:border-white/15",
                  )}
                >
                  <span>
                    <span className="block text-xs font-medium text-zinc-200">
                      Share this studio on the network
                    </span>
                    <span className="mt-0.5 block text-[11px] text-zinc-400">
                      Listens on 0.0.0.0 so Tailscale and LAN peers can connect.
                    </span>
                  </span>
                  <span
                    className={cn(
                      "relative h-5 w-9 shrink-0 rounded-full transition",
                      enabled ? "bg-emerald-400" : "bg-zinc-600",
                    )}
                  >
                    <span
                      className={cn(
                        "absolute top-0.5 h-4 w-4 rounded-full bg-white transition",
                        enabled ? "left-[18px]" : "left-0.5",
                      )}
                    />
                  </span>
                </button>

                <div>
                  <FieldLabel htmlFor="remote-port" hint="1024–65535">
                    Port
                  </FieldLabel>
                  <input
                    id="remote-port"
                    type="number"
                    min={1024}
                    max={65535}
                    value={port}
                    onChange={(event) => {
                      setPort(event.target.value);
                      setRestartRequired(false);
                      setNotice(null);
                    }}
                    disabled={envOverride || saving}
                    className="h-11 w-full rounded-xl border border-white/[0.08] bg-black/40 px-3.5 font-mono text-sm text-zinc-200 outline-none transition placeholder:text-zinc-400 focus:border-cyan-400/50 focus:ring-2 focus:ring-cyan-500/15 disabled:opacity-60"
                  />
                  <p className="mt-2 text-[11px] leading-relaxed text-zinc-400">
                    The companion app remembers this port. Keep it fixed at 43110
                    unless another app needs it.
                  </p>
                </div>

                <div className="flex justify-end">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => void handleSave()}
                    disabled={envOverride || saving || (!dirty && !restartRequired)}
                    className="h-9"
                  >
                    {saving ? <Spinner className="h-3.5 w-3.5" /> : null}
                    Save access
                  </Button>
                </div>
              </div>

              <div>
                <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-400">
                  Addresses
                </p>
                {remote.urls.length === 0 ? (
                  <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3.5 py-3 text-[11px] text-zinc-400">
                    No network addresses found yet. Connect to Wi-Fi or start
                    Tailscale, then reopen this dialog.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {remote.urls.map((entry) => (
                      <li
                        key={entry.url}
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-black/25 px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="text-[10px] uppercase tracking-[0.12em] text-zinc-400">
                            {entry.label}
                          </p>
                          <p className="truncate font-mono text-xs text-zinc-200">
                            {entry.url}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void copy(entry.url)}
                          aria-label={`Copy ${entry.label} address`}
                          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[11px] text-zinc-300 transition hover:border-cyan-300/30 hover:text-cyan-100"
                        >
                          {copied === entry.url ? (
                            <CheckIcon className="h-3.5 w-3.5 text-emerald-300" />
                          ) : (
                            <CopyIcon className="h-3.5 w-3.5" />
                          )}
                          {copied === entry.url ? "Copied" : "Copy"}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {!remote.enabled ? (
                  <p className="mt-2 text-[11px] leading-relaxed text-amber-200/70">
                    Turn mobile access on and restart to make these reachable.
                  </p>
                ) : null}
              </div>

              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-3">
                <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-400">
                  Tailscale
                </p>
                {tailscale?.running ? (
                  <div className="mt-1.5 space-y-1 text-[11px] leading-relaxed text-zinc-300">
                    <p className="flex items-center gap-1.5">
                      <CheckIcon className="h-3.5 w-3.5 text-emerald-300" />
                      Connected
                      {tailscale.dnsName ? (
                        <span className="font-mono text-zinc-400">
                          {tailscale.dnsName}
                        </span>
                      ) : null}
                    </p>
                    <p className="text-zinc-400">
                      Install Tailscale on your phone and sign in to the same
                      tailnet, then open the MagicDNS address above.
                    </p>
                  </div>
                ) : (
                  <div className="mt-1.5 space-y-2 text-[11px] leading-relaxed text-zinc-400">
                    <p className="flex items-start gap-2">
                      <AlertIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                      {tailscale?.installed
                        ? "Tailscale is installed but not connected. Sign in on this computer to use the stable MagicDNS address."
                        : "Tailscale is not installed on this computer. Install it for a stable address that works outside your Wi-Fi."}
                    </p>
                    <a
                      href="https://tailscale.com/download/windows"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-cyan-200 transition hover:text-cyan-100"
                    >
                      Get Tailscale
                      <ExternalLinkIcon className="h-3 w-3" />
                    </a>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-white/[0.07] bg-black/25 px-3.5 py-3">
                <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-400">
                  Companion app
                </p>
                <ol className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-zinc-400">
                  <li>1. Install the Vikon Companion APK on the phone.</li>
                  <li>2. Paste one of the addresses above.</li>
                  <li>
                    3. Keep the desktop app open — renders and API keys stay on
                    this computer.
                  </li>
                </ol>
                <p className="mt-2 text-[11px] leading-relaxed text-zinc-400">
                  The APK is built with{" "}
                  <code className="font-mono text-zinc-300">
                    npm run android:build
                  </code>{" "}
                  and lands in{" "}
                  <code className="font-mono text-zinc-300">release/</code>.
                </p>
              </div>

              {restartRequired ? (
                <div className="flex gap-2.5 rounded-xl border border-amber-300/25 bg-amber-400/[0.07] px-3.5 py-3 text-xs leading-relaxed text-amber-100/90">
                  <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                  <span>
                    Restart Vikon Studio now. Windows may also ask you to allow
                    the port through the firewall the first time.
                  </span>
                </div>
              ) : null}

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
            </>
          ) : null}

          {!loading && !remote && !error ? (
            <p className="text-xs text-zinc-400">
              Mobile access status is unavailable.
            </p>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] bg-black/25 px-5 py-4">
          <span className="text-[11px] text-zinc-400">
            Tailscale + LAN · no cloud relay
          </span>
          <Button variant="secondary" size="sm" onClick={onClose} className="h-9">
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}
