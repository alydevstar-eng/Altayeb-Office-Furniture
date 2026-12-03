"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  getStoredToken,
} from "@/lib/api";

interface SystemStatusResponse {
  status: string;
  service: string;
  database: {
    connected: boolean;
    database: string;
    serverTime: string;
  };
  cloudinary: {
    configured: boolean;
    connected: boolean;
    cloudName: string | null;
  };
  stats: {
    employees: number;
    customers: number;
    notes: number;
    media: number;
  };
}

export default function SystemStatusPage() {
  const router = useRouter();
  const [data, setData] = useState<SystemStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const meRes = await fetch(`${API_URL}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (meRes.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (meRes.ok) {
        const me: Employee = await meRes.json();
        if (me.roleKey !== "gm") {
          router.replace("/workspace");
          return;
        }
      }

      const res = await fetch(`${API_URL}/api/system/status`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        throw new Error("تعذر جلب حالة النظام");
      }
      setData(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ في الاتصال");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-block px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 mb-2">
            صلاحيات المدير العام فقط (GM)
          </span>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            حالة النظام والبنية التحتية
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            مراقبة اتصال قاعدة البيانات وتخزين الوسائط وإحصائيات النظام
          </p>
        </div>
        <button
          onClick={() => void loadStatus()}
          className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-bold transition"
        >
          تحديث الحالة
        </button>
      </div>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      {loading ? (
        <div className="bg-white dark:bg-slate-900 p-10 rounded-2xl border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500 dark:text-slate-400">
          جاري فحص حالة النظام...
        </div>
      ) : data ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                قاعدة البيانات
              </div>
              <div className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2.5">
                <span
                  className={`h-3 w-3 rounded-full ${
                    data.database.connected ? "bg-emerald-500" : "bg-red-500"
                  }`}
                />
                Neon ({data.database.database})
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                Server Time: {new Date(data.database.serverTime).toLocaleString("ar-EG")}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                تخزين الوسائط
              </div>
              <div className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2.5">
                <span
                  className={`h-3 w-3 rounded-full ${
                    data.cloudinary.connected ? "bg-sky-500" : "bg-red-500"
                  }`}
                />
                Cloudinary ({data.cloudinary.cloudName || "غير متصل"})
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                الحالة: {data.cloudinary.connected ? "متصل ويعمل بكفاءة" : "غير متصل"}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">الموظفين</div>
              <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
                {data.stats.employees}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">العملاء</div>
              <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
                {data.stats.customers}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">الملاحظات اليومية</div>
              <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
                {data.stats.notes}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">الملفات والوسائط</div>
              <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
                {data.stats.media}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
