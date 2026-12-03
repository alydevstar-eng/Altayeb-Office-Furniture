"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import {
  API_URL,
  clearStoredAuth,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";
import { exportToExcelCsv } from "@/lib/export";

interface CustomerFeedbackItem {
  id: number;
  invoiceId: number;
  invoiceNumber: string;
  customerId: number | null;
  customerName: string;
  employeeId: number | null;
  employeeName: string;
  employeeRating: number;
  productRating: number;
  deliveryRating: number;
  avgRating: number;
  comment: string | null;
  createdAt: string;
}

export default function CustomerFeedbacksPage() {
  const router = useRouter();
  const [feedbacks, setFeedbacks] = useState<CustomerFeedbackItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (!["gm", "sales_manager", "hr"].includes(user.roleKey)) {
      router.replace("/workspace");
      return;
    }

    fetch(`${API_URL}/api/invoices/feedbacks`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (res.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return;
        }
        if (!res.ok) throw new Error("تعذر تحميل تقييمات العملاء");
        setFeedbacks(await res.json());
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : "خطأ غير متوقع"),
      )
      .finally(() => setLoading(false));
  }, [router]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return feedbacks;
    return feedbacks.filter((f) =>
      [f.customerName, f.employeeName, f.invoiceNumber, f.comment]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q)),
    );
  }, [feedbacks, search]);

  const avg = (key: "employeeRating" | "productRating" | "deliveryRating") => {
    if (filtered.length === 0) return "0.0";
    return (
      filtered.reduce((s, f) => s + Number(f[key] || 0), 0) / filtered.length
    ).toFixed(1);
  };

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-amber-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
            <span>⭐</span>
            <span>تقييمات العملاء المباشرة</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            تقييمات العملاء للموظفين والمنتجات والتوصيل
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            متابعة آراء العملاء الواردة عبر صفحة الفاتورة الإلكترونية وربطها بأداء المبيعات والمنتجات والتوصيل.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() =>
              exportToExcelCsv(
                `customer-feedbacks-${new Date().toISOString().slice(0, 10)}`,
                [
                  "رقم الفاتورة",
                  "العميل",
                  "الموظف",
                  "تقييم الموظف",
                  "تقييم المنتج",
                  "تقييم التوصيل",
                  "المتوسط",
                  "التعليق",
                  "التاريخ",
                ],
                filtered.map((f) => [
                  f.invoiceNumber,
                  f.customerName,
                  f.employeeName,
                  f.employeeRating,
                  f.productRating,
                  f.deliveryRating,
                  f.avgRating,
                  f.comment || "",
                  f.createdAt?.slice(0, 10) || "",
                ]),
              )
            }
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-black transition disabled:opacity-40"
          >
            📥 تصدير التقييمات (Excel)
          </button>
          <Link
            href="/crm"
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/15 transition"
          >
            ← مركز المبيعات (CRM)
          </Link>
        </div>
      </section>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">إجمالي التقييمات</div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            {filtered.length}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">متوسط الموظفين</div>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">
            ⭐ {avg("employeeRating")} / 5
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">متوسط جودة المنتجات</div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            ⭐ {avg("productRating")} / 5
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">متوسط خدمة التوصيل</div>
          <div className="text-2xl font-black text-sky-600 dark:text-sky-400 mt-1">
            ⭐ {avg("deliveryRating")} / 5
          </div>
        </div>
      </section>

      <input
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="🔍 ابحث باسم العميل أو الموظف أو رقم الفاتورة أو التعليق..."
        className="w-full sm:max-w-md px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
      />

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : filtered.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
          لا توجد تقييمات عملاء مسجلة حتى الآن.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((fb) => (
            <div
              key={fb.id}
              className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-extrabold text-base text-slate-900 dark:text-white">
                    {fb.customerName}
                  </div>
                  <div className="text-xs text-slate-500">
                    مسؤول المبيعات:{" "}
                    <strong className="text-slate-700 dark:text-slate-200">
                      {fb.employeeName}
                    </strong>
                  </div>
                </div>
                <span className="px-3 py-1 rounded-full text-xs font-black bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
                  ⭐ {fb.avgRating} / 5
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-400 text-[11px]">الموظف</div>
                  <div className="font-black text-amber-600 mt-0.5">
                    {fb.employeeRating}/5
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-400 text-[11px]">المنتج</div>
                  <div className="font-black text-emerald-600 mt-0.5">
                    {fb.productRating}/5
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-400 text-[11px]">التوصيل</div>
                  <div className="font-black text-sky-600 mt-0.5">
                    {fb.deliveryRating}/5
                  </div>
                </div>
              </div>

              {fb.comment && (
                <p className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  &ldquo;{fb.comment}&rdquo;
                </p>
              )}

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <Link
                  href={`/crm/invoices/${fb.invoiceId}`}
                  className="font-mono font-bold text-sky-600 dark:text-sky-400 hover:underline"
                >
                  🧾 {fb.invoiceNumber}
                </Link>
                {fb.employeeId && (
                  <Link
                    href={`/hr/employees/${fb.employeeId}`}
                    className="font-bold text-amber-600 dark:text-amber-400 hover:underline"
                  >
                    ملف الموظف ←
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
