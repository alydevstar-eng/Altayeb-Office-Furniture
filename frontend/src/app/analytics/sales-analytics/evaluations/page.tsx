"use client";

import Link from "next/link";
import { SearchableSelect } from "@/components/SearchableSelect";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { AnalyticsNav } from "@/components/AnalyticsNav";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  getStoredToken,
} from "@/lib/api";

interface EvaluationItem {
  id: number;
  employeeId: number;
  employeeCode: string | null;
  employeeName: string;
  employeeRole: string;
  evaluatorName: string;
  evalDate: string;
  rating: number;
  dailyNote: string;
}

interface AverageRow {
  employeeId: number;
  employeeCode: string | null;
  fullName: string;
  role: string;
  evalCount: number;
  avgRating: number | null;
}

export default function DailyEvaluationsPage() {
  const router = useRouter();
  const [evaluations, setEvaluations] = useState<EvaluationItem[]>([]);
  const [averages, setAverages] = useState<AverageRow[]>([]);
  const [filterEmpId, setFilterEmpId] = useState("");
  const [filterDate, setFilterDate] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EvaluationItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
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

      const qs = new URLSearchParams();
      if (filterEmpId) qs.set("employeeId", filterEmpId);
      if (filterDate) qs.set("date", filterDate);

      const res = await fetch(
        `${API_URL}/api/customers/analytics/evaluations?${qs.toString()}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!res.ok) throw new Error("تعذر تحميل التقييمات");
      const data = await res.json();
      setEvaluations(data.evaluations || []);
      setAverages(data.averages || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ في الاتصال");
    } finally {
      setLoading(false);
    }
  }, [filterDate, filterEmpId, router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleConfirmDelete() {
    const token = getStoredToken();
    if (!token || !deleteTarget) return;

    setDeleting(true);
    try {
      const res = await fetch(
        `${API_URL}/api/customers/analytics/evaluations/${deleteTarget.id}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (!res.ok) throw new Error("فشل حذف التقييم");
      setDeleteTarget(null);
      setSuccess("تم حذف التقييم بنجاح");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حذف التقييم");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            التقييمات والملاحظات اليومية
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            متابعة تقييمات موظفي المبيعات ومعاينة وتعديل الملاحظات اليومية
          </p>
        </div>
        <Link
          href="/analytics/sales-analytics/evaluations/new"
          className="px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-amber-500 hover:bg-slate-800 dark:hover:bg-amber-400 text-white dark:text-slate-950 text-xs font-bold transition"
        >
          ➕ إضافة تقييم يومي
        </Link>
      </div>

      <AnalyticsNav />
      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />
      <AlertBanner type="success" message={success} onDismiss={() => setSuccess(null)} />

      {/* Average Ratings */}
      {averages.length > 0 && (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {averages.map((a) => (
            <div
              key={a.employeeId}
              className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-sm text-slate-900 dark:text-white truncate">
                  {a.fullName}
                </span>
                <span className="font-mono text-[11px] text-amber-600 dark:text-amber-400 font-bold">
                  {a.employeeCode || ""}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>التقييمات: {a.evalCount}</span>
                <span className="font-bold text-amber-500">
                  {a.avgRating ? `⭐ ${a.avgRating} / 5` : "بدون تقييم"}
                </span>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Evaluations List */}
      <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            سجل التقييمات ({evaluations.length})
          </h2>
          <div className="flex flex-wrap gap-2">
            <SearchableSelect
              value={filterEmpId}
              onChange={setFilterEmpId}
              allowClear
              placeholder="كل الموظفين"
              searchPlaceholder="🔍 ابحث باسم الموظف..."
              className="min-w-[180px]"
              options={[
                { value: "", label: "كل الموظفين" },
                ...averages.map((a) => ({
                  value: String(a.employeeId),
                  label: a.fullName,
                })),
              ]}
            />
            <input
              type="date"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
            />
          </div>
        </div>

        {loading ? (
          <LoadingSkeleton rows={3} />
        ) : evaluations.length === 0 ? (
          <p className="text-center text-sm text-slate-500 dark:text-slate-400 py-8">
            لا توجد تقييمات مسجلة.
          </p>
        ) : (
          <div className="space-y-3">
            {evaluations.map((ev) => (
              <div
                key={ev.id}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {ev.employeeCode ? `${ev.employeeCode} • ` : ""}
                      {ev.employeeName}
                    </span>
                    <span className="text-amber-500 font-bold">
                      {"⭐".repeat(ev.rating)} ({ev.rating}/5)
                    </span>
                    <span className="text-slate-400 font-mono">
                      • {ev.evalDate}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-200">
                    {ev.dailyNote}
                  </p>
                  <div className="text-[11px] text-slate-400">
                    بواسطة: {ev.evaluatorName}
                  </div>
                </div>
                <div className="flex items-center gap-3 self-end sm:self-center whitespace-nowrap">
                  <Link
                    href={`/analytics/sales-analytics/evaluations/${ev.id}`}
                    className="text-xs text-sky-600 dark:text-sky-400 font-bold hover:underline"
                  >
                    معاينة
                  </Link>
                  <Link
                    href={`/analytics/sales-analytics/evaluations/${ev.id}/edit`}
                    className="text-xs text-amber-600 dark:text-amber-400 font-bold hover:underline"
                  >
                    تعديل
                  </Link>
                  <button
                    onClick={() => setDeleteTarget(ev)}
                    className="text-xs text-red-600 dark:text-red-400 font-bold hover:underline"
                  >
                    حذف
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <ConfirmDeleteModal
        open={deleteTarget !== null}
        title="تأكيد حذف التقييم"
        message="هل أنت متأكد من حذف هذا التقييم اليومي؟"
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </main>
  );
}
