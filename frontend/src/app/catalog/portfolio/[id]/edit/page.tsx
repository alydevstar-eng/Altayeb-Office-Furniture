"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import {
  PortfolioForm,
  type PortfolioProjectData,
} from "@/components/PortfolioForm";
import { API_URL, clearStoredAuth, getStoredToken } from "@/lib/api";

function EditPortfolioContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [item, setItem] = useState<PortfolioProjectData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    fetch(`${API_URL}/api/portfolio/${params.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (res.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return null;
        }
        if (!res.ok) throw new Error("تعذر تحميل سابقة الأعمال");
        return res.json();
      })
      .then((d) => {
        if (d) setItem(d);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "خطأ"))
      .finally(() => setLoading(false));
  }, [params.id, router]);

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">
          ✏️ تعديل سابقة الأعمال
        </h1>
        <Link
          href={`/catalog/portfolio/${params.id}`}
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
        >
          ← العودة للتفاصيل
        </Link>
      </div>

      {error && <AlertBanner type="error" message={error} />}
      {loading ? <LoadingSkeleton rows={6} /> : item && <PortfolioForm initial={item} />}
    </main>
  );
}

export default function EditPortfolioPage() {
  return (
    <Suspense fallback={<main className="p-8 text-center text-sm text-slate-500">جاري التحميل...</main>}>
      <EditPortfolioContent />
    </Suspense>
  );
}
