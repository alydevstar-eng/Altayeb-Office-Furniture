"use client";

export type SendContentMode = "text" | "pdf" | "both";

interface SendModeModalProps {
  open: boolean;
  channel: "whatsapp" | "share";
  docLabel: string;
  busy?: boolean;
  onSelect: (mode: SendContentMode) => void;
  onClose: () => void;
}

export function SendModeModal({
  open,
  channel,
  docLabel,
  busy = false,
  onSelect,
  onClose,
}: SendModeModalProps) {
  if (!open) return null;

  const isWa = channel === "whatsapp";
  const title = isWa
    ? `إرسال ${docLabel} عبر واتساب`
    : `مشاركة ${docLabel}`;

  return (
    <div
      onClick={onClose}
      dir="rtl"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-black text-slate-900 dark:text-white">
            {isWa ? "📱" : "↗️"} {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            ✕
          </button>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          اختر المحتوى الذي تريد {isWa ? "إرساله" : "مشاركته"}:
        </p>

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => onSelect("both")}
            className="flex w-full items-center justify-between rounded-xl bg-emerald-600 px-4 py-3 text-right text-sm font-bold text-white transition hover:bg-emerald-500 disabled:opacity-50"
          >
            <span>📦 الاثنين معاً ({docLabel} PDF + الرسالة)</span>
            <span className="text-xs opacity-80">موصى به</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => onSelect("pdf")}
            className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-right text-sm font-bold text-slate-800 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
          >
            <span>📄 {docLabel} (ملف PDF فقط)</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => onSelect("text")}
            className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-right text-sm font-bold text-slate-800 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
          >
            <span>💬 الرسالة النصية فقط</span>
          </button>
        </div>

        <div className="pt-1 text-left">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-1.5 text-xs font-bold text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            إلغاء
          </button>
        </div>
      </div>
    </div>
  );
}
