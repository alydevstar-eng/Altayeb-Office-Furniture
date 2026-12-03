"use client";

import { useEffect, useRef, useState, useCallback } from "react";

export type ToastType = "success" | "error" | "warning" | "info";

interface Toast {
  id: string;
  type: ToastType;
  message: string;
  duration?: number;
}

const ICONS: Record<ToastType, string> = {
  success: "✅",
  error:   "❌",
  warning: "⚠️",
  info:    "ℹ️",
};

const STYLES: Record<ToastType, string> = {
  success: "bg-emerald-50 dark:bg-emerald-950 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200",
  error:   "bg-red-50 dark:bg-red-950 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200",
  warning: "bg-amber-50 dark:bg-amber-950 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200",
  info:    "bg-sky-50 dark:bg-sky-950 border-sky-200 dark:border-sky-800 text-sky-800 dark:text-sky-200",
};

/* ─── Global Event Bus ─── */
const TOAST_EVENT = "altayeb-toast";

export function toast(message: string, type: ToastType = "success", duration = 3500) {
  window.dispatchEvent(
    new CustomEvent(TOAST_EVENT, { detail: { message, type, duration } })
  );
}

/* ─── Toast Container (يُضاف مرة واحدة في layout أو Sidebar) ─── */
export function ToastContainer() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  function remove(id: string) {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    const timer = timers.current.get(id);
    if (timer) { clearTimeout(timer); timers.current.delete(id); }
  }

  const addToast = useCallback((detail: { message: string; type: ToastType; duration?: number }) => {
    const id = `${Date.now()}-${Math.random()}`;
    const duration = detail.duration ?? 3500;
    setToasts((prev) => [...prev.slice(-4), { id, type: detail.type, message: detail.message, duration }]);
    const timer = setTimeout(() => remove(id), duration);
    timers.current.set(id, timer);
  }, []);

  useEffect(() => {
    function onToast(e: Event) {
      const ce = e as CustomEvent<{ message: string; type: ToastType; duration?: number }>;
      addToast(ce.detail);
    }
    window.addEventListener(TOAST_EVENT, onToast);
    return () => window.removeEventListener(TOAST_EVENT, onToast);
  }, [addToast]);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[300] flex flex-col gap-2 items-center w-full max-w-sm px-4 pointer-events-none"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto w-full flex items-start gap-3 px-4 py-3 rounded-2xl border shadow-lg text-sm font-semibold animate-[fadeInUp_0.25s_ease-out_both] ${STYLES[t.type]}`}
        >
          <span className="shrink-0 text-base">{ICONS[t.type]}</span>
          <span className="flex-1 leading-snug">{t.message}</span>
          <button
            type="button"
            onClick={() => remove(t.id)}
            className="shrink-0 opacity-50 hover:opacity-100 transition text-sm leading-none mt-0.5"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
