"use client";

import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import {
  InterviewFormBuilder,
  type InterviewFormData,
} from "@/components/InterviewFormBuilder";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { API_URL, clearStoredAuth, getStoredEmployee, getStoredToken } from "@/lib/api";

function EditInterviewFormContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [form, setForm] = useState<InterviewFormData | null>(null);
  const [loading, setLoading] = useState(true);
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

    fetch(`${API_URL}/api/hr/interviews/forms/${params.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (res.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return null;
        }
        if (!res.ok) throw new Error("تعذر تحميل النموذج");
        return res.json();
      })
      .then((d) => {
        if (d) setForm(d);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "خطأ غير متوقع"))
      .finally(() => setLoading(false));
  }, [params.id, router]);

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-6 sm:p-8 shadow-lg border border-slate-800">
        <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
          ✏️ تعديل النموذج
        </span>
        <h1 className="text-2xl sm:text-3xl font-black mt-2">
          {form ? `تعديل: ${form.title}` : "تعديل نموذج التقديم"}
        </h1>
      </section>

      {error && <AlertBanner type="error" message={error} />}
      {loading ? <LoadingSkeleton rows={6} /> : form && <InterviewFormBuilder initial={form} />}
    </main>
  );
}

export default function EditInterviewFormPage() {
  return (
    <Suspense fallback={<main className="p-8 text-center text-sm text-slate-500">جاري التحميل...</main>}>
      <EditInterviewFormContent />
    </Suspense>
  );
}
