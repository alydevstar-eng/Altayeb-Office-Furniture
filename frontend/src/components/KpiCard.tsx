"use client";

interface KpiCardProps {
  label: string;
  value: number | string;
  total?: number | string;
  percentage?: number;        // 0–100
  unit?: string;
  accentColor?: string;       // Tailwind color like "amber" | "emerald" | "sky" | "red"
  icon?: string;
  trend?: "up" | "down" | "neutral";
  trendLabel?: string;
  size?: "sm" | "md";
}

const COLOR_MAP: Record<string, { bar: string; text: string; bg: string; badge: string }> = {
  amber:   { bar: "bg-amber-500",   text: "text-amber-600 dark:text-amber-400",   bg: "bg-amber-50 dark:bg-amber-950/40",   badge: "bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300" },
  emerald: { bar: "bg-emerald-500", text: "text-emerald-600 dark:text-emerald-400", bg: "bg-emerald-50 dark:bg-emerald-950/40", badge: "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300" },
  sky:     { bar: "bg-sky-500",     text: "text-sky-600 dark:text-sky-400",       bg: "bg-sky-50 dark:bg-sky-950/40",       badge: "bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300" },
  red:     { bar: "bg-red-500",     text: "text-red-600 dark:text-red-400",       bg: "bg-red-50 dark:bg-red-950/40",       badge: "bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300" },
  purple:  { bar: "bg-purple-500",  text: "text-purple-600 dark:text-purple-400", bg: "bg-purple-50 dark:bg-purple-950/40", badge: "bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300" },
  slate:   { bar: "bg-slate-500",   text: "text-slate-600 dark:text-slate-400",   bg: "bg-slate-50 dark:bg-slate-800",      badge: "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300" },
};

const TREND_ICON = { up: "↑", down: "↓", neutral: "→" };
const TREND_CLS  = {
  up:      "text-emerald-600 dark:text-emerald-400",
  down:    "text-red-500 dark:text-red-400",
  neutral: "text-slate-400",
};

export function KpiCard({
  label,
  value,
  total,
  percentage,
  unit,
  accentColor = "amber",
  icon,
  trend,
  trendLabel,
  size = "md",
}: KpiCardProps) {
  const c = COLOR_MAP[accentColor] ?? COLOR_MAP.amber;
  const pct = Math.min(100, Math.max(0, percentage ?? 0));
  const isSmall = size === "sm";

  return (
    <div className={`bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden ${isSmall ? "p-4" : "p-5"}`}>
      {/* Header */}
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="flex-1 min-w-0">
          <div className={`text-slate-500 dark:text-slate-400 font-medium ${isSmall ? "text-[11px]" : "text-xs"}`}>
            {label}
          </div>
          <div className={`font-black mt-0.5 ${c.text} ${isSmall ? "text-xl" : "text-2xl"}`}>
            {typeof value === "number" ? value.toLocaleString("ar-EG") : value}
            {unit && <span className={`font-semibold mr-1 ${isSmall ? "text-sm" : "text-base"}`}>{unit}</span>}
          </div>
        </div>
        {icon && (
          <div className={`shrink-0 rounded-xl ${c.bg} flex items-center justify-center ${isSmall ? "h-9 w-9 text-lg" : "h-11 w-11 text-xl"}`}>
            {icon}
          </div>
        )}
      </div>

      {/* Progress bar */}
      {percentage !== undefined && (
        <div className="mt-2 space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            {total !== undefined && (
              <span className="text-slate-400">
                من أصل {typeof total === "number" ? total.toLocaleString("ar-EG") : total}
                {unit && ` ${unit}`}
              </span>
            )}
            <span className={`font-black mr-auto ${c.text}`}>{pct.toFixed(0)}%</span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-700 ${c.bar} ${pct >= 100 ? "opacity-100" : "opacity-90"}`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      )}

      {/* Trend */}
      {trend && trendLabel && (
        <div className={`mt-2 text-[11px] font-semibold ${TREND_CLS[trend]}`}>
          {TREND_ICON[trend]} {trendLabel}
        </div>
      )}
    </div>
  );
}

/* ─── KPI Grid ─── */
export function KpiGrid({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
      {children}
    </div>
  );
}
