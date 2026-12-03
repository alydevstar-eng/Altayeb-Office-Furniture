"use client";

import Link from "next/link";

interface Action {
  label: string;
  href?: string;
  onClick?: () => void;
  icon?: string;
  primary?: boolean;
}

interface EmptyStateProps {
  icon?: string;
  title: string;
  description?: string;
  actions?: Action[];
  size?: "sm" | "md" | "lg";
}

const SIZE = {
  sm: { icon: "text-4xl", title: "text-sm", desc: "text-xs", pad: "py-8 px-4" },
  md: { icon: "text-5xl", title: "text-base", desc: "text-sm", pad: "py-12 px-6" },
  lg: { icon: "text-6xl", title: "text-lg",  desc: "text-sm", pad: "py-16 px-8" },
};

export function EmptyState({
  icon = "📋",
  title,
  description,
  actions = [],
  size = "md",
}: EmptyStateProps) {
  const s = SIZE[size];
  return (
    <div className={`flex flex-col items-center justify-center text-center ${s.pad}`}>
      {/* أيقونة */}
      <div className={`${s.icon} mb-4 opacity-60 select-none`}>{icon}</div>

      {/* عنوان */}
      <h3 className={`font-black text-slate-700 dark:text-slate-200 ${s.title} mb-1`}>
        {title}
      </h3>

      {/* وصف */}
      {description && (
        <p className={`text-slate-400 dark:text-slate-500 ${s.desc} max-w-sm mb-6 leading-relaxed`}>
          {description}
        </p>
      )}

      {/* أزرار */}
      {actions.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
          {actions.map((action, i) =>
            action.href ? (
              <Link
                key={i}
                href={action.href}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition ${
                  action.primary
                    ? "bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-sm"
                    : "bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
                }`}
              >
                {action.icon && <span>{action.icon}</span>}
                {action.label}
              </Link>
            ) : (
              <button
                key={i}
                type="button"
                onClick={action.onClick}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition ${
                  action.primary
                    ? "bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-sm"
                    : "bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
                }`}
              >
                {action.icon && <span>{action.icon}</span>}
                {action.label}
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}
