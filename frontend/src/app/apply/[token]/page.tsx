"use client";

import { useParams } from "next/navigation";
import { FormEvent, Suspense, useEffect, useState } from "react";
import { API_URL } from "@/lib/api";

interface FormFieldDef {
  id: string;
  label: string;
  type:
    | "text"
    | "textarea"
    | "number"
    | "date"
    | "select"
    | "radio"
    | "checkbox"
    | "file";
  required: boolean;
  placeholder?: string;
  options?: string[];
  fileAccept?: "all" | "images" | "pdf";
}

interface PublicFormPayload {
  id: number;
  publicToken: string;
  title: string;
  description: string | null;
  targetRoleKey: string | null;
  themeColor?: string;
  submitLabel?: string;
  allowCvUpload?: boolean;
  fields: FormFieldDef[];
}

const THEME_STYLES: Record<
  string,
  { border: string; btn: string; badge: string; activeOpt: string }
> = {
  indigo: {
    border: "border-t-indigo-600",
    btn: "bg-indigo-600 hover:bg-indigo-500 text-white",
    badge: "text-indigo-600 dark:text-indigo-400",
    activeOpt: "border-indigo-600 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300",
  },
  amber: {
    border: "border-t-amber-500",
    btn: "bg-amber-500 hover:bg-amber-400 text-slate-950",
    badge: "text-amber-600 dark:text-amber-400",
    activeOpt: "border-amber-500 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300",
  },
  emerald: {
    border: "border-t-emerald-600",
    btn: "bg-emerald-600 hover:bg-emerald-500 text-white",
    badge: "text-emerald-600 dark:text-emerald-400",
    activeOpt: "border-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300",
  },
  sky: {
    border: "border-t-sky-600",
    btn: "bg-sky-600 hover:bg-sky-500 text-white",
    badge: "text-sky-600 dark:text-sky-400",
    activeOpt: "border-sky-600 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300",
  },
  rose: {
    border: "border-t-rose-600",
    btn: "bg-rose-600 hover:bg-rose-500 text-white",
    badge: "text-rose-600 dark:text-rose-400",
    activeOpt: "border-rose-600 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300",
  },
};

