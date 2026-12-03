"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { PrintHeader } from "@/components/PrintHeader";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  getMediaViewUrl,
  getStoredToken,
} from "@/lib/api";

interface EmployeeInterviewDossier {
  id: number;
  fullName: string;
  phone: string;
  email: string | null;
  targetRoleKey: string | null;
  interviewDate: string | null;
  status: string;
  rating: number | null;
  cvUrl: string | null;
  notes: string | null;
  formId: number | null;
  formTitle: string | null;
  formAnswers: Record<string, unknown> | null;
  interviewFormId?: number | null;
  interviewFormTitle?: string | null;
  interviewFormAnswers?: Record<string, unknown> | null;
  sourceType?: "form" | "manual";
  hasInterview?: boolean;
  createdAt: string;
}

function EmployeeInterviewAnswersContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [interview, setInterview] = useState<EmployeeInterviewDossier | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    Promise.all([
      fetch(`${API_URL}/api/employees/${params.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      fetch(`${API_URL}/api/employees/${params.id}/interview`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
    ])
      .then(async ([empRes, intRes]) => {
        if (empRes.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return;
        }
        if (!empRes.ok) throw new Error("تعذر تحميل بيانات الموظف");
        setEmployee(await empRes.json());
        if (intRes.ok) {
          const d = await intRes.json().catch(() => null);
          if (d && d.id) setInterview(d);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : "خطأ غير متوقع"))
      .finally(() => setLoading(false));
  }, [params.id, router]);

  if (loading) {
    return (
      <main className="max-w-5xl mx-auto px-4 py-8">
        <LoadingSkeleton rows={6} />
      </main>
    );
  }

  if (error || !employee) {
    return (
      <main className="max-w-4xl mx-auto px-4 py-12 space-y-4">
        <AlertBanner type="error" message={error || "الموظف غير موجود"} />
        <Link href="/hr/employees" className="text-sm font-bold text-amber-600">
          ← العودة للموظفين
        </Link>
      </main>
    );
  }

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <PrintHeader
        title={`ملف إجابات الفورم والمقابلة — ${employee.fullName}`}
        subtitle={`${employee.role} • ${employee.department}`}
      />

      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">
            📋 إجابات التقديم والمقابلة: {employee.fullName}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {employee.employeeCode && `${employee.employeeCode} • `}
            {employee.role} • {employee.department}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
          >
            🖨️ طباعة الإجابات
          </button>
          <Link
            href={`/hr/employees/${employee.id}`}
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
          >
            ← ملف الموظف
          </Link>
        </div>
      </div>

      {!interview ? (
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center space-y-3">
          <div className="text-4xl">📋</div>
          <h2 className="text-lg font-black text-slate-900 dark:text-white">
            لا يوجد سجل فورم أو مقابلة مرتبط بهذا الموظف
          </h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            تمت إضافة هذا الموظف مباشرة إلى النظام دون المرور بنموذج تقديم إلكتروني أو سجل مقابلة مسبق.
          </p>
        </section>
      ) : (
        <>
          {/* Source & Interview Status Summary */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/50 p-4">
              <div className="text-xs text-slate-500">مصدر التقديم</div>
              <div className="text-sm font-black text-indigo-700 dark:text-indigo-300 mt-1">
                {interview.formTitle
                  ? `📝 فورم: ${interview.formTitle}`
                  : "✍️ إضافة يدوية في قسم المقابلات"}
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-xs text-slate-500">هل أُجريت مقابلة؟</div>
              <div className="text-sm font-black mt-1">
                {interview.hasInterview
                  ? `✅ نعم (${interview.interviewDate || "تاريخ غير محدد"})`
                  : "⏳ لم تُجرَ مقابلة مسجلة"}
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-xs text-slate-500">تقييم المقابلة</div>
              <div className="text-sm font-black text-amber-500 mt-1">
                {interview.rating
                  ? `${"⭐".repeat(interview.rating)} (${interview.rating}/5)`
                  : "غير مقيم"}
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-xs text-slate-500">تاريخ التقديم</div>
              <div className="text-sm font-mono font-bold mt-1">
                {interview.createdAt?.slice(0, 10) || "—"}
              </div>
            </div>
          </section>

          {/* Interview Notes & CV */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-black text-slate-900 dark:text-white">
                🎤 تفاصيل المقابلة والمستندات
              </h2>
              {interview.cvUrl && (
                <a
                  href={getMediaViewUrl(interview.cvUrl)}
                  target="_blank"
                  rel="noreferrer"
                  className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-black"
                >
                  📎 عرض السيرة الذاتية (CV) ↗
                </a>
              )}
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-1">
              <div className="text-xs font-bold text-slate-400">ملاحظات المقابلة الشخصية</div>
              <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-line">
                {interview.notes || "لا توجد ملاحظات مسجلة."}
              </p>
            </div>
          </section>

          {/* Form Answers */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h2 className="text-base font-black text-slate-900 dark:text-white">
              📝 إجابات الموظف في نموذج التقديم{" "}
              {interview.formTitle ? `(${interview.formTitle})` : ""}
            </h2>

            {!interview.formAnswers || Object.keys(interview.formAnswers).length === 0 ? (
              <p className="text-sm text-slate-500">لا توجد إجابات مسجلة من نموذج التقديم.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {Object.entries(interview.formAnswers).map(([question, answer]) => (
                  <div
                    key={question}
                    className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5"
                  >
                    <div className="text-xs font-bold text-slate-500">{question}</div>
                    <div className="text-sm font-black text-slate-900 dark:text-white">
                      {answer && typeof answer === "object" && "url" in answer ? (
                        <a
                          href={getMediaViewUrl((answer as { url: string }).url)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-bold hover:underline"
                        >
                          📎 {(answer as { name?: string }).name || "عرض الملف المرفق"} ↗
                        </a>
                      ) : Array.isArray(answer) ? (
                        answer.join("، ")
                      ) : (
                        String(answer || "—")
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {interview.interviewFormAnswers &&
            Object.keys(interview.interviewFormAnswers).length > 0 && (
              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
                <h2 className="text-base font-black text-slate-900 dark:text-white">
                  🎤 إجابات وتقييم المُقابِل (نموذج المقابلة){" "}
                  {interview.interviewFormTitle ? `(${interview.interviewFormTitle})` : ""}
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {Object.entries(interview.interviewFormAnswers).map(([question, answer]) => (
                    <div
                      key={question}
                      className="p-4 rounded-2xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 space-y-1.5"
                    >
                      <div className="text-xs font-bold text-slate-500">{question}</div>
                      <div className="text-sm font-black text-slate-900 dark:text-white">
                        {Array.isArray(answer) ? answer.join("، ") : String(answer || "—")}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
        </>
      )}
    </main>
  );
}

export default function EmployeeInterviewAnswersPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-5xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <EmployeeInterviewAnswersContent />
    </Suspense>
  );
}
