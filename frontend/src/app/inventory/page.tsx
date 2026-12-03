"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { EmptyState } from "@/components/EmptyState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { PrintHeader } from "@/components/PrintHeader";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";
import { exportToExcelCsv } from "@/lib/export";

interface OverviewData {
  summary: {
    warehousesCount: number;
    totalUnits: number;
    distinctStockRows: number;
    shortageCount: number;
    availableBundlesCount: number;
  };
  warehouses: {
    id: number;
    code: string | null;
    name: string;
    address: string | null;
    phone: string | null;
    managerName: string | null;
    itemsCount: number;
    totalUnits: number;
    shortageCount: number;
  }[];
  shortageItems: {
    id: number;
    warehouseId: number;
    warehouseName: string;
    productName: string;
    productCode: string | null;
    variantSku: string | null;
    color: string | null;
    quantity: number;
    minStock: number;
    status: string;
  }[];
  bundlesAvailability: {
    bundleId: number;
    bundleCode: string | null;
    bundleName: string;
    variantId: number;
    variantSku: string | null;
    variantTitle: string;
    bundlePrice: number;
    availableUnits: number;
    limitingItem: string | null;
  }[];
}

export default function InventoryHubPage() {
  const router = useRouter();
  const [me, setMe] = useState<Employee | null>(null);
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    id: number;
    name: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const isGm = me?.roleKey === "gm";
  const canAdjustStock = me?.roleKey === "gm" || me?.roleKey === "production";

  async function loadOverview() {
    const token = getStoredToken();
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/inventory/overview`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (res.status === 403) {
        router.replace("/workspace");
        return;
      }
      if (!res.ok) throw new Error("تعذر تحميل بيانات المخازن");
      setData(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const user = getStoredEmployee();
    if (!user) {
      router.replace("/login");
      return;
    }
    if (
      user.roleKey !== "gm" &&
      user.roleKey !== "production" &&
      user.roleKey !== "sales" &&
      user.roleKey !== "sales_manager"
    ) {
      router.replace("/workspace");
      return;
    }
    setMe(user);
    void loadOverview();
  }, [router]);

  async function handleConfirmDelete() {
    const token = getStoredToken();
    if (!token || !deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `${API_URL}/api/inventory/warehouses/${deleteTarget.id}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "فشل حذف المخزن");
      setDeleteTarget(null);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حذف المخزن");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      <PrintHeader title="تقرير حالة المخازن والأرصدة" />
      <section className="no-print relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-cyan-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
            <span>🏭</span>
            <span>نظام المخازن المتعدد والتحليلات</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            إدارة المخازن، العجز والزيادة، وتوفر الباكدجات
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            متابعة كميات المنتجات ومتغيراتها عبر المخازن، وحساب توفر الباكدجات آلياً من مكوناتها المتاحة.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {data && (
            <button
              type="button"
              onClick={() =>
                exportToExcelCsv(
                  `inventory-report-${new Date().toISOString().slice(0, 10)}`,
                  [
                    "المخزن",
                    "كود المخزن",
                    "المدير",
                    "الهاتف",
                    "عدد الأصناف",
                    "إجمالي الوحدات",
                    "أصناف العجز",
                  ],
                  data.warehouses.map((w) => [
                    w.name,
                    w.code || "",
                    w.managerName || "",
                    w.phone || "",
                    w.itemsCount,
                    w.totalUnits,
                    w.shortageCount,
                  ]),
                )
              }
              className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/15 transition"
            >
              📥 تصدير تقرير المخازن (Excel)
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold transition"
          >
            🖨️ طباعة حالة المخزون
          </button>
          {canAdjustStock && (
            <>
              <Link
                href="/inventory/adjust"
                className="px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-black shadow-md transition"
              >
                ⚙️ التحكم في الكميات وتوريد الباكدجات
              </Link>
              <Link
                href="/inventory/movements"
                className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/15 transition"
              >
                📜 سجل الحركات والملاحظات
              </Link>
            </>
          )}
        </div>
      </section>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      {loading || !data ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <>
          {/* KPIs */}
          <section className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-400">عدد المخازن</div>
              <div className="text-2xl font-black text-cyan-600 dark:text-cyan-400 mt-1">
                {data.summary.warehousesCount}
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-400">إجمالي القطع بالمخازن</div>
              <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                {data.summary.totalUnits.toLocaleString()}
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-400">تنبيهات العجز والنواقص</div>
              <div className="text-2xl font-black text-red-600 dark:text-red-400 mt-1">
                {data.summary.shortageCount}
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-400">أطقم متاحة للتسليم</div>
              <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
                {data.summary.availableBundlesCount}
              </div>
            </div>
          </section>

          {/* Warehouses List */}
          <section className="space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              المخازن المسجلة ({data.warehouses.length})
            </h2>
            {data.warehouses.length === 0 ? (
              <EmptyState
                icon="🏭"
                title="لا توجد مخازن مسجلة"
                description={isGm ? "يمكنك إضافة أول مخزن من زر إضافة مخزن جديد" : "لم يتم تسجيل أي مخازن بعد"}
                actions={isGm ? [{ label: "إضافة مخزن جديد", href: "/management/warehouses", primary: true, icon: "➕" }] : []}
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {data.warehouses.map((w) => (
                  <div
                    key={w.id}
                    className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-4 hover:border-cyan-400/60 transition"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[11px] font-mono font-bold text-cyan-600 dark:text-cyan-400">
                            {w.code}
                          </span>
                          <h3 className="font-extrabold text-base text-slate-900 dark:text-white">
                            🏭 {w.name}
                          </h3>
                        </div>
                        <span className="px-2.5 py-1 rounded-full text-xs font-black bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                          {w.totalUnits} قطعة
                        </span>
                      </div>
                      {w.address && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          📍 {w.address}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2 text-[11px]">
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {w.itemsCount} صنف
                        </span>
                        {w.shortageCount > 0 && (
                          <span className="px-2 py-0.5 rounded bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400 font-bold">
                            ⚠️ {w.shortageCount} عجز
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                      <Link
                        href={`/inventory/warehouses/${w.id}`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-bold transition"
                      >
                        <span>👁️</span>
                        <span>معاينة وإدارة المخزون</span>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Automatic Bundle Availability */}
          <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                توفر الباكدجات والأطقم (محسوب آلياً من المخازن)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                يُحسب عدد الأطقم المتاح تلقائياً بناءً على أقل مكون متوفر في المخازن
              </p>
            </div>
            {data.bundlesAvailability.length === 0 ? (
              <p className="text-xs text-slate-400">لا توجد باكدجات مسجلة.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {data.bundlesAvailability.map((b) => (
                  <Link
                    key={b.variantId}
                    href={`/catalog/bundles/${b.bundleId}`}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-indigo-400/60 space-y-1.5 transition"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-slate-900 dark:text-white truncate">
                        {b.bundleName} — {b.variantTitle}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-black shrink-0 ${
                          b.availableUnits > 0
                            ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                            : "bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400"
                        }`}
                      >
                        {b.availableUnits > 0
                          ? `متاح ${b.availableUnits}`
                          : "غير متاح (0)"}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {b.variantSku || b.bundleCode} •{" "}
                      {b.bundlePrice.toLocaleString()} ج.م
                    </div>
                    {b.limitingItem && (
                      <div className="text-[11px] text-red-500 font-semibold">
                        سبب العجز: {b.limitingItem}
                      </div>
                    )}
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* Shortage Alerts */}
          {data.shortageItems.length > 0 && (
            <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-red-200 dark:border-red-900/50 shadow-sm space-y-3">
              <h2 className="text-base font-bold text-red-600 dark:text-red-400">
                ⚠️ تنبيهات العجز والنواقص ({data.shortageItems.length})
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm text-right">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400 text-xs">
                      <th className="py-2 pl-4">المخزن</th>
                      <th className="py-2 pl-4">المنتج والمتغير</th>
                      <th className="py-2 pl-4">المتوفر</th>
                      <th className="py-2 pl-4">الحد الأدنى</th>
                      <th className="py-2">الحالة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.shortageItems.map((it) => (
                      <tr
                        key={it.id}
                        className="border-b border-slate-100 dark:border-slate-800/60"
                      >
                        <td className="py-2.5 pl-4 font-bold">
                          <Link
                            href={`/inventory/warehouses/${it.warehouseId}`}
                            className="hover:underline"
                          >
                            {it.warehouseName}
                          </Link>
                        </td>
                        <td className="py-2.5 pl-4">
                          {it.productName}{" "}
                          {it.variantSku && (
                            <span className="font-mono text-xs text-slate-400">
                              ({it.variantSku})
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pl-4 font-black text-red-600">
                          {it.quantity}
                        </td>
                        <td className="py-2.5 pl-4 text-slate-500">
                          {it.minStock}
                        </td>
                        <td className="py-2.5">
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400">
                            {it.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="تأكيد حذف المخزن"
        message={`هل أنت متأكد من حذف المخزن "${deleteTarget?.name}"؟`}
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </main>
  );
}
