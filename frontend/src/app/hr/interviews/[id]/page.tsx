"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { type FormEvent, Suspense, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import {
  API_URL,
  clearStoredAuth,
  getMediaViewUrl,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";

interface CandidateDetail {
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
  formTitle?: string | null;
  formAnswers?: Record<string, unknown> | null;
  interviewFormId?: number | null;
  interviewFormTitle?: string | null;
  interviewFormAnswers?: Record<string, unknown> | null;
  hiredEmployeeId?: number | null;
  hiredEmployeeName?: string | null;
}

interface InterviewEvalForm {
  id: number;
  title: string;
  targetRoleKey: string | null;
  jobLevel: string | null;
  fields: Array<{
    id: string;
    label: string;
    type: string;
    required?: boolean;
    options?: string[];
    placeholder?: string;
  }>;
}

const ROLE_NAMES: Record<string, string> = {
  sales: "موظف مبيعات",
  sales_manager: "مدير المبيعات",
  production: "الإنتاج",
  marketing: "التسويق",
  marketing_manager: "مدير التسويق",
  hr: "الموارد البشرية",
};

function InterviewDetailContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [candidate, setCandidate] = useState<CandidateDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [evalForms, setEvalForms] = useState<InterviewEvalForm[]>([]);
  const [selectedEvalFormId, setSelectedEvalFormId] = useState<string>("");
  const [evalAnswers, setEvalAnswers] = useState<Record<string, string | string[]>>({});
  const [savingEval, setSavingEval] = useState(false);
  const [evalSavedMsg, setEvalSavedMsg] = useState<string | null>(null);

  useEffect(() => {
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

    Promise.all([
      fetch(`${API_URL}/api/hr/interviews/${params.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      fetch(`${API_URL}/api/hr/interviews/forms?formType=interview`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
    ])
      .then(async ([res, formsRes]) => {
        if (res.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return;
        }
        if (!res.ok) throw new Error("تعذر تحميل بيانات المتقدم");
        const json: CandidateDetail = await res.json();
        setCandidate(json);
        if (json.interviewFormId) {
          setSelectedEvalFormId(String(json.interviewFormId));
        }
        if (json.interviewFormAnswers) {
          const pre: Record<string, string | string[]> = {};
          for (const [k, v] of Object.entries(json.interviewFormAnswers)) {
            pre[k] = Array.isArray(v) ? v.map(String) : String(v ?? "");
          }
          setEvalAnswers(pre);
        }
        if (formsRes.ok) {
          const list: InterviewEvalForm[] = await formsRes.json();
          setEvalForms(list);
          if (!json.interviewFormId && list.length > 0) {
            const matched =
              list.find((f) => f.targetRoleKey === json.targetRoleKey) || list[0];
            setSelectedEvalFormId(String(matched.id));
          }
        }
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : "خطأ غير متوقع"),
      )
      .finally(() => setLoading(false));
  }, [params.id, router]);

  async function handleSaveInterviewEval(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token || !candidate || !selectedEvalFormId) return;
    setSavingEval(true);
    setEvalSavedMsg(null);
    setError(null);
    try {
      const formObj = evalForms.find((f) => String(f.id) === selectedEvalFormId);
      const named: Record<string, unknown> = {};
      if (formObj) {
        for (const f of formObj.fields) {
          if (evalAnswers[f.label] !== undefined) {
            named[f.label] = evalAnswers[f.label];
          } else if (evalAnswers[f.id] !== undefined) {
            named[f.label] = evalAnswers[f.id];
          }
        }
      }
      const res = await fetch(`${API_URL}/api/hr/interviews/${candidate.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          interviewFormId: Number(selectedEvalFormId),
          interviewFormAnswers: named,
          status: candidate.status === "جديد" || candidate.status === "مجدول للمقابلة" ? "تمت المقابلة" : candidate.status,
        }),
      });
      if (!res.ok) throw new Error("تعذر حفظ نموذج تقييم المقابلة");
      const updated = await res.json();
      setCandidate(updated);
      setEvalSavedMsg("تم حفظ ملاحظات ونموذج تقييم المقابلة بنجاح");
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ");
    } finally {
      setSavingEval(false);
    }
  }

  async function handleConfirmDelete() {
    const token = getStoredToken();
    if (!token || !candidate) return;
    setDeleting(true);
    try {
      const res = await fetch(`${API_URL}/api/hr/interviews/${candidate.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("فشل حذف سجل المتقدم");
      router.push("/hr/interviews");
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل الحذف");
      setDeleteOpen(false);
    } finally {
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <main className="max-w-4xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
        جاري تحميل بيانات المتقدم...
      </main>
    );
  }

  if (!candidate) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-16 space-y-4">
        <AlertBanner type="error" message={error || "المتقدم غير موجود"} />
        <Link href="/hr/interviews" className="text-sm font-bold text-amber-600">
          ← العودة للمقابلات
        </Link>
      </main>
    );
  }

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            {candidate.fullName}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {candidate.status}
            {candidate.targetRoleKey &&
              ` • ${ROLE_NAMES[candidate.targetRoleKey] || candidate.targetRoleKey}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/hr/interviews"
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
          >
            ← المقابلات
          </Link>
          <Link
            href={`/hr/interviews/${candidate.id}/edit`}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
          >
            تعديل البيانات
          </Link>
          {candidate.hiredEmployeeId ? (
            <Link
              href={`/hr/employees/${candidate.hiredEmployeeId}`}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
            >
              ✅ تم التعيين — ملف الموظف ({candidate.hiredEmployeeName || "عرض"}) ↗
            </Link>
          ) : (
            <Link
              href={`/hr/employees/new?interviewId=${candidate.id}`}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
            >
              👤 تحويل المتقدم إلى موظف ↗
            </Link>
          )}
          <button
            type="button"
            onClick={() => setDeleteOpen(true)}
            className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
          >
            حذف
          </button>
        </div>
      </div>

      <section className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="text-xs font-black text-slate-500 mb-3">
          مسار التوظيف (من التقديم حتى التعيين)
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          {[
            { label: "1. التقديم", sub: candidate.formTitle ? `عبر: ${candidate.formTitle}` : "إضافة يدوية", active: true },
            {
              label: "2. موعد المقابلة",
              sub: candidate.interviewDate || "بانتظار الجدولة",
              active: Boolean(candidate.interviewDate || ["مجدول للمقابلة", "تمت المقابلة", "مقبول / فرصة تعيين", "تم التعيين"].includes(candidate.status)),
            },
            {
              label: "3. التقييم والنتيجة",
              sub: candidate.rating ? `${candidate.rating}/5 نجوم` : candidate.status,
              active: ["تمت المقابلة", "مقبول / فرصة تعيين", "تم التعيين"].includes(candidate.status),
            },
            {
              label: "4. التعيين",
              sub: candidate.hiredEmployeeId ? "موظف معين ✅" : "لم يُعيّن بعد",
              active: Boolean(candidate.hiredEmployeeId || candidate.status === "تم التعيين"),
            },
          ].map((step) => (
            <div
              key={step.label}
              className={`p-3 rounded-xl border ${
                step.active
                  ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200"
                  : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-500"
              }`}
            >
              <div className="font-black">{step.label}</div>
              <div className="text-[11px] mt-0.5 truncate">{step.sub}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-400">رقم الهاتف</div>
            <div className="font-bold text-slate-900 dark:text-white mt-1">
              {candidate.phone}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-400">البريد الإلكتروني</div>
            <div className="font-bold text-slate-900 dark:text-white mt-1">
              {candidate.email || "غير مسجل"}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-400">تاريخ المقابلة</div>
            <div className="font-mono font-bold text-slate-900 dark:text-white mt-1">
              {candidate.interviewDate || "غير محدد"}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-400">التقييم</div>
            <div className="font-bold text-amber-500 mt-1">
              {candidate.rating
                ? `${"⭐".repeat(candidate.rating)} (${candidate.rating}/5)`
                : "غير مقيم"}
            </div>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <span className="text-sm font-bold text-slate-700 dark:text-slate-200">
            السيرة الذاتية (CV)
          </span>
          {candidate.cvUrl ? (
            <a
              href={getMediaViewUrl(candidate.cvUrl)}
              target="_blank"
              rel="noreferrer"
              className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold"
            >
              عرض / تحميل الـ CV ↗
            </a>
          ) : (
            <span className="text-xs text-slate-400">غير مرفقة</span>
          )}
        </div>

        {candidate.notes && (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
            <div className="text-xs font-bold text-slate-400">
              ملاحظات المقابلة
            </div>
            <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-line">
              {candidate.notes}
            </p>
          </div>
        )}

        {candidate.formAnswers && Object.keys(candidate.formAnswers).length > 0 && (
          <div className="p-4 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-900/50 space-y-3">
            <div className="text-xs font-black text-indigo-700 dark:text-indigo-300">
              📋 إجابات استمارة التقديم {candidate.formTitle ? `(${candidate.formTitle})` : ""}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {Object.entries(candidate.formAnswers).map(([k, v]) => (
                <div
                  key={k}
                  className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1"
                >
                  <div className="text-[11px] font-bold text-slate-500">{k}</div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    {v && typeof v === "object" && "url" in v ? (
                      <a
                        href={getMediaViewUrl((v as { url: string }).url)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-bold hover:underline"
                      >
                        📎 {(v as { name?: string }).name || "عرض الملف المرفق"} ↗
                      </a>
                    ) : Array.isArray(v) ? (
                      v.join("، ")
                    ) : (
                      String(v || "—")
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* HR Interviewer Custom Evaluation Form */}
      <section className="bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-black text-slate-900 dark:text-white">
              🎤 نموذج تقييم المقابلة (يملأه المُقابِل أثناء/بعد المقابلة)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              اختر نموذج المقابلة المناسب لتصنيف الوظيفة وسجّل تقييمك وملاحظاتك على المتقدم.
            </p>
          </div>
          <Link
            href="/hr/interviews/forms/new"
            className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            + إنشاء نموذج مقابلة جديد
          </Link>
        </div>

        {evalSavedMsg && (
          <AlertBanner type="success" message={evalSavedMsg} onDismiss={() => setEvalSavedMsg(null)} />
        )}

        {evalForms.length === 0 ? (
          <p className="text-xs text-slate-500">
            لا توجد نماذج مقابلات داخلية بعد. أنشئ نموذجاً من نوع &quot;تقييم مقابلة (HR)&quot; من قسم نماذج التقديم.
          </p>
        ) : (
          <form onSubmit={handleSaveInterviewEval} className="space-y-4">
            <div>
              <label className="block text-xs font-bold mb-1">اختر نموذج المقابلة</label>
              <select
                value={selectedEvalFormId}
                onChange={(e) => setSelectedEvalFormId(e.target.value)}
                className="w-full sm:w-96 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-bold"
              >
                {evalForms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.title}
                  </option>
                ))}
              </select>
            </div>

            {(() => {
              const activeForm = evalForms.find((f) => String(f.id) === selectedEvalFormId);
              if (!activeForm) return null;
              return (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {activeForm.fields.map((f) => {
                    const currentVal = evalAnswers[f.label] ?? evalAnswers[f.id] ?? "";
                    return (
                      <div
                        key={f.id}
                        className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5"
                      >
                        <label className="block text-xs font-bold">
                          {f.label} {f.required && <span className="text-rose-500">*</span>}
                        </label>
                        {f.type === "textarea" ? (
                          <textarea
                            rows={2}
                            value={typeof currentVal === "string" ? currentVal : ""}
                            onChange={(e) =>
                              setEvalAnswers((p) => ({ ...p, [f.label]: e.target.value }))
                            }
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                          />
                        ) : f.type === "select" || f.type === "radio" ? (
                          <select
                            value={typeof currentVal === "string" ? currentVal : ""}
                            onChange={(e) =>
                              setEvalAnswers((p) => ({ ...p, [f.label]: e.target.value }))
                            }
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                          >
                            <option value="">-- اختر --</option>
                            {(f.options || []).map((o) => (
                              <option key={o} value={o}>
                                {o}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"}
                            value={typeof currentVal === "string" ? currentVal : ""}
                            onChange={(e) =>
                              setEvalAnswers((p) => ({ ...p, [f.label]: e.target.value }))
                            }
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })()}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingEval}
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black disabled:opacity-60"
              >
                {savingEval ? "جاري الحفظ..." : "💾 حفظ نموذج تقييم المقابلة"}
              </button>
            </div>
          </form>
        )}
      </section>

      <ConfirmDeleteModal
        open={deleteOpen}
        title="تأكيد حذف المتقدم"
        message={`هل أنت متأكد من حذف سجل "${candidate.fullName}"؟`}
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteOpen(false)}
      />
    </main>
  );
}

export default function InterviewDetailPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-4xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <InterviewDetailContent />
    </Suspense>
  );
}
