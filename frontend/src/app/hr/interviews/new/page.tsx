"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { FileDropzone } from "@/components/FileDropzone";
import { SearchableSelect } from "@/components/SearchableSelect";
import { API_URL, getStoredEmployee, getStoredToken } from "@/lib/api";

export default function NewHrInterviewPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [targetRoleKey, setTargetRoleKey] = useState("sales");
  const [interviewDate, setInterviewDate] = useState("");
  const [status, setStatus] = useState("جديد");
  const [rating, setRating] = useState("");
  const [notes, setNotes] = useState("");
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const user = getStoredEmployee();
    if (!user) {
      router.replace("/login");
      return;
    }
    if (user.roleKey !== "hr" && user.roleKey !== "gm") {
      router.replace("/workspace");
    }
  }, [router]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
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

      const res = await fetch(`${API_URL}/api/hr/interviews`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fullName,
          phone,
          email,
          targetRoleKey,
          interviewDate: interviewDate || undefined,
          status,
          rating: rating ? Number(rating) : null,
          cvUrl,
          cvPublicId,
          notes,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "فشل حفظ المتقدم");
      router.push(`/hr/interviews/${data.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حفظ المتقدم");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            إضافة متقدم / مقابلة جديدة
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            حفظ السيرة الذاتية (CV) وموعد المقابلة والملاحظات لفرص التعيين
          </p>
        </div>
        <Link
          href="/hr/interviews"
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
        >
          ← العودة
        </Link>
      </div>

      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}

      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              اسم المتقدم *
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              رقم الهاتف *
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              البريد الإلكتروني
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              الوظيفة المتقدم لها
            </label>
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
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              تاريخ المقابلة
            </label>
            <input
              type="date"
              value={interviewDate}
              onChange={(e) => setInterviewDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              الحالة
            </label>
            <SearchableSelect
              value={status}
              onChange={setStatus}
              options={[
                { value: "جديد", label: "جديد" },
                { value: "مجدول للمقابلة", label: "مجدول للمقابلة" },
                { value: "تمت المقابلة", label: "تمت المقابلة" },
                { value: "مقبول / فرصة تعيين", label: "مقبول / فرصة تعيين" },
                { value: "مرفوض", label: "مرفوض" },
                { value: "تم التعيين", label: "تم التعيين" },
              ]}
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            تقييم المقابلة (اختياري 1-5)
          </label>
          <SearchableSelect
            value={rating}
            onChange={setRating}
            allowClear
            placeholder="بدون تقييم"
            options={[
              { value: "5", label: "⭐⭐⭐⭐⭐ (5 - ممتاز)" },
              { value: "4", label: "⭐⭐⭐⭐ (4 - جيد جداً)" },
              { value: "3", label: "⭐⭐⭐ (3 - جيد)" },
              { value: "2", label: "⭐⭐ (2 - مقبول)" },
              { value: "1", label: "⭐ (1 - ضعيف)" },
            ]}
          />
        </div>

        <FileDropzone
          label="السيرة الذاتية (CV)"
          hint="اسحب ملف الـ CV (PDF أو صورة) هنا"
          accept=".pdf,.doc,.docx,image/*"
          file={cvFile}
          onFileChange={setCvFile}
          compact
        />

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            ملاحظات المقابلة والخبرات
          </label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={4}
            placeholder="انطباع المقابلة، الخبرات، الراتب المتوقع، ملاحظات التعيين..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-sm transition"
        >
          {saving ? "جاري الحفظ..." : "حفظ بيانات المتقدم"}
        </button>
      </form>
    </main>
  );
}
