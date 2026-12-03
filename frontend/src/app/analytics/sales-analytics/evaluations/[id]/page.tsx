"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { API_URL, clearStoredAuth, getStoredToken } from "@/lib/api";

interface EvaluationDetail {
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

function EvaluationViewContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [item, setItem] = useState<EvaluationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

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
        setItem(data);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "خطأ غير متوقع");
      })
      .finally(() => setLoading(false));
  }, [params.id, router]);

  async function handleConfirmDelete() {
    const token = getStoredToken();
    if (!token || !item) return;

    setDeleting(true);
    try {
      const res = await fetch(
        `${API_URL}/api/customers/analytics/evaluations/${item.id}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (!res.ok) throw new Error("فشل حذف التقييم");
      router.push("/analytics/sales-analytics/evaluations");
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حذف التقييم");
      setDeleteOpen(false);
    } finally {
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center text-sm text-slate-500">
        جاري التحميل...
      </main>
    );
  }

  if (!item) {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-16 space-y-4">
        <AlertBanner type="error" message={error || "التقييم غير موجود"} />
        <Link
          href="/analytics/sales-analytics/evaluations"
          className="text-sm font-bold text-amber-600 hover:underline"
        >
          ← العودة للتقييمات
        </Link>
      </main>
    );
  }

  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            معاينة التقييم اليومي
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {item.employeeCode ? `${item.employeeCode} • ` : ""}
            {item.employeeName} ({item.employeeRole})
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/analytics/sales-analytics/evaluations"
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold"
          >
            العودة
          </Link>
          <Link
            href={`/analytics/sales-analytics/evaluations/${item.id}/edit`}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
          >
            تعديل
          </Link>
          <button
            onClick={() => setDeleteOpen(true)}
            className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
          >
            حذف
          </button>
        </div>
      </div>

      <section className="bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500">التقييم</div>
            <div className="font-bold text-amber-500 mt-1">
              {"⭐".repeat(item.rating)} ({item.rating}/5)
            </div>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500">التاريخ</div>
            <div className="font-mono font-bold text-slate-900 dark:text-white mt-1">
              {item.evalDate}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500">المقيّم</div>
            <div className="font-semibold text-slate-900 dark:text-white mt-1">
              {item.evaluatorName}
            </div>
          </div>
        </div>

        <div className="p-5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
          <div className="text-xs font-bold text-slate-500">الملاحظة اليومية</div>
          <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
            {item.dailyNote}
          </p>
        </div>
      </section>

      <ConfirmDeleteModal
        open={deleteOpen}
        title="تأكيد حذف التقييم"
        message="هل أنت متأكد من حذف هذا التقييم اليومي؟"
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteOpen(false)}
      />
    </main>
  );
}

export default function EvaluationViewPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <EvaluationViewContent />
    </Suspense>
  );
}
