"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { type FormEvent, Suspense, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { FileDropzone } from "@/components/FileDropzone";
import { SearchableSelect } from "@/components/SearchableSelect";
import { API_URL, getMediaViewUrl, getStoredEmployee, getStoredToken } from "@/lib/api";

const PIPELINE_STAGES = [
  { key: "جديد", label: "1. تقديم جديد", icon: "📥", cls: "border-slate-300 bg-slate-50 text-slate-700" },
  { key: "مجدول للمقابلة", label: "2. مجدول للمقابلة", icon: "📅", cls: "border-sky-500 bg-sky-50 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300" },
  { key: "تمت المقابلة", label: "3. تمت المقابلة", icon: "🎤", cls: "border-indigo-500 bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300" },
  { key: "مقبول / فرصة تعيين", label: "4. مقبول للتعيين", icon: "⭐", cls: "border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300" },
  { key: "تم التعيين", label: "5. تم التعيين", icon: "✅", cls: "border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300" },
  { key: "مرفوض", label: "مرفوض", icon: "✕", cls: "border-rose-500 bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300" },
];

function EditInterviewContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [targetRoleKey, setTargetRoleKey] = useState("sales");
  const [interviewDate, setInterviewDate] = useState("");
  const [status, setStatus] = useState("جديد");
  const [rating, setRating] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const [existingCvUrl, setExistingCvUrl] = useState<string | null>(null);
  const [formTitle, setFormTitle] = useState<string | null>(null);
  const [formAnswers, setFormAnswers] = useState<Record<string, unknown> | null>(null);
  const [hiredEmployeeId, setHiredEmployeeId] = useState<number | null>(null);
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

    fetch(`${API_URL}/api/hr/interviews/${params.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => {
        if (!r.ok) throw new Error("تعذر تحميل بيانات المتقدم");
        return r.json();
      })
      .then((c) => {
        setFullName(c.fullName || "");
        setPhone(c.phone || "");
        setEmail(c.email || "");
        setTargetRoleKey(c.targetRoleKey || "sales");
        setInterviewDate(c.interviewDate || "");
        setStatus(c.status || "جديد");
        setRating(c.rating ? Number(c.rating) : null);
        setNotes(c.notes || "");
        setExistingCvUrl(c.cvUrl || null);
        setFormTitle(c.formTitle || null);
        setFormAnswers(c.formAnswers || null);
        setHiredEmployeeId(c.hiredEmployeeId || null);
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : "خطأ غير متوقع"),
      )
      .finally(() => setLoading(false));
  }, [params.id, router]);

  async function saveChanges(redirectToHire = false) {
    const token = getStoredToken();
    if (!token) return;

    setSaving(true);
    setError(null);
    try {
      let cvUrl: string | undefined;
      let cvPublicId: string | undefined;
      if (cvFile) {
        const fd = new FormData();
        fd.append("file", cvFile);
        const upRes = await fetch(`${API_URL}/api/media/upload`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: fd,
        });
        if (!upRes.ok) throw new Error("فشل رفع السيرة الذاتية");
        const media = await upRes.json();
        cvUrl = media.url;
        cvPublicId = media.public_id;
      }

      const res = await fetch(`${API_URL}/api/hr/interviews/${params.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fullName,
          phone,
          email,
          targetRoleKey,
          interviewDate,
          status,
          rating,
          notes,
          ...(cvUrl ? { cvUrl, cvPublicId } : {}),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "فشل تحديث البيانات");

      if (redirectToHire) {
        router.push(`/hr/employees/new?interviewId=${params.id}`);
      } else {
        router.push(`/hr/interviews/${params.id}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل التحديث");
    } finally {
      setSaving(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void saveChanges(false);
  }

  if (loading) {
    return (
      <main className="max-w-4xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
        جاري التحميل...
      </main>
    );
  }

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">
            إدارة مراحل وتقييم المقابلة
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {formTitle ? `📝 مقدم عبر فورم: ${formTitle}` : "✍️ سجل متقدم يدوي"}
          </p>
        </div>
        <Link
          href={`/hr/interviews/${params.id}`}
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
        >
          ← العودة للتفاصيل
        </Link>
      </div>

      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Stage & Scheduling Card */}
        <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-slate-900 dark:text-white">
              🎯 المرحلة الحالية في مسار التوظيف
            </h2>
            <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
              {status}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {PIPELINE_STAGES.map((st) => {
              const active = status === st.key;
              return (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => setStatus(st.key)}
                  className={`p-3 rounded-xl border-2 text-right text-xs font-black transition ${
                    active
                      ? `${st.cls} ring-2 ring-amber-400/50`
                      : "border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 hover:border-slate-300"
                  }`}
                >
                  <div>{st.icon} {st.label}</div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                📅 موعد المقابلة الشخصية
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={interviewDate}
                  onChange={(e) => {
                    setInterviewDate(e.target.value);
                    if (e.target.value && status === "جديد") {
                      setStatus("مجدول للمقابلة");
                    }
                  }}
                  className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white font-mono"
                />
                {interviewDate && (
                  <button
                    type="button"
                    onClick={() => setInterviewDate("")}
                    className="px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
                  >
                    مسح
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                ⭐ تقييم المقابلة
              </label>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(rating === star ? null : star)}
                    className={`h-10 w-10 rounded-xl border text-lg transition ${
                      rating !== null && star <= rating
                        ? "bg-amber-500/20 border-amber-500 text-amber-500"
                        : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-300"
                    }`}
                  >
                    ★
                  </button>
                ))}
                <span className="text-xs font-bold text-slate-500 mr-2">
                  {rating ? `${rating}/5` : "غير مقيم"}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Basic Info & Notes */}
        <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <h2 className="text-sm font-black text-slate-900 dark:text-white">
            👤 البيانات الأساسية والملاحظات
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold mb-1">الاسم الكامل *</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">رقم الهاتف *</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">البريد الإلكتروني</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">الوظيفة المطلوبة</label>
              <SearchableSelect
                value={targetRoleKey}
                onChange={setTargetRoleKey}
                options={[
                  { value: "sales", label: "موظف مبيعات" },
                  { value: "sales_manager", label: "مدير المبيعات" },
                  { value: "production", label: "الإنتاج" },
                  { value: "marketing", label: "التسويق" },
                  { value: "marketing_manager", label: "مدير التسويق" },
                  { value: "hr", label: "الموارد البشرية" },
                ]}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold mb-1">ملاحظات المقابلة والقرار</label>
            <textarea
              rows={4}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="اكتب تقييم الأداء في المقابلة ونقاط القوة والملاحظات..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div className="space-y-2">
            {existingCvUrl && (
              <div className="text-xs text-slate-500">
                السيرة الذاتية الحالية:{" "}
                <a
                  href={getMediaViewUrl(existingCvUrl)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-amber-600 font-bold hover:underline"
                >
                  عرض الملف الحالي ↗
                </a>
              </div>
            )}
            <FileDropzone
              label="تحديث السيرة الذاتية CV (اختياري)"
              accept=".pdf,image/*,.doc,.docx"
              file={cvFile}
              onFileChange={setCvFile}
            />
          </div>
        </section>

        {/* Form Answers Reference (if submitted via form) */}
        {formAnswers && Object.keys(formAnswers).length > 0 && (
          <section className="bg-indigo-50/50 dark:bg-indigo-950/20 p-6 rounded-2xl border border-indigo-200 dark:border-indigo-900/50 space-y-3">
            <h2 className="text-sm font-black text-indigo-800 dark:text-indigo-300">
              📋 إجابات المتقدم في استمارة التقديم
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {Object.entries(formAnswers).map(([k, v]) => (
                <div
                  key={k}
                  className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                >
                  <div className="text-[11px] text-slate-500">{k}</div>
                  <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                    {v && typeof v === "object" && "url" in v ? (
                      <a
                        href={getMediaViewUrl((v as { url: string }).url)}
                        target="_blank"
                        rel="noreferrer"
                        className="text-amber-600 hover:underline"
                      >
                        📎 {(v as { name?: string }).name || "عرض الملف"} ↗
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
          </section>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3">
          {!hiredEmployeeId && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void saveChanges(true)}
              className="px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-black shadow-md disabled:opacity-60"
            >
              👤 حفظ وتحويل إلى موظف ↗
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-black shadow-md disabled:opacity-60"
          >
            {saving ? "جاري الحفظ..." : "💾 حفظ التعديلات"}
          </button>
        </div>
      </form>
    </main>
  );
}

export default function EditInterviewPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-4xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <EditInterviewContent />
    </Suspense>
  );
}
