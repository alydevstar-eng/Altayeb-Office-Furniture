"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FormEvent, Suspense, useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import {
  API_URL,
  clearStoredAuth,
  getMediaViewUrl,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";

interface SubmissionRow {
  id: number;
  fullName: string;
  phone: string;
  email: string | null;
  status: string;
  rating: number | null;
  interviewDate: string | null;
  cvUrl: string | null;
  notes: string | null;
  formAnswers: Record<string, unknown> | null;
  hiredEmployeeId: number | null;
  createdAt: string;
}

interface AnalyticsResponse {
  form: {
    id: number;
    publicToken: string;
    title: string;
    description: string | null;
    targetRoleKey: string | null;
    isActive: boolean;
    fields: Array<{ id: string; label: string; type: string }>;
  };
  totalSubmissions: number;
  statusBreakdown: Record<string, number>;
  fieldStats: Record<string, Record<string, number>>;
  submissions: SubmissionRow[];
}

function renderAnswerValue(val: unknown) {
  if (val && typeof val === "object" && "url" in val) {
    const fileObj = val as { url: string; name?: string };
    return (
      <a
        href={getMediaViewUrl(fileObj.url)}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold text-xs hover:underline"
      >
        📎 {fileObj.name || "عرض الملف المرفق"} ↗
      </a>
    );
  }
  if (Array.isArray(val)) return val.join("، ");
  if (val === undefined || val === null || val === "") return "—";
  return String(val);
}

function FormAnalyticsContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [previewSub, setPreviewSub] = useState<SubmissionRow | null>(null);
  const [scheduleSub, setScheduleSub] = useState<SubmissionRow | null>(null);
  const [schedDate, setSchedDate] = useState("");
  const [schedNotes, setSchedNotes] = useState("");
  const [savingSched, setSavingSched] = useState(false);

  const load = useCallback(async () => {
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
      const res = await fetch(`${API_URL}/api/hr/interviews/forms/${params.id}/analytics`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error("تعذر تحميل تحليلات النموذج");
      setData(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [params.id, router]);

  useEffect(() => {
    setSchedDate(new Date().toISOString().slice(0, 10));
    void load();
  }, [load]);

  async function handleScheduleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!scheduleSub) return;
    const token = getStoredToken();
    if (!token) return;
    setSavingSched(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/hr/interviews/${scheduleSub.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          status: "مجدول للمقابلة",
          interviewDate: schedDate || undefined,
          notes: schedNotes.trim() || scheduleSub.notes || undefined,
        }),
      });
      if (!res.ok) throw new Error("تعذر جدولة المقابلة");
      setScheduleSub(null);
      setSchedNotes("");
      setSuccess(`تم تحويل "${scheduleSub.fullName}" إلى موعد مقابلة بنجاح`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ");
    } finally {
      setSavingSched(false);
    }
  }

  if (loading) {
    return (
      <main className="max-w-7xl mx-auto px-4 py-8">
        <LoadingSkeleton rows={8} />
      </main>
    );
  }

  if (!data) {
    return (
      <main className="max-w-4xl mx-auto px-4 py-12 space-y-4">
        <AlertBanner type="error" message={error || "النموذج غير موجود"} />
        <Link href="/hr/interviews/forms" className="text-sm font-bold text-indigo-600">
          ← العودة لنماذج التقديم
        </Link>
      </main>
    );
  }

  const { form, totalSubmissions, statusBreakdown, fieldStats, submissions } = data;
  const interviewedCount =
    (statusBreakdown["مجدول للمقابلة"] || 0) +
    (statusBreakdown["تمت المقابلة"] || 0) +
    (statusBreakdown["مقبول / فرصة تعيين"] || 0) +
    (statusBreakdown["تم التعيين"] || 0);
  const hiredCount = statusBreakdown["تم التعيين"] || 0;
  const conversionRate =
    totalSubmissions > 0 ? Math.round((interviewedCount / totalSubmissions) * 100) : 0;

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
              📊 تحليلات واستجابات النموذج
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                form.isActive ? "bg-emerald-500/20 text-emerald-300" : "bg-slate-700 text-slate-300"
              }`}
            >
              {form.isActive ? "مفعّل" : "متوقف"}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black">{form.title}</h1>
          {form.description && <p className="text-xs sm:text-sm text-slate-300">{form.description}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              const url = `${window.location.origin}/apply/${form.publicToken}`;
              void navigator.clipboard?.writeText(url);
              setCopied(true);
              setTimeout(() => setCopied(false), 2500);
            }}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
          >
            {copied ? "✅ تم نسخ الرابط" : "🔗 نسخ رابط النموذج"}
          </button>
          <a
            href={`/apply/${form.publicToken}`}
            target="_blank"
            rel="noreferrer"
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/15"
          >
            معاينة النموذج ↗
          </a>
          <Link
            href={`/hr/interviews/forms/${form.id}/edit`}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black"
          >
            ✏️ تعديل الأسئلة
          </Link>
          <Link
            href="/hr/interviews/forms"
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/15"
          >
            ← النماذج
          </Link>
        </div>
      </section>

      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {success && <AlertBanner type="success" message={success} onDismiss={() => setSuccess(null)} />}

      {/* KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">إجمالي الاستجابات</div>
          <div className="text-2xl font-black mt-1">{totalSubmissions}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">محولين للمقابلات</div>
          <div className="text-2xl font-black text-sky-600 dark:text-sky-400 mt-1">
            {interviewedCount}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">نسبة التحويل للمقابلة</div>
          <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
            {conversionRate}%
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-xs text-slate-500">تم تعيينهم</div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            {hiredCount}
          </div>
        </div>
      </section>

      {/* Choice Field Analytics */}
      {Object.keys(fieldStats).length > 0 && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <h2 className="text-base font-black text-slate-900 dark:text-white">
            📈 تحليل إجابات الأسئلة الاختيارية
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {Object.entries(fieldStats).map(([question, counts]) => {
              const totalQ = Object.values(counts).reduce((a, b) => a + b, 0) || 1;
              return (
                <div
                  key={question}
                  className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5"
                >
                  <div className="text-xs font-black text-slate-800 dark:text-slate-100">
                    {question}
                  </div>
                  {Object.keys(counts).length === 0 ? (
                    <div className="text-xs text-slate-400">لا توجد إجابات بعد</div>
                  ) : (
                    Object.entries(counts).map(([opt, cnt]) => {
                      const pct = Math.round((cnt / totalQ) * 100);
                      return (
                        <div key={opt} className="space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span className="font-bold">{opt}</span>
                            <span className="text-slate-500">
                              {cnt} ({pct}%)
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-indigo-600 rounded-full"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Submissions Table */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-black text-slate-900 dark:text-white">
            📥 المتقدمون عبر هذا النموذج ({submissions.length})
          </h2>
          <Link href="/hr/interviews" className="text-xs font-bold text-indigo-600 hover:underline">
            عرض كل المقابلات ↗
          </Link>
        </div>

        {submissions.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">
            لم يتم إرسال أي طلبات عبر هذا النموذج بعد.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2.5 px-2">المتقدم</th>
                  <th className="py-2.5 px-2">الهاتف</th>
                  <th className="py-2.5 px-2">المرحلة الحالية</th>
                  <th className="py-2.5 px-2">موعد المقابلة</th>
                  <th className="py-2.5 px-2">تاريخ التقديم</th>
                  <th className="py-2.5 px-2">إجراءات المسار</th>
                </tr>
              </thead>
              <tbody>
                {submissions.map((sub) => (
                  <tr key={sub.id} className="border-b border-slate-100 dark:border-slate-800/60">
                    <td className="py-2.5 px-2 font-black text-slate-900 dark:text-white">
                      {sub.fullName}
                    </td>
                    <td className="py-2.5 px-2 font-mono" dir="ltr">
                      {sub.phone}
                    </td>
                    <td className="py-2.5 px-2">
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800">
                        {sub.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 font-mono">
                      {sub.interviewDate || "لم يُحدد"}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-slate-500">
                      {sub.createdAt?.slice(0, 10)}
                    </td>
                    <td className="py-2.5 px-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewSub(sub)}
                          className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-bold"
                        >
                          👁️ الإجابات
                        </button>
                        {sub.status === "جديد" && (
                          <button
                            type="button"
                            onClick={() => {
                              setScheduleSub(sub);
                              setSchedNotes("");
                            }}
                            className="px-2.5 py-1 rounded-lg bg-sky-600 text-white font-bold"
                          >
                            📅 تحديد مقابلة
                          </button>
                        )}
                        <Link
                          href={`/hr/interviews/${sub.id}`}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold"
                        >
                          ملف المتقدم ↗
                        </Link>
                        {!sub.hiredEmployeeId ? (
                          <Link
                            href={`/hr/employees/new?interviewId=${sub.id}`}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold"
                          >
                            👤 تعيين
                          </Link>
                        ) : (
                          <Link
                            href={`/hr/employees/${sub.hiredEmployeeId}`}
                            className="px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold"
                          >
                            ✅ موظف
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Preview Answers Modal */}
      {previewSub && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-lg font-black">{previewSub.fullName}</h3>
                <p className="text-xs text-slate-500">
                  {previewSub.phone} {previewSub.email ? `• ${previewSub.email}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewSub(null)}
                className="px-3 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
              >
                إغلاق ✕
              </button>
            </div>

            {previewSub.cvUrl && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex items-center justify-between">
                <span className="text-xs font-bold">السيرة الذاتية / المرفق الرئيسي</span>
                <a
                  href={getMediaViewUrl(previewSub.cvUrl)}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-black"
                >
                  فتح المرفق ↗
                </a>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {previewSub.formAnswers &&
                Object.entries(previewSub.formAnswers).map(([k, v]) => (
                  <div
                    key={k}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1"
                  >
                    <div className="text-[11px] font-bold text-slate-500">{k}</div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {renderAnswerValue(v)}
                    </div>
                  </div>
                ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              {previewSub.status === "جديد" && (
                <button
                  type="button"
                  onClick={() => {
                    const target = previewSub;
                    setPreviewSub(null);
                    setScheduleSub(target);
                  }}
                  className="px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-black"
                >
                  📅 تحويل إلى موعد مقابلة
                </button>
              )}
              <Link
                href={`/hr/interviews/${previewSub.id}`}
                className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-black"
              >
                فتح ملف المتقدم الكامل ↗
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Schedule Interview Modal */}
      {scheduleSub && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleScheduleSubmit}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black">📅 تحديد موعد مقابلة</h3>
              <button type="button" onClick={() => setScheduleSub(null)} className="text-slate-400">
                ✕
              </button>
            </div>
            <div className="text-xs text-slate-500">
              المتقدم: <strong className="text-slate-900 dark:text-white">{scheduleSub.fullName}</strong>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">تاريخ المقابلة *</label>
              <input
                type="date"
                required
                value={schedDate}
                onChange={(e) => setSchedDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">ملاحظات الجدولة</label>
              <textarea
                rows={3}
                value={schedNotes}
                onChange={(e) => setSchedNotes(e.target.value)}
                placeholder="مثال: مقابلة الساعة 2 ظهراً في الفرع الرئيسي..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setScheduleSub(null)}
                className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingSched}
                className="px-5 py-2 rounded-xl bg-sky-600 text-white text-xs font-black disabled:opacity-60"
              >
                {savingSched ? "جاري الحفظ..." : "تأكيد موعد المقابلة"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}

export default function FormAnalyticsPage() {
  return (
    <Suspense fallback={<main className="p-8 text-center text-sm text-slate-500">جاري التحميل...</main>}>
      <FormAnalyticsContent />
    </Suspense>
  );
}
