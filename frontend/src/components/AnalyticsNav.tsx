"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/analytics/sales-analytics", label: "📊 نظرة عامة والأداء" },
  { href: "/analytics/sales-analytics/search", label: "🔍 البحث المتقدم" },
  { href: "/analytics/sales-analytics/notes", label: "📝 فهرس الملاحظات" },
  { href: "/analytics/sales-analytics/evaluations", label: "⭐ التقييمات اليومية" },
  { href: "/analytics/sales-analytics/daily", label: "📅 الملخصات اليومية" },
  { href: "/analytics/sales-analytics/transfer", label: "🔄 نقل العملاء" },
];

export function AnalyticsNav() {
  const pathname = usePathname();

  return (
    <div className="flex flex-wrap gap-2 p-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
      {TABS.map((tab) => {
        const active = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              active
                ? "bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 shadow-xs"
                : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
