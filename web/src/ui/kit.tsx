/** Small shared UI pieces: buttons, meters, bottom sheets and toasts. */
import { useEffect, useSyncExternalStore, type ReactNode } from "react";

type ButtonProps = {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  busy?: boolean;
  variant?: "primary" | "soft" | "ghost";
  size?: "md" | "sm";
  block?: boolean;
  title?: string;
};

export function Button({
  children,
  onClick,
  disabled,
  busy,
  variant = "primary",
  size = "md",
  block,
  title,
}: ButtonProps) {
  return (
    <button
      type="button"
      className={`btn btn-${variant} btn-${size}${block ? " btn-block" : ""}`}
      onClick={onClick}
      disabled={disabled || busy}
      title={title}
    >
      {busy ? <span className="spinner" aria-label="Working" /> : children}
    </button>
  );
}

export function Meter({
  value,
  max,
  tone = "chill",
  label,
}: {
  value: number;
  max: number;
  tone?: "chill" | "xp" | "well" | "warn";
  label?: string;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div
      className={`meter meter-${tone}`}
      role="progressbar"
      aria-valuenow={Math.round(value)}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-label={label}
    >
      <div className="meter-fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

/**
 * A dismissable panel. On a phone both variants slide up from the bottom. On a wide screen a
 * "drawer" docks to the right edge so the town stays visible, and a "modal" sits in the middle.
 */
export function Sheet({
  open,
  title,
  onClose,
  children,
  variant = "modal",
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  variant?: "drawer" | "modal";
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className={`sheet-backdrop ${variant}`} onClick={onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// --- Toasts: a tiny store so any module can report something to the player. ---

type Toast = { id: number; text: string; tone: "info" | "good" | "bad" };

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export function toast(text: string, tone: Toast["tone"] = "info") {
  const id = nextId++;
  toasts = [...toasts, { id, text, tone }].slice(-3);
  emit();
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id);
    emit();
  }, 4200);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function Toasts() {
  const items = useSyncExternalStore(subscribe, () => toasts);
  return (
    <div className="toasts" aria-live="polite">
      {items.map((item) => (
        <div key={item.id} className={`toast toast-${item.tone}`}>
          {item.text}
        </div>
      ))}
    </div>
  );
}
