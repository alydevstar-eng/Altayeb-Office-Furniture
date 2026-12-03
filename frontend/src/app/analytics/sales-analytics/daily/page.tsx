"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { AnalyticsNav } from "@/components/AnalyticsNav";
import {
  API_URL,
  clearStoredAuth,
  type Customer,
  type Employee,
  getMediaViewUrl,
  getStoredToken,
} from "@/lib/api";

interface DailyNoteItem {
  id: number;
  customerId: number;
  customerName: string;
  authorName: string;
  authorUsername: string;
  note: string;
  createdAt: string;
}

interface DailyDocItem {
  id: number;
  customerId: number;
  customerName: string;
  docType: string;
  title: string | null;
  url: string;
  createdAt: string;
}

interface DailySummaryResponse {
  date: string;
  dailyAdded: Customer[];
  dailyUpdated: Customer[];
  dailyNotes: DailyNoteItem[];
  dailyDocuments: DailyDocItem[];
}

export default function DailySummaryPage() {
  const router = useRouter();
  const [date, setDate] = useState("");
  const [data, setData] = useState<DailySummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDate(new Date().toISOString().slice(0, 10));
  }, []);

  const loadDaily = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const meRes = await fetch(`${API_URL}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (meRes.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      const me: Employee = await meRes.json();
      if (me.roleKey !== "sales_manager" && me.roleKey !== "gm") {
        router.replace("/workspace");
        return;
      }

      const qs = date ? `?date=${date}` : "";
      const res = await fetch(
        `${API_URL}/api/customers/analytics/summary${qs}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!res.ok) throw new Error("تعذر تحميل الملخص اليومي");
      setData(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ في الاتصال");
    } finally {
      setLoading(false);
    }
  }, [date, router]);

  useEffect(() => {
    void loadDaily();
  }, [loadDaily]);

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            الملخصات والتقارير اليومية
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            متابعة العملاء المضافين والمحدثين والملاحظات والمستندات ليوم محدد
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
            التاريخ:
          </label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-mono"
          />
        </div>
      </div>

      <AnalyticsNav />
      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      {loading || !data ? (
        <div className="bg-white dark:bg-slate-900 p-10 rounded-2xl border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
          جاري تحميل التقرير اليومي...
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Added Today */}
            <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                عملاء مضافون ({data.dailyAdded.length})
              </h2>
              {data.dailyAdded.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  لا يوجد عملاء مضافون في هذا اليوم.
                </p>
              ) : (
                <div className="space-y-2">
                  {data.dailyAdded.map((c) => (
                    <Link
                      key={c.id}
                      href={`/crm/customers/${c.id}`}
                      className="block p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-amber-400 transition"
                    >
                      <div className="flex items-center justify-between text-sm font-bold text-slate-900 dark:text-white">
                        <span>{c.fullName}</span>
                        <span className="text-xs text-amber-600 dark:text-amber-400">
                          {c.status}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        المسؤول: {c.assignedSalesName} • {c.phone}
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            {/* Updated Today */}
            <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                عملاء محدثون ({data.dailyUpdated.length})
              </h2>
              {data.dailyUpdated.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  لا توجد تحديثات في هذا اليوم.
                </p>
              ) : (
                <div className="space-y-2">
                  {data.dailyUpdated.map((c) => (
                    <Link
                      key={c.id}
                      href={`/crm/customers/${c.id}`}
                      className="block p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-amber-400 transition"
                    >
                      <div className="flex items-center justify-between text-sm font-bold text-slate-900 dark:text-white">
                        <span>{c.fullName}</span>
                        <span className="text-xs text-sky-600 dark:text-sky-400">
                          {c.status}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        المسؤول: {c.assignedSalesName} • {new Date(c.updatedAt).toLocaleTimeString("ar-EG")}
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Daily Notes */}
          <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              الملاحظات اليومية على العملاء ({data.dailyNotes.length})
            </h2>
            {data.dailyNotes.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                لا توجد ملاحظات مسجلة في هذا اليوم.
              </p>
            ) : (
              <div className="space-y-2.5">
                {data.dailyNotes.map((n) => (
                  <div
                    key={n.id}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-amber-600 dark:text-amber-400">
                        <Link href={`/crm/customers/${n.customerId}`} className="hover:underline">
                          العميل: {n.customerName}
                        </Link>{" "}
                        • بواسطة: {n.authorName} (@{n.authorUsername})
                      </div>
                      <p className="text-sm text-slate-700 dark:text-slate-200">
                        {n.note}
                      </p>
                    </div>
                    <span className="text-xs text-slate-400 shrink-0">
                      {new Date(n.createdAt).toLocaleTimeString("ar-EG")}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Daily Documents */}
          <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              المستندات المرفوعة في هذا اليوم ({data.dailyDocuments.length})
            </h2>
            {data.dailyDocuments.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                لا توجد مستندات مرفوعة في هذا اليوم.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {data.dailyDocuments.map((d) => (
                  <div
                    key={d.id}
                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {d.docType} — {d.customerName}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {d.title || "بدون وصف"}
                      </div>
                    </div>
                    <a
                      href={getMediaViewUrl(d.url)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-bold text-amber-600 dark:text-amber-400 shrink-0 hover:underline"
                    >
                      عرض ↗
                    </a>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
