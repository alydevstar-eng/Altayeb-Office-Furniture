"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { SearchableSelect } from "@/components/SearchableSelect";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  getStoredToken,
} from "@/lib/api";

interface SalesRep {
  id: number;
  fullName: string;
  username: string;
  role: string;
}

function NewEvaluationContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialEmpId = searchParams.get("employeeId") || "";

  const [reps, setReps] = useState<SalesRep[]>([]);
  const [employeeId, setEmployeeId] = useState(initialEmpId);
  const [rating, setRating] = useState(5);
  const [evalDate, setEvalDate] = useState("");
  const [dailyNote, setDailyNote] = useState("");

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setEvalDate(new Date().toISOString().slice(0, 10));
  }, []);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    async function load() {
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

        const repsRes = await fetch(`${API_URL}/api/customers/sales-reps`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (repsRes.ok) {
          const list: SalesRep[] = await repsRes.json();
          setReps(list);
          if (!initialEmpId && list[0]) {
            setEmployeeId(String(list[0].id));
          }
        }
      } finally {
        setLoading(false);
      }
    }

    void load();
  }, [initialEmpId, router]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token || !employeeId) return;

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/customers/analytics/evaluations`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          employeeId: Number(employeeId),
          rating,
          dailyNote,
          evalDate,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "فشل حفظ التقييم");
      router.push(`/analytics/sales-analytics/evaluations/${data.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حفظ التقييم");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center text-sm text-slate-500">
        جاري التحميل...
      </main>
    );
  }

  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            إضافة تقييم يومي وملاحظة
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            تقييم أداء موظف المبيعات بالنجوم وإضافة ملاحظة يومية تظهر في ملفه الشخصي
          </p>
        </div>
        <Link
          href="/analytics/sales-analytics/evaluations"
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold"
        >
          العودة للتقييمات
        </Link>
      </div>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              الموظف *
            </label>
            <SearchableSelect
              value={employeeId}
              onChange={setEmployeeId}
              required
              placeholder="— اختر الموظف —"
              searchPlaceholder="🔍 ابحث باسم الموظف..."
              options={reps.map((r) => ({
                value: String(r.id),
                label: `${r.fullName} — ${r.role}`,
                sublabel: `@${r.username}`,
              }))}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              التاريخ *
            </label>
            <input
              type="date"
              value={evalDate}
              onChange={(e) => setEvalDate(e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm font-mono"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            التقييم بالنجوم *
          </label>
          <select
            value={rating}
            onChange={(e) => setRating(Number(e.target.value))}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm"
          >
            <option value={5}>⭐⭐⭐⭐⭐ (5 - ممتاز)</option>
            <option value={4}>⭐⭐⭐⭐ (4 - جيد جداً)</option>
            <option value={3}>⭐⭐⭐ (3 - جيد)</option>
            <option value={2}>⭐⭐ (2 - مقبول)</option>
            <option value={1}>⭐ (1 - يحتاج تحسين)</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            الملاحظة اليومية *
          </label>
          <textarea
            rows={4}
            value={dailyNote}
            onChange={(e) => setDailyNote(e.target.value)}
            placeholder="اكتب تفاصيل التقييم اليومي وملاحظات الأداء..."
            required
            className="w-full px-4 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm"
          />
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <Link
            href="/analytics/sales-analytics/evaluations"
            className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold"
          >
            إلغاء
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-2.5 rounded-xl bg-slate-900 dark:bg-amber-500 hover:bg-slate-800 dark:hover:bg-amber-400 text-white dark:text-slate-950 text-xs font-bold transition disabled:opacity-50"
          >
            {submitting ? "جاري الحفظ..." : "حفظ التقييم"}
          </button>
        </div>
      </form>
    </main>
  );
}

export default function NewEvaluationPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <NewEvaluationContent />
    </Suspense>
  );
}
