"use client";

/**
 * ViewToggle — زرار تبديل طريقة العرض الموحّد في كامل النظام
 * الأوضاع: ⊞ شبكة | ☰ قائمة | ▤ جدول
 */

export type ViewMode = "grid" | "list" | "table";

interface ViewOption {
  mode: ViewMode;
  icon: string;
  label: string;
}

const OPTIONS: ViewOption[] = [
  { mode: "grid",  icon: "⊞", label: "شبكة" },
  { mode: "list",  icon: "☰", label: "قائمة" },
  { mode: "table", icon: "▤", label: "جدول" },
];

interface ViewToggleProps {
  value: ViewMode;
  onChange: (mode: ViewMode) => void;
  /** أوضاع تظهر، افتراضي: الثلاثة */
  modes?: ViewMode[];
}

export function ViewToggle({ value, onChange, modes }: ViewToggleProps) {
  const visible = modes
    ? OPTIONS.filter((o) => modes.includes(o.mode))
    : OPTIONS;

  return (
    <div className="flex rounded-xl border border-slate-300 dark:border-slate-700 overflow-hidden">
      {visible.map((opt) => (
        <button
          key={opt.mode}
          type="button"
          onClick={() => onChange(opt.mode)}
          title={opt.label}
          className={`px-3 py-2 text-xs font-bold transition ${
            value === opt.mode
              ? "bg-amber-500 text-slate-950"
              : "bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          }`}
        >
          {opt.icon} {opt.label}
        </button>
      ))}
    </div>
  );
}
