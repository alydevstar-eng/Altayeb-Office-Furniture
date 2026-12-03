"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { API_URL, getStoredToken } from "@/lib/api";

export interface FormFieldDef {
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

export interface InterviewFormData {
  id?: number;
  publicToken?: string;
  title: string;
  description: string | null;
  targetRoleKey: string | null;
  jobLevel?: string | null;
  formType?: "application" | "interview";
  isActive: boolean;
  themeColor: string;
  submitLabel: string;
  allowCvUpload: boolean;
  fields: FormFieldDef[];
}

const FIELD_TYPES: {
  value: FormFieldDef["type"];
  label: string;
  icon: string;
}[] = [
  { value: "text", label: "نص قصير", icon: "✏️" },
  { value: "textarea", label: "فقرة طويلة", icon: "📝" },
  { value: "number", label: "رقم", icon: "🔢" },
  { value: "date", label: "تاريخ", icon: "📅" },
  { value: "radio", label: "اختيار واحد (أزرار)", icon: "🔘" },
  { value: "checkbox", label: "اختيارات متعددة", icon: "☑️" },
  { value: "select", label: "قائمة منسدلة", icon: "▾" },
  { value: "file", label: "رفع ملف / صورة / CV", icon: "📎" },
];

const THEME_COLORS: {
  key: string;
  label: string;
  swatch: string;
  border: string;
  btn: string;
}[] = [
  { key: "indigo", label: "نيلي احترافي", swatch: "bg-indigo-600", border: "border-t-indigo-600", btn: "bg-indigo-600" },
  { key: "amber", label: "ذهبي الطيب", swatch: "bg-amber-500", border: "border-t-amber-500", btn: "bg-amber-500 text-slate-950" },
  { key: "emerald", label: "أخضر زمردي", swatch: "bg-emerald-600", border: "border-t-emerald-600", btn: "bg-emerald-600" },
  { key: "sky", label: "أزرق سماوي", swatch: "bg-sky-600", border: "border-t-sky-600", btn: "bg-sky-600" },
  { key: "rose", label: "وردي عصري", swatch: "bg-rose-600", border: "border-t-rose-600", btn: "bg-rose-600" },
];

const ROLE_OPTIONS = [
  { value: "", label: "غير محدد / عام" },
  { value: "sales", label: "موظف مبيعات (Sales)" },
  { value: "sales_manager", label: "مدير المبيعات" },
  { value: "production", label: "الإنتاج" },
  { value: "marketing", label: "التسويق" },
  { value: "marketing_manager", label: "مدير التسويق" },
  { value: "hr", label: "الموارد البشرية" },
];

const JOB_LEVEL_OPTIONS = [
  { value: "", label: "كل المستويات" },
  { value: "junior", label: "مبتدئ / حديث التخرج (Junior)" },
  { value: "mid", label: "متوسط الخبرة (Mid-Level)" },
  { value: "senior", label: "خبير / أول (Senior)" },
  { value: "lead", label: "قائد فريق / مشرف (Lead)" },
  { value: "manager", label: "مدير (Manager)" },
];

function makeFieldId() {
  return `q_${Math.random().toString(36).slice(2, 9)}`;
}

export function InterviewFormBuilder({
  initial,
}: {
  initial?: InterviewFormData;
}) {
  const router = useRouter();
  const isEdit = Boolean(initial?.id);

  const [title, setTitle] = useState(
    initial?.title ?? "استمارة التقديم لوظيفة في شركة الطيب",
  );
  const [description, setDescription] = useState(
    initial?.description ??
      "يرجى ملء البيانات التالية بدقة وإرفاق المستندات المطلوبة، وسيتم مراجعتها لتحديد موعد المقابلة الشخصية.",
  );
  const [targetRoleKey, setTargetRoleKey] = useState(initial?.targetRoleKey ?? "");
  const [jobLevel, setJobLevel] = useState(initial?.jobLevel ?? "");
  const [formType, setFormType] = useState<"application" | "interview">(
    initial?.formType ?? "application",
  );
  const [isActive, setIsActive] = useState(initial?.isActive ?? true);
  const [themeColor, setThemeColor] = useState(initial?.themeColor ?? "indigo");
  const [submitLabel, setSubmitLabel] = useState(
    initial?.submitLabel ?? "🚀 إرسال طلب التوظيف",
  );
  const [allowCvUpload, setAllowCvUpload] = useState(
    initial?.allowCvUpload ?? true,
  );
  const [fields, setFields] = useState<FormFieldDef[]>(
    initial?.fields && initial.fields.length > 0
      ? initial.fields
      : [
          {
            id: makeFieldId(),
            label: "سنوات الخبرة في المجال",
            type: "number",
            required: true,
            placeholder: "مثال: 3",
          },
          {
            id: makeFieldId(),
            label: "المؤهل الدراسي والتخصص",
            type: "text",
            required: true,
            placeholder: "مثال: بكالوريوس تجارة",
          },
          {
            id: makeFieldId(),
            label: "صورة البطاقة الشخصية (اختياري)",
            type: "file",
            required: false,
            fileAccept: "images",
          },
        ],
  );

  const [previewMode, setPreviewMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeTheme =
    THEME_COLORS.find((t) => t.key === themeColor) || THEME_COLORS[0];

  function addField(type: FormFieldDef["type"]) {
    setFields((prev) => [
      ...prev,
      {
        id: makeFieldId(),
        label:
          type === "file"
            ? "إرفاق ملف / صورة (مثل السيرة الذاتية أو البطاقة)"
            : "",
        type,
        required: false,
        placeholder: "",
        fileAccept: type === "file" ? "all" : undefined,
        options:
          type === "select" || type === "radio" || type === "checkbox"
            ? ["خيار 1", "خيار 2"]
            : undefined,
      },
    ]);
  }

  function updateField(idx: number, patch: Partial<FormFieldDef>) {
    setFields((prev) => prev.map((f, i) => (i === idx ? { ...f, ...patch } : f)));
  }

  function duplicateField(idx: number) {
    setFields((prev) => {
      const target = prev[idx];
      const copy: FormFieldDef = {
        ...target,
        id: makeFieldId(),
        options: target.options ? [...target.options] : undefined,
      };
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
  }

  function moveField(idx: number, dir: -1 | 1) {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= fields.length) return;
    setFields((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  }

  function removeField(idx: number) {
    setFields((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    if (!title.trim()) {
      setError("عنوان النموذج مطلوب");
      return;
    }
    const cleanFields = fields
      .filter((f) => f.label.trim())
      .map((f) => ({
        ...f,
        label: f.label.trim(),
        options:
          f.type === "select" || f.type === "radio" || f.type === "checkbox"
            ? (f.options || []).map((o) => o.trim()).filter(Boolean)
            : undefined,
      }));

    setSaving(true);
    setError(null);
    try {
      const url = isEdit
        ? `${API_URL}/api/hr/interviews/forms/${initial!.id}`
        : `${API_URL}/api/hr/interviews/forms`;
      const res = await fetch(url, {
        method: isEdit ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || null,
          targetRoleKey: targetRoleKey || null,
          jobLevel: jobLevel || null,
          formType,
          isActive,
          themeColor,
          submitLabel: submitLabel.trim() || "إرسال طلب التوظيف",
          allowCvUpload,
          fields: cleanFields,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || "تعذر حفظ النموذج");
      router.push(`/hr/interviews/forms/${d.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPreviewMode(false)}
            className={`px-4 py-2 rounded-xl text-xs font-black transition ${
              !previewMode
                ? "bg-indigo-600 text-white shadow-sm"
                : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
            }`}
          >
            🛠️ وضع التصميم والتعديل
          </button>
          <button
            type="button"
            onClick={() => setPreviewMode(true)}
            className={`px-4 py-2 rounded-xl text-xs font-black transition ${
              previewMode
                ? "bg-indigo-600 text-white shadow-sm"
                : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
            }`}
          >
            👁️ معاينة حية لشكل الفورم
          </button>
        </div>

        <Link
          href="/hr/interviews/forms"
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
        >
          ← العودة لنماذج التقديم
        </Link>
      </div>

      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}

      {previewMode ? (
        <div className="max-w-2xl mx-auto space-y-4">
          <div
            className={`rounded-3xl bg-white dark:bg-slate-900 border-t-8 ${activeTheme.border} border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm space-y-2`}
          >
            <h2 className="text-xl font-black text-slate-900 dark:text-white">{title || "عنوان النموذج"}</h2>
            {description && <p className="text-xs text-slate-500">{description}</p>}
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <div className="text-xs font-bold text-slate-700 dark:text-slate-200">الاسم الكامل *</div>
            <div className="h-10 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800" />
            <div className="grid grid-cols-2 gap-3">
              <div className="h-10 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800" />
              <div className="h-10 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800" />
            </div>
            {allowCvUpload && (
              <div className="p-4 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
                📎 خانة إرفاق السيرة الذاتية (CV) مفعّلة تلقائياً
              </div>
            )}
          </div>

          {fields.map((f) => (
            <div
              key={f.id}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-2.5"
            >
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                {f.label || "سؤال بدون عنوان"} {f.required && <span className="text-rose-500">*</span>}
              </div>
              {f.type === "file" ? (
                <div className="p-4 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
                  📎 اضغط لرفع ملف ({f.fileAccept === "images" ? "صور" : f.fileAccept === "pdf" ? "PDF" : "أي ملف"})
                </div>
              ) : f.type === "radio" || f.type === "checkbox" ? (
                <div className="flex flex-wrap gap-2">
                  {(f.options || []).map((opt) => (
                    <span
                      key={opt}
                      className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
                    >
                      {f.type === "radio" ? "○" : "☐"} {opt}
                    </span>
                  ))}
                </div>
              ) : (
                <div className="h-10 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 flex items-center text-xs text-slate-400">
                  {f.placeholder || "مساحة الإجابة"}
                </div>
              )}
            </div>
          ))}

          <div className="flex justify-end">
            <span className={`px-6 py-3 rounded-2xl text-white text-xs font-black ${activeTheme.btn}`}>
              {submitLabel || "إرسال طلب التوظيف"}
            </span>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Main Form Editor */}
          <div className="lg:col-span-8 space-y-5">
            <div
              className={`rounded-3xl bg-white dark:bg-slate-900 border-t-8 ${activeTheme.border} border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-xs`}
            >
              <div>
                <label className="block text-xs font-bold mb-1">عنوان النموذج *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-base font-black"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">وصف وتعليمات للمتقدم</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm"
                />
              </div>
            </div>

            {/* Dynamic Fields */}
            <div className="space-y-4">
              {fields.map((f, idx) => (
                <div
                  key={f.id}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-xs font-black">
                      سؤال #{idx + 1}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => moveField(idx, -1)}
                        disabled={idx === 0}
                        className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs disabled:opacity-40"
                        title="تحريك لأعلى"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        onClick={() => moveField(idx, 1)}
                        disabled={idx === fields.length - 1}
                        className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs disabled:opacity-40"
                        title="تحريك لأسفل"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={() => duplicateField(idx)}
                        className="px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 text-xs font-bold"
                        title="تكرار السؤال"
                      >
                        ⧉ تكرار
                      </button>
                      <button
                        type="button"
                        onClick={() => removeField(idx)}
                        className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 text-xs font-bold"
                      >
                        🗑️ حذف
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    <div className="md:col-span-6">
                      <label className="block text-[11px] font-bold mb-1">نص السؤال *</label>
                      <input
                        type="text"
                        required
                        value={f.label}
                        onChange={(e) => updateField(idx, { label: e.target.value })}
                        placeholder="اكتب السؤال هنا..."
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-bold"
                      />
                    </div>
                    <div className="md:col-span-4">
                      <label className="block text-[11px] font-bold mb-1">نوع الإجابة</label>
                      <select
                        value={f.type}
                        onChange={(e) => {
                          const nextType = e.target.value as FormFieldDef["type"];
                          updateField(idx, {
                            type: nextType,
                            fileAccept: nextType === "file" ? "all" : undefined,
                            options:
                              nextType === "select" || nextType === "radio" || nextType === "checkbox"
                                ? f.options && f.options.length > 0
                                  ? f.options
                                  : ["خيار 1", "خيار 2"]
                                : undefined,
                          });
                        }}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                      >
                        {FIELD_TYPES.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.icon} {t.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-2 flex items-end pb-2">
                      <label className="inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={f.required}
                          onChange={(e) => updateField(idx, { required: e.target.checked })}
                        />
                        <span>إلزامي</span>
                      </label>
                    </div>
                  </div>

                  {f.type === "file" && (
                    <div>
                      <label className="block text-[11px] font-bold mb-1">نوع الملفات المسموح بها</label>
                      <select
                        value={f.fileAccept || "all"}
                        onChange={(e) =>
                          updateField(idx, {
                            fileAccept: e.target.value as "all" | "images" | "pdf",
                          })
                        }
                        className="w-full sm:w-64 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
                      >
                        <option value="all">جميع الملفات (PDF / صور / مستندات)</option>
                        <option value="images">صور فقط (صورة شخصية / بطاقة)</option>
                        <option value="pdf">ملفات PDF فقط (سيرة ذاتية)</option>
                      </select>
                    </div>
                  )}

                  {(f.type === "select" || f.type === "radio" || f.type === "checkbox") && (
                    <div>
                      <label className="block text-[11px] font-bold mb-1">
                        الخيارات (خيار في كل سطر)
                      </label>
                      <textarea
                        rows={3}
                        value={(f.options || []).join("\n")}
                        onChange={(e) =>
                          updateField(idx, { options: e.target.value.split("\n") })
                        }
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                      />
                    </div>
                  )}

                  {(f.type === "text" || f.type === "number" || f.type === "textarea") && (
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        نص توضيحي داخل الحقل (اختياري)
                      </label>
                      <input
                        type="text"
                        value={f.placeholder || ""}
                        onChange={(e) => updateField(idx, { placeholder: e.target.value })}
                        placeholder="مثال: اكتب إجابتك هنا..."
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Quick Add Field Buttons */}
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-dashed border-slate-300 dark:border-slate-700 p-4 space-y-2.5">
              <div className="text-xs font-black text-slate-600 dark:text-slate-300">
                ➕ إضافة سؤال أو حقل جديد:
              </div>
              <div className="flex flex-wrap gap-2">
                {FIELD_TYPES.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => addField(t.value)}
                    className="px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 text-xs font-bold transition shadow-2xs"
                  >
                    {t.icon} {t.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Settings Sidebar */}
          <aside className="lg:col-span-4 space-y-4 lg:sticky lg:top-20">
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs">
              <h3 className="text-sm font-black text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2">
                ⚙️ إعدادات المظهر والتحكم
              </h3>

              <div>
                <label className="block text-xs font-bold mb-1.5">لون النموذج والأزرار</label>
                <div className="flex flex-wrap gap-2">
                  {THEME_COLORS.map((c) => (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => setThemeColor(c.key)}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold ${
                        themeColor === c.key
                          ? "border-slate-900 dark:border-white bg-slate-100 dark:bg-slate-800"
                          : "border-slate-200 dark:border-slate-800"
                      }`}
                    >
                      <span className={`w-3.5 h-3.5 rounded-full ${c.swatch}`} />
                      <span>{c.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1.5">نوع النموذج *</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFormType("application")}
                    className={`py-2 px-2.5 rounded-xl border text-[11px] font-bold transition ${
                      formType === "application"
                        ? "bg-indigo-600 text-white border-indigo-600"
                        : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                    }`}
                  >
                    📝 تقديم متقدمين
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormType("interview")}
                    className={`py-2 px-2.5 rounded-xl border text-[11px] font-bold transition ${
                      formType === "interview"
                        ? "bg-amber-500 text-slate-950 border-amber-500"
                        : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                    }`}
                  >
                    🎤 تقييم مقابلة (HR)
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">الوظيفة المستهدفة</label>
                <select
                  value={targetRoleKey}
                  onChange={(e) => setTargetRoleKey(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  {ROLE_OPTIONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">المستوى الوظيفي</label>
                <select
                  value={jobLevel}
                  onChange={(e) => setJobLevel(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  {JOB_LEVEL_OPTIONS.map((l) => (
                    <option key={l.value} value={l.value}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">نص زر الإرسال</label>
                <input
                  type="text"
                  value={submitLabel}
                  onChange={(e) => setSubmitLabel(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-bold"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowCvUpload}
                  onChange={(e) => setAllowCvUpload(e.target.checked)}
                />
                <span>تفعيل خانة رفع السيرة الذاتية (CV) أساسية</span>
              </label>

              <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                />
                <span>النموذج مفعّل ويستقبل طلبات حالياً</span>
              </label>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-black shadow-md disabled:opacity-60"
              >
                {saving
                  ? "جاري الحفظ..."
                  : isEdit
                    ? "💾 حفظ التعديلات"
                    : "✅ إنشاء ونشر النموذج"}
              </button>
            </div>
          </aside>
        </form>
      )}
    </div>
  );
}