function PublicApplyFormContent() {
  const params = useParams<{ token: string }>();
  const [form, setForm] = useState<PublicFormPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [cvFile, setCvFile] = useState<{ url: string; publicId: string; name: string } | null>(
    null,
  );
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [answers, setAnswers] = useState<
    Record<string, string | string[] | { url: string; publicId: string; name: string }>
  >({});
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    fetch(`${API_URL}/api/public/interview-forms/${params.token}`)
      .then(async (res) => {
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.message || "نموذج التقديم غير متاح");
        return d;
      })
      .then((d) => setForm(d))
      .catch((err) => setError(err instanceof Error ? err.message : "تعذر تحميل النموذج"))
      .finally(() => setLoading(false));
  }, [params.token]);

  async function uploadPublicFile(file: File): Promise<{ url: string; publicId: string; name: string }> {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`${API_URL}/api/public/interview-forms/${params.token}/upload`, {
      method: "POST",
      body: fd,
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.message || "فشل رفع الملف");
    return { url: d.url, publicId: d.public_id, name: file.name };
  }

  function toggleCheckbox(fieldId: string, option: string) {
    setAnswers((prev) => {
      const cur = Array.isArray(prev[fieldId]) ? (prev[fieldId] as string[]) : [];
      const exists = cur.includes(option);
      return {
        ...prev,
        [fieldId]: exists ? cur.filter((x) => x !== option) : [...cur, option],
      };
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    setError(null);

    for (const f of form.fields) {
      if (!f.required) continue;
      const val = answers[f.id];
      const empty =
        val === undefined ||
        val === null ||
        (typeof val === "string" && !val.trim()) ||
        (Array.isArray(val) && val.length === 0);
      if (empty) {
        setError(`يرجى الإجابة على السؤال الإلزامي: "${f.label}"`);
        return;
      }
    }

    setSubmitting(true);
    try {
      const namedAnswers: Record<string, unknown> = {};
      for (const f of form.fields) {
        if (answers[f.id] !== undefined) {
          namedAnswers[f.label] = answers[f.id];
        }
      }

      const res = await fetch(`${API_URL}/api/public/interview-forms/${params.token}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          phone,
          email: email || undefined,
          cvUrl: cvFile?.url,
          cvPublicId: cvFile?.publicId,
          answers: namedAnswers,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || "تعذر إرسال الطلب");
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "حدث خطأ أثناء الإرسال");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-100 dark:bg-slate-950 flex items-center justify-center p-6">
        <p className="text-sm text-slate-500">جاري تحميل استمارة التقديم...</p>
      </main>
    );
  }

  if (!form) {
    return (
      <main className="min-h-screen bg-slate-100 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3 shadow-lg">
          <div className="text-4xl">🚫</div>
          <h1 className="text-lg font-black text-slate-900 dark:text-white">
            النموذج غير متاح
          </h1>
          <p className="text-xs text-slate-500">{error || "تم إغلاق هذا النموذج أو الرابط غير صحيح."}</p>
        </div>
      </main>
    );
  }

  if (submitted) {
    return (
      <main className="min-h-screen bg-slate-100 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-lg w-full rounded-3xl bg-white dark:bg-slate-900 border-t-8 border-t-emerald-500 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4 shadow-xl">
          <div className="w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-3xl mx-auto">
            ✓
          </div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">
            تم استلام طلبك بنجاح!
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            شكراً لتقديمك في <strong>شركة الطيب للأثاث المكتبي</strong>. سيقوم فريق الموارد البشرية بمراجعة بياناتك والتواصل معك قريباً لتحديد موعد المقابلة الشخصية.
          </p>
        </div>
      </main>
    );
  }

  const theme = THEME_STYLES[form.themeColor || "indigo"] || THEME_STYLES.indigo;

  return (
    <main className="min-h-screen bg-slate-100 dark:bg-slate-950 py-8 px-4 sm:px-6">
      <div className="max-w-2xl mx-auto space-y-5">
        <section
          className={`rounded-3xl bg-white dark:bg-slate-900 border-t-8 ${theme.border} border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm space-y-3`}
        >
          <div className="flex items-center gap-3">
            <img
              src="/logo.png"
              alt="شركة الطيب للأثاث المكتبي"
              className="h-12 w-12 rounded-2xl object-contain bg-white border border-slate-200 p-1 shrink-0"
            />
            <div>
              <div className={`text-xs font-bold ${theme.badge}`}>
                شركة الطيب للأثاث المكتبي — بوابة التوظيف
              </div>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
                {form.title}
              </h1>
            </div>
          </div>
          {form.description && (
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed pt-1">
              {form.description}
            </p>
          )}
          <div className="text-[11px] text-rose-500 font-bold">* تشير إلى سؤال إلزامي</div>
        </section>

        {error && (
          <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 p-4 text-xs font-bold text-rose-700 dark:text-rose-300">
            ⚠️ {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs">
            <div>
              <label className="block text-sm font-bold mb-1.5">
                الاسم الكامل <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="اكتب اسمك الثلاثي أو الرباعي"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold mb-1.5">
                  رقم الهاتف / واتساب <span className="text-rose-500">*</span>
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="01xxxxxxxxx"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-bold mb-1.5">البريد الإلكتروني</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="example@email.com"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            {form.allowCvUpload && (
              <div>
                <label className="block text-sm font-bold mb-1.5">
                  السيرة الذاتية (CV) — اختياري
                </label>
                <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-4 cursor-pointer hover:border-indigo-400 transition">
                  <input
                    type="file"
                    accept=".pdf,image/*,.doc,.docx"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setUploadingKey("cv");
                      setError(null);
                      try {
                        setCvFile(await uploadPublicFile(f));
                      } catch (err) {
                        setError(err instanceof Error ? err.message : "فشل رفع الملف");
                      } finally {
                        setUploadingKey(null);
                      }
                    }}
                  />
                  {uploadingKey === "cv" ? (
                    <span className="text-xs font-bold text-indigo-600">جاري رفع السيرة الذاتية...</span>
                  ) : cvFile ? (
                    <span className="text-xs font-bold text-emerald-600">
                      ✅ تم رفع الملف: {cvFile.name}
                    </span>
                  ) : (
                    <span className="text-xs text-slate-500">
                      📎 اضغط لاختيار ملف السيرة الذاتية (PDF أو صورة)
                    </span>
                  )}
                </label>
              </div>
            )}
          </div>

          {form.fields.map((f) => (
            <div
              key={f.id}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-xs"
            >
              <label className="block text-sm font-bold text-slate-900 dark:text-white">
                {f.label} {f.required && <span className="text-rose-500">*</span>}
              </label>

              {f.type === "text" && (
                <input
                  type="text"
                  required={f.required}
                  value={(answers[f.id] as string) || ""}
                  onChange={(e) => setAnswers((p) => ({ ...p, [f.id]: e.target.value }))}
                  placeholder={f.placeholder || "إجابتك"}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              )}

              {f.type === "number" && (
                <input
                  type="number"
                  required={f.required}
                  value={(answers[f.id] as string) || ""}
                  onChange={(e) => setAnswers((p) => ({ ...p, [f.id]: e.target.value }))}
                  placeholder={f.placeholder || "أدخل رقماً"}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              )}

              {f.type === "date" && (
                <input
                  type="date"
                  required={f.required}
                  value={(answers[f.id] as string) || ""}
                  onChange={(e) => setAnswers((p) => ({ ...p, [f.id]: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              )}

              {f.type === "textarea" && (
                <textarea
                  rows={3}
                  required={f.required}
                  value={(answers[f.id] as string) || ""}
                  onChange={(e) => setAnswers((p) => ({ ...p, [f.id]: e.target.value }))}
                  placeholder={f.placeholder || "اكتب إجابتك بالتفصيل..."}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              )}

              {f.type === "select" && (
                <select
                  required={f.required}
                  value={(answers[f.id] as string) || ""}
                  onChange={(e) => setAnswers((p) => ({ ...p, [f.id]: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                >
                  <option value="">-- اختر إجابة --</option>
                  {(f.options || []).map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              )}

              {f.type === "radio" && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {(f.options || []).map((opt) => {
                    const active = answers[f.id] === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setAnswers((p) => ({ ...p, [f.id]: opt }))}
                        className={`px-4 py-2.5 rounded-xl border text-xs font-bold transition ${
                          active
                            ? theme.activeOpt
                            : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                        }`}
                      >
                        {active ? "● " : "○ "}
                        {opt}
                      </button>
                    );
                  })}
                </div>
              )}

              {f.type === "checkbox" && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {(f.options || []).map((opt) => {
                    const checked =
                      Array.isArray(answers[f.id]) && (answers[f.id] as string[]).includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => toggleCheckbox(f.id, opt)}
                        className={`px-4 py-2.5 rounded-xl border text-xs font-bold transition ${
                          checked
                            ? theme.activeOpt
                            : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                        }`}
                      >
                        {checked ? "☑ " : "☐ "}
                        {opt}
                      </button>
                    );
                  })}
                </div>
              )}

              {f.type === "file" && (
                <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-4 cursor-pointer hover:border-indigo-400 transition">
                  <input
                    type="file"
                    accept={
                      f.fileAccept === "images"
                        ? "image/*"
                        : f.fileAccept === "pdf"
                          ? ".pdf"
                          : "*"
                    }
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setUploadingKey(f.id);
                      setError(null);
                      try {
                        const uploaded = await uploadPublicFile(file);
                        setAnswers((p) => ({ ...p, [f.id]: uploaded }));
                      } catch (err) {
                        setError(err instanceof Error ? err.message : "فشل رفع الملف");
                      } finally {
                        setUploadingKey(null);
                      }
                    }}
                  />
                  {uploadingKey === f.id ? (
                    <span className="text-xs font-bold text-indigo-600">جاري رفع الملف...</span>
                  ) : answers[f.id] && typeof answers[f.id] === "object" && "name" in (answers[f.id] as object) ? (
                    <span className="text-xs font-bold text-emerald-600">
                      ✅ تم رفع الملف: {(answers[f.id] as { name: string }).name}
                    </span>
                  ) : (
                    <span className="text-xs text-slate-500">
                      📎 اضغط لرفع الملف ({f.fileAccept === "images" ? "صور فقط" : f.fileAccept === "pdf" ? "PDF فقط" : "أي ملف"})
                    </span>
                  )}
                </label>
              )}
            </div>
          ))}

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={submitting || Boolean(uploadingKey)}
              className={`w-full sm:w-auto px-8 py-3.5 rounded-2xl text-sm font-black shadow-lg disabled:opacity-60 transition ${theme.btn}`}
            >
              {submitting ? "جاري إرسال الطلب..." : form.submitLabel || "🚀 إرسال طلب التوظيف"}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}

export default function PublicApplyFormPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen flex items-center justify-center p-6 text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <PublicApplyFormContent />
    </Suspense>
  );
}
