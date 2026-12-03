"use client";

import { useEffect, useState } from "react";

interface AlertBannerProps {
  type: "error" | "success";
  message: string | null;
  onDismiss?: () => void;
}

export function AlertBanner({ type, message, onDismiss }: AlertBannerProps) {
  const [dismissedMsg, setDismissedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (message && message !== dismissedMsg) {
      setDismissedMsg(null);
    }
  }, [message, dismissedMsg]);

  useEffect(() => {
    if (type !== "error" || !message || dismissedMsg === message) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setDismissedMsg(message);
        onDismiss?.();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [type, message, dismissedMsg, onDismiss]);

  if (!message) return null;

  const isError = type === "error";

  if (isError) {
    if (dismissedMsg === message) return null;

    function handleClose() {
      setDismissedMsg(message);
      onDismiss?.();
    }

    return (
      <div
        role="alertdialog"
        aria-modal="true"
        onClick={handleClose}
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-fade-in"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 shadow-2xl p-6 sm:p-7 text-center space-y-4"
        >
          <div className="mx-auto h-14 w-14 rounded-2xl bg-red-100 dark:bg-red-950/70 border border-red-200 dark:border-red-800 flex items-center justify-center text-2xl">
            ⚠️
          </div>
          <div className="space-y-1.5">
            <h3 className="text-base font-black text-slate-900 dark:text-white">
              تعذر إتمام العملية
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {message}
            </p>
          </div>
          <div className="pt-1">
            <button
              type="button"
              onClick={handleClose}
              className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-bold transition shadow-sm"
            >
              حسناً
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      role="alert"
      className="flex items-start justify-between gap-3 px-4 py-3.5 rounded-2xl border shadow-sm text-sm bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200"
    >
      <div className="flex items-start gap-3">
        <span className="text-lg leading-none mt-0.5">✅</span>
        <div>
          <div className="font-bold text-xs mb-0.5">تمت العملية بنجاح</div>
          <div className="leading-relaxed">{message}</div>
        </div>
      </div>

      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-xs opacity-70 hover:opacity-100 font-bold px-1.5 py-0.5"
          aria-label="إغلاق التنبيه"
        >
          ✕
        </button>
      )}
    </div>
  );
}
