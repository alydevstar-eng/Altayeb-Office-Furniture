"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { PrintHeader } from "@/components/PrintHeader";
import {
  API_URL,
  clearStoredAuth,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";
import { exportToExcelCsv } from "@/lib/export";

interface AuditLogItem {
  id: number;
  actorId: number | null;
  actorName: string | null;
  actorUsername: string | null;
  actorRole: string | null;
  category: "invoices" | "prices" | "inventory" | "permissions";
  action: string;
  entityType: string;
  entityId: number | null;
  entityLabel: string | null;
  summary: string;
  beforeData: Record<string, unknown> | null;
  afterData: Record<string, unknown> | null;
  createdAt: string;
}

const CAT_META: Record<
  AuditLogItem["category"],
  { label: string; icon: string; badge: string }
> = {
  invoices: {
    label: "الفواتير",
    icon: "🧾",
    badge: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300",
  },
  prices: {
    label: "الأسعار",
    icon: "💰",
    badge: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  },
  inventory: {
    label: "المخزون",
    icon: "🏭",
    badge: "bg-cyan-100 text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300",
  },
  permissions: {
    label: "الصلاحيات",
    icon: "🛡️",
    badge: "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300",
  },
};

function formatDataPairs(data: Record<string, unknown> | null): string {
  if (!data) return "—";
  return Object.entries(data)
    .map(([k, v]) => `${k}: ${String(v ?? "—")}`)
    .join(" | ");
}

export default function AuditLogPage() {
  const router = useRouter();
  const [items, setItems] = useState<AuditLogItem[]>([]);
  const [stats, setStats] = useState({
    total: 0,
    invoices: 0,
    prices: 0,
    inventory: 0,
    permissions: 0,
    todayCount: 0,
  });
  const [category, setCategory] = useState<string>("all");
  const [actionFilter, setActionFilter] = useState<string>("all");
  const [actorId, setActorId] = useState<string>("");
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");
  const [actors, setActors] = useState<Array<{ id: number; name: string; count: number }>>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (user.roleKey !== "gm") {
      router.replace("/workspace");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ category, limit: "120" });
      if (actionFilter !== "all") qs.set("action", actionFilter);
      if (actorId) qs.set("actorId", actorId);
      if (fromDate) qs.set("from", fromDate);
      if (toDate) qs.set("to", toDate);
      if (search.trim()) qs.set("q", search.trim());
      const res = await fetch(`${API_URL}/api/audit-logs?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error("تعذر تحميل سجل الرقابة والتدقيق");
      const data = await res.json();
      setItems(Array.isArray(data.items) ? data.items : []);
      if (data.stats) setStats(data.stats);
      if (Array.isArray(data.actors)) setActors(data.actors);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [category, actionFilter, actorId, fromDate, toDate, router, search]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <PrintHeader title="سجل الرقابة والتدقيق (Audit Log)" subtitle="تتبع العمليات والتعديلات الحساسة في النظام" />
      <section className="no-print relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-rose-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-rose-500/20 text-rose-300 border border-rose-500/30">
            <span>🕵️</span>
            <span>الإدارة العليا — للمدير العام فقط</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            سجل الرقابة والتدقيق (Audit Log)
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            تتبع كامل لأي تعديل أو حذف في الفواتير أو الأسعار أو المخزون أو الصلاحيات مع المستخدم والوقت والقيمة قبل وبعد.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={items.length === 0}
            onClick={() =>
              exportToExcelCsv(
                `audit-log-${new Date().toISOString().slice(0, 10)}`,
                [
                  "التاريخ والوقت",
                  "التصنيف",
                  "الإجراء",
                  "المستخدم",
                  "الرتبة",
                  "العنصر",
                  "الملخص",
                  "القيمة قبل",
                  "القيمة بعد",
                ],
                items.map((it) => [
                  new Date(it.createdAt).toLocaleString("ar-EG"),
                  CAT_META[it.category]?.label || it.category,
                  it.action,
                  it.actorName || it.actorUsername || "النظام",
                  it.actorRole || "",
                  it.entityLabel || "",
                  it.summary,
                  formatDataPairs(it.beforeData),
                  formatDataPairs(it.afterData),
                ]),
              )
            }
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-black transition disabled:opacity-40"
          >
            📥 تصدير السجل (Excel)
          </button>
          <Link
            href="/management"
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/15 transition"
          >
            ← الإدارة العليا
          </Link>
        </div>
      </section>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      {/* KPIs */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: "إجمالي السجلات", value: stats.total, cls: "text-slate-900 dark:text-white" },
          { label: "عمليات اليوم", value: stats.todayCount, cls: "text-emerald-600 dark:text-emerald-400" },
          { label: "الفواتير", value: stats.invoices, cls: "text-indigo-600 dark:text-indigo-400" },
          { label: "الأسعار", value: stats.prices, cls: "text-amber-600 dark:text-amber-400" },
          { label: "المخزون", value: stats.inventory, cls: "text-cyan-600 dark:text-cyan-400" },
          { label: "الصلاحيات", value: stats.permissions, cls: "text-rose-600 dark:text-rose-400" },
        ].map((k) => (
          <div
            key={k.label}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4"
          >
            <div className="text-xs text-slate-400">{k.label}</div>
            <div className={`text-2xl font-black mt-1 ${k.cls}`}>{k.value}</div>
          </div>
        ))}
      </section>

      {/* Filters */}
      <section className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { k: "all", label: "الكل" },
              { k: "invoices", label: "🧾 الفواتير" },
              { k: "prices", label: "💰 الأسعار" },
              { k: "inventory", label: "🏭 المخزون" },
              { k: "permissions", label: "🛡️ الصلاحيات" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.k}
              type="button"
              onClick={() => setCategory(tab.k)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                category === tab.k
                  ? "bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث باسم الموظف أو العنصر أو التفاصيل..."
            className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs w-56"
          />
          <select
            value={actorId}
            onChange={(e) => setActorId(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold"
          >
            <option value="">كل الموظفين</option>
            {actors.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.count})
              </option>
            ))}
          </select>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold"
          >
            <option value="all">كل الإجراءات</option>
            <option value="create">إنشاء</option>
            <option value="update">تعديل</option>
            <option value="delete">حذف</option>
          </select>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono"
            title="من تاريخ"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono"
            title="إلى تاريخ"
          />
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
          >
            🖨️ طباعة
          </button>
          <button
            type="button"
            onClick={() => {
              setCategory("all");
              setActionFilter("all");
              setActorId("");
              setFromDate("");
              setToDate("");
              setSearch("");
            }}
            className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
          >
            ↺ إعادة ضبط
          </button>
        </div>
      </section>

      {/* Logs Feed */}
      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : items.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-12 text-center text-sm text-slate-500">
          لا توجد سجلات رقابة مطابقة للبحث الحالي.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const meta = CAT_META[item.category] || CAT_META.invoices;
            return (
              <div
                key={item.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${meta.badge}`}>
                      {meta.icon} {meta.label}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      {item.action}
                    </span>
                    {item.entityLabel && (
                      <span className="text-xs font-black text-slate-800 dark:text-slate-100">
                        • {item.entityLabel}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    🕒{" "}
                    {new Date(item.createdAt).toLocaleString("ar-EG", {
                      dateStyle: "medium",
                      timeStyle: "medium",
                    })}
                  </div>
                </div>

                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  {item.summary}
                </div>

                <div className="text-xs text-slate-500 dark:text-slate-400">
                  👤 المستخدم:{" "}
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    {item.actorName || item.actorUsername || "النظام"}
                  </span>{" "}
                  {item.actorRole ? `(${item.actorRole})` : ""}
                </div>

                {(item.beforeData || item.afterData) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/40 text-xs space-y-1">
                      <div className="font-black text-rose-700 dark:text-rose-300">
                        القيمة قبل التعديل
                      </div>
                      <pre className="font-mono text-[11px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-all">
                        {item.beforeData
                          ? JSON.stringify(item.beforeData, null, 2)
                          : "—"}
                      </pre>
                    </div>
                    <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/40 text-xs space-y-1">
                      <div className="font-black text-emerald-700 dark:text-emerald-300">
                        القيمة بعد التعديل
                      </div>
                      <pre className="font-mono text-[11px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-all">
                        {item.afterData
                          ? JSON.stringify(item.afterData, null, 2)
                          : "تم الحذف"}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
