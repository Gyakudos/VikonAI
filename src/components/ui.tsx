import type { ButtonHTMLAttributes, ReactNode } from "react";

import { statusLabel } from "@/lib/format";
import type { GenerationState } from "@/lib/types";

export function cn(
  ...classes: Array<string | false | null | undefined>
): string {
  return classes.filter(Boolean).join(" ");
}

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg";

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-gradient-to-r from-violet-300 via-fuchsia-300 to-cyan-200 text-[#08080c] shadow-[0_10px_40px_-12px_rgba(139,92,246,0.9)] hover:brightness-110 focus-visible:outline-violet-300",
  secondary:
    "border border-white/10 bg-white/[0.05] text-zinc-100 hover:border-white/20 hover:bg-white/[0.09] focus-visible:outline-white/40",
  ghost:
    "text-zinc-400 hover:bg-white/[0.06] hover:text-white focus-visible:outline-white/30",
  danger:
    "border border-red-400/20 bg-red-500/10 text-red-200 hover:border-red-400/40 hover:bg-red-500/20 focus-visible:outline-red-400/50",
};

const SIZES: Record<ButtonSize, string> = {
  sm: "h-9 gap-1.5 rounded-lg px-3 text-xs",
  md: "h-11 gap-2 rounded-xl px-4 text-sm",
  lg: "h-13 gap-2.5 rounded-2xl px-6 text-[15px]",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export function Button({
  variant = "secondary",
  size = "md",
  className,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex select-none items-center justify-center font-medium transition duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-40",
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    />
  );
}

export function IconButton({
  label,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-black/40 text-zinc-300 backdrop-blur transition hover:border-white/25 hover:bg-black/60 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/40 disabled:pointer-events-none disabled:opacity-40",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={cn("h-4 w-4 animate-spin", className)}
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeOpacity="0.25"
        strokeWidth="2.5"
      />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: ReadonlyArray<{
    value: T;
    label: string;
    hint?: string;
    disabled?: boolean;
  }>;
  value: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "flex gap-1 rounded-xl border border-white/[0.07] bg-black/30 p-1",
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            disabled={option.disabled}
            onClick={() => onChange(option.value)}
            title={option.hint}
            className={cn(
              "flex-1 whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/30 disabled:opacity-40",
              active
                ? "bg-white text-[#08080c] shadow-sm"
                : "text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 rounded-xl border border-white/[0.07] bg-black/30 px-3.5 py-3 text-left transition hover:border-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/30"
    >
      <span>
        <span className="block text-sm font-medium text-zinc-100">{label}</span>
        {description ? (
          <span className="mt-0.5 block text-xs text-zinc-400">
            {description}
          </span>
        ) : null}
      </span>
      <span
        className={cn(
          "relative h-6 w-11 shrink-0 rounded-full transition",
          checked ? "bg-violet-400" : "bg-white/15",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all",
            checked ? "left-[22px]" : "left-0.5",
          )}
        />
      </span>
    </button>
  );
}

const STATUS_STYLES: Record<GenerationState, string> = {
  queued: "border-amber-300/25 bg-amber-300/10 text-amber-200",
  dreaming: "border-violet-300/25 bg-violet-400/10 text-violet-200",
  completed: "border-emerald-300/25 bg-emerald-400/10 text-emerald-200",
  failed: "border-red-300/25 bg-red-400/10 text-red-200",
};

export function StatusPill({
  state,
  className,
}: {
  state: GenerationState;
  className?: string;
}) {
  const active = state === "queued" || state === "dreaming";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium tracking-wide",
        STATUS_STYLES[state],
        className,
      )}
    >
      <span
        className={cn(
          "relative flex h-1.5 w-1.5 rounded-full bg-current",
          active ? "animate-pulse" : "",
        )}
      />
      {statusLabel(state)}
    </span>
  );
}

export function ProgressBar({
  value,
  className,
}: {
  value: number;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "h-1.5 overflow-hidden rounded-full bg-white/10",
        className,
      )}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value)}
    >
      <div
        className="h-full rounded-full bg-gradient-to-r from-violet-400 via-fuchsia-400 to-cyan-300 transition-[width] duration-700 ease-out"
        style={{ width: `${Math.min(100, Math.max(2, value))}%` }}
      />
    </div>
  );
}

export function FieldLabel({
  children,
  hint,
  htmlFor,
}: {
  children: ReactNode;
  hint?: string;
  htmlFor?: string;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className="mb-1.5 flex items-baseline justify-between gap-2 text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-400"
    >
      <span>{children}</span>
      {hint ? (
        <span className="normal-case tracking-normal text-[11px] text-zinc-400">
          {hint}
        </span>
      ) : null}
    </label>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-white/15 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
      {children}
    </kbd>
  );
}
