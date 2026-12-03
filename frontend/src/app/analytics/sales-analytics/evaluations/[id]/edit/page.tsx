"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FormEvent, Suspense, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { API_URL, clearStoredAuth, getStoredToken } from "@/lib/api";

function EvaluationEditContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();

  const [employeeName, setEmployeeName] = useState("");
  const [rating, setRating] = useState(5);
  const [evalDate, setEvalDate] = useState("");
  const [dailyNote, setDailyNote] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    fetch(`${API_URL}/api/customers/analytics/evaluations/${params.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (res.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.message || "تعذر تحميل التقييم");
        setEmployeeName(data.employeeName);
        setRating(data.rating);
        setEvalDate(data.evalDate);
        setDailyNote(data.dailyNote);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "خطأ غير متوقع");
      })
      .finally(() => setLoading(false));
  }, [params.id, router]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;

    setSaving(true);
    setError(null);
    try {
      const res = await fetch(
        `${API_URL}/api/customers/analytics/evaluations/${params.id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ rating, evalDate, dailyNote }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "فشل تحديث التقييم");
      router.push(`/analytics/sales-analytics/evaluations/${params.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل تحديث التقييم");
    } finally {
      setSaving(false);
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
            تعديل التقييم اليومي
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            الموظف: {employeeName}
          </p>
        </div>
        <Link
          href={`/analytics/sales-analytics/evaluations/${params.id}`}
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold"
        >
          العودة للمعاينة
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
              التقييم بالنجوم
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
              التاريخ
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
            الملاحظة اليومية
          </label>
          <textarea
            rows={4}
            value={dailyNote}
            onChange={(e) => setDailyNote(e.target.value)}
            required
            className="w-full px-4 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm"
          />
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <Link
            href={`/analytics/sales-analytics/evaluations/${params.id}`}
            className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold"
          >
            إلغاء
          </Link>
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition disabled:opacity-50"
          >
            {saving ? "جاري الحفظ..." : "حفظ التعديلات"}
          </button>
        </div>
      </form>
    </main>
  );
}

export default function EvaluationEditPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <EvaluationEditContent />
    </Suspense>
  );
}
