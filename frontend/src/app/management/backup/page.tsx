"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { BulkImportModal } from "@/components/BulkImportModal";
import { API_URL, getStoredEmployee, getStoredToken } from "@/lib/api";

export default function BackupAndImportPage() {
  const router = useRouter();
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [importType, setImportType] = useState<"products" | "customers" | null>(null);

  useEffect(() => {
    const user = getStoredEmployee();
    if (!user) {
      router.replace("/login");
      return;
    }
    if (user.roleKey !== "gm") {
      router.replace("/workspace");
    }
  }, [router]);

  async function handleDownloadBackup() {
    const token = getStoredToken();
    if (!token) return;
    setDownloading(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/system/backup`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("تعذر إنشاء النسخة الاحتياطية");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `altayeb-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setSuccessMsg("تم تحميل النسخة الاحتياطية الكاملة بنجاح");
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل تحميل النسخة الاحتياطية");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
            <span>💾</span>
            <span>الإدارة العليا — حماية واستيراد البيانات</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            النسخ الاحتياطي والاستيراد الجماعي (Excel)
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            تنزيل نسخة احتياطية كاملة من قاعدة بيانات النظام، واستيراد المنتجات والعملاء دفعة واحدة من ملفات Excel/CSV.
          </p>
        </div>
        <Link
          href="/management"
          className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/15 self-start sm:self-auto"
        >
          ← الإدارة العليا
        </Link>
      </section>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />
      <AlertBanner type="success" message={successMsg} onDismiss={() => setSuccessMsg(null)} />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4 shadow-xs flex flex-col justify-between">
          <div className="space-y-2">
            <div className="text-3xl">🗄️</div>
            <h2 className="text-lg font-black">نسخة احتياطية كاملة</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              تصدير فوري بصيغة JSON يشمل العملاء، الفواتير، العروض، الدفعات، المنتجات، المخازن، الموردين، وسجل الرقابة.
            </p>
          </div>
          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadBackup}
            className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition disabled:opacity-50"
          >
            {downloading ? "جاري التجهيز..." : "💾 تحميل النسخة الاحتياطية الآن"}
          </button>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4 shadow-xs flex flex-col justify-between">
          <div className="space-y-2">
            <div className="text-3xl">🪑</div>
            <h2 className="text-lg font-black">استيراد المنتجات (Excel)</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              رفع ملف CSV بأسماء المنتجات والأقسام وأسعار البيع والتكلفة لإضافتها دفعة واحدة مع توليد الأكواد تلقائياً.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setImportType("products")}
            className="w-full py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition"
          >
            📤 استيراد قائمة منتجات
          </button>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-4 shadow-xs flex flex-col justify-between">
          <div className="space-y-2">
            <div className="text-3xl">👥</div>
            <h2 className="text-lg font-black">استيراد العملاء (Excel)</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              رفع ملف CSV ببيانات العملاء (الاسم، الهاتف، الشركة، العنوان) مع تخطي الأرقام المكررة تلقائياً.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setImportType("customers")}
            className="w-full py-3 rounded-2xl bg-slate-900 dark:bg-sky-600 text-white text-xs font-black transition"
          >
            📤 استيراد قائمة عملاء
          </button>
        </div>
      </div>

      {importType && (
        <BulkImportModal
          type={importType}
          open={Boolean(importType)}
          onClose={() => setImportType(null)}
          onSuccess={() => setSuccessMsg("تم تنفيذ الاستيراد الجماعي بنجاح")}
        />
      )}
    </main>
  );
}
