"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { InterviewFormBuilder } from "@/components/InterviewFormBuilder";
import { getStoredEmployee, getStoredToken } from "@/lib/api";

export default function NewInterviewFormPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);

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
    setReady(true);
  }, [router]);

  if (!ready) {
    return (
      <main className="max-w-6xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
        جاري التحقق من الصلاحيات...
      </main>
    );
  }

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-6 sm:p-8 shadow-lg border border-slate-800">
        <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
          📝 منشئ نماذج التقديم
        </span>
        <h1 className="text-2xl sm:text-3xl font-black mt-2">إنشاء نموذج تقديم جديد</h1>
        <p className="text-xs sm:text-sm text-slate-300 mt-1">
          صمم الأسئلة، اختر الألوان، فعّل رفع الملفات (CV / البطاقة / الصورة)، ثم انشر الرابط للمتقدمين.
        </p>
      </section>

      <InterviewFormBuilder />
    </main>
  );
}
