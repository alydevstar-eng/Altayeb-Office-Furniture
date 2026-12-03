"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { API_URL, clearStoredAuth, getStoredEmployee, getStoredToken } from "@/lib/api";

interface InterviewFormItem {
  id: number;
  publicToken: string;
  title: string;
  description: string | null;
  targetRoleKey: string | null;
  jobLevel?: string | null;
  formType?: "application" | "interview";
  isActive: boolean;
  fields: Array<{ id: string; label: string; type: string }>;
  submissionsCount: number;
  interviewedCount: number;
  hiredCount: number;
}

const JOB_LEVEL_LABELS: Record<string, string> = {
  junior: "مبتدئ (Junior)",
  mid: "متوسط (Mid)",
  senior: "خبير (Senior)",
  lead: "قائد فريق (Lead)",
  manager: "مدير (Manager)",
};

const ROLE_LABELS: Record<string, string> = {
  sales: "موظف مبيعات",
  sales_manager: "مدير المبيعات",
  production: "الإنتاج",
  marketing: "التسويق",
  marketing_manager: "مدير التسويق",
  hr: "الموارد البشرية",
};

export default function InterviewFormsDashboardPage() {
  const router = useRouter();
  const [forms, setForms] = useState<InterviewFormItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [typeFilter, setTypeFilter] = useState<"" | "application" | "interview">("");
  const [deleteTarget, setDeleteTarget] = useState<InterviewFormItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadForms = useCallback(async () => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (user.roleKey !== "hr" && user.roleKey !== "gm") {
      router.replace("/workspace");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/hr/interviews/forms`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error("تعذر تحميل نماذج التقديم");
      setForms(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadForms();
  }, [loadForms]);

  async function toggleFormActive(form: InterviewFormItem) {
    const token = getStoredToken();
    if (!token) return;
    const res = await fetch(`${API_URL}/api/hr/interviews/forms/${form.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ isActive: !form.isActive }),
    });
    if (res.ok) await loadForms();
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    const token = getStoredToken();
    if (!token) return;
    setDeleting(true);
    try {
      const res = await fetch(`${API_URL}/api/hr/interviews/forms/${deleteTarget.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("تعذر حذف النموذج");
      setDeleteTarget(null);
      setSuccess("تم حذف النموذج بنجاح");
      await loadForms();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل الحذف");
    } finally {
      setDeleting(false);
    }
  }

  const totalSubmissions = forms.reduce((s, f) => s + f.submissionsCount, 0);
  const totalInterviewed = forms.reduce((s, f) => s + f.interviewedCount, 0);
  const totalHired = forms.reduce((s, f) => s + f.hiredCount, 0);

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
            📝 مركز نماذج التوظيف والتحليلات
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">نماذج استقطاب المتقدمين</h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
            أنشئ نماذج تقديم احترافية، تابع الإجابات والملفات المرفوعة، وحوّل المتقدمين مباشرة إلى مواعيد مقابلات ثم تعيين رسمي.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href="/hr/interviews"
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/15"
          >
            ← مسار المقابلات والتعيين
          </Link>
          <Link
            href="/hr/interviews/forms/new"
            className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black shadow-md"
          >
            ➕ إنشاء نموذج جديد
          </Link>
        </div>
      </section>

      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {success && <AlertBanner type="success" message={success} onDismiss={() => setSuccess(null)} />}

      {!loading && (
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
            <div className="text-xs text-slate-500">إجمالي النماذج</div>
            <div className="text-2xl font-black mt-1">{forms.length}</div>
          </div>
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
            <div className="text-xs text-slate-500">إجمالي المتقدمين عبر النماذج</div>
            <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
              {totalSubmissions}
            </div>
          </div>
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
            <div className="text-xs text-slate-500">تم تحويلهم لمقابلات</div>
            <div className="text-2xl font-black text-sky-600 dark:text-sky-400 mt-1">
              {totalInterviewed}
            </div>
          </div>
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
            <div className="text-xs text-slate-500">تم تعيينهم</div>
            <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
              {totalHired}
            </div>
          </div>
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        {[
          { key: "" as const, label: `الكل (${forms.length})` },
          {
            key: "application" as const,
            label: `📝 نماذج التقديم (${forms.filter((f) => f.formType !== "interview").length})`,
          },
          {
            key: "interview" as const,
            label: `🎤 نماذج تقييم المقابلات (${forms.filter((f) => f.formType === "interview").length})`,
          },
        ].map((tab) => (
          <button
            key={tab.key || "all"}
            type="button"
            onClick={() => setTypeFilter(tab.key)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              typeFilter === tab.key
                ? "bg-indigo-600 text-white"
                : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : forms.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-12 text-center space-y-3">
          <div className="text-4xl">📝</div>
          <h3 className="text-lg font-black">لا توجد نماذج تقديم بعد</h3>
          <Link
            href="/hr/interviews/forms/new"
            className="inline-block px-5 py-2.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-black"
          >
            ➕ إنشاء نموذج جديد
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {forms
            .filter((f) => !typeFilter || (f.formType || "application") === typeFilter)
            .map((form) => (
            <div
              key={form.id}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    {form.title}
                  </h3>
                  {form.description && (
                    <p className="text-xs text-slate-500 mt-1 line-clamp-2">{form.description}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void toggleFormActive(form)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                    form.isActive
                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                  }`}
                >
                  {form.isActive ? "مفعّل" : "متوقف"}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-2">
                  <div className="text-[10px] text-slate-500">المتقدمون</div>
                  <div className="font-black text-indigo-600">{form.submissionsCount}</div>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-2">
                  <div className="text-[10px] text-slate-500">المقابلات</div>
                  <div className="font-black text-sky-600">{form.interviewedCount}</div>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-2">
                  <div className="text-[10px] text-slate-500">التعيين</div>
                  <div className="font-black text-emerald-600">{form.hiredCount}</div>
                </div>
              </div>

              <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded-full font-bold ${
                    form.formType === "interview"
                      ? "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
                      : "bg-indigo-100 text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300"
                  }`}
                >
                  {form.formType === "interview" ? "🎤 نموذج مقابلة (HR)" : "📝 نموذج تقديم"}
                </span>
                <span>📋 {form.fields.length} سؤال</span>
                {form.targetRoleKey &&
                  ` • ${ROLE_LABELS[form.targetRoleKey] || form.targetRoleKey}`}
                {form.jobLevel &&
                  ` • ${JOB_LEVEL_LABELS[form.jobLevel] || form.jobLevel}`}
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                <Link
                  href={`/hr/interviews/forms/${form.id}`}
                  className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
                >
                  📊 الإجابات والتحليلات
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    const url = `${window.location.origin}/apply/${form.publicToken}`;
                    void navigator.clipboard?.writeText(url);
                    setCopiedId(form.id);
                    setTimeout(() => setCopiedId(null), 2500);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 text-xs font-bold"
                >
                  {copiedId === form.id ? "✅ تم النسخ" : "🔗 نسخ الرابط"}
                </button>
                <a
                  href={`/apply/${form.publicToken}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
                >
                  معاينة ↗
                </a>
                <Link
                  href={`/hr/interviews/forms/${form.id}/edit`}
                  className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-xs font-bold"
                >
                  ✏️ تعديل
                </Link>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(form)}
                  className="px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 text-xs font-bold"
                >
                  🗑️ حذف
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="تأكيد حذف النموذج"
        message={`هل أنت متأكد من حذف نموذج "${deleteTarget?.title || ""}"؟`}
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </main>
  );
}
