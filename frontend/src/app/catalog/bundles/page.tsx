"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { EmptyState } from "@/components/EmptyState";
import { ImageLightbox } from "@/components/ImageLightbox";
import { ViewToggle, type ViewMode } from "@/components/ViewToggle";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { toast } from "@/components/Toast";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  fetchExchangeRate,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";
import { exportToExcelCsv } from "@/lib/export";

interface BundleItem {
  id: number;
  bundleCode: string | null;
  name: string;
  category: string | null;
  bundlePrice: number;
  minPrice: number | null;
  maxPrice: number | null;
  variantsCount: number;
  componentsTotalPrice: number;
  savings: number;
  costMode?: "auto" | "manual";
  costPrice?: number;
  imageUrl: string | null;
  notes: string | null;
  itemsCount: number;
}

type SortKey = "newest" | "price_asc" | "price_desc" | "savings_desc" | "name";

function formatBundleEgpRange(b: BundleItem): string {
  if (b.minPrice !== null && b.maxPrice !== null && b.minPrice !== b.maxPrice) {
    return `${b.minPrice.toLocaleString()} - ${b.maxPrice.toLocaleString()} ج.م`;
  }
  return `${(b.minPrice ?? b.bundlePrice).toLocaleString()} ج.م`;
}

function formatBundleUsdRange(b: BundleItem, usdRate: number | null): string | null {
  if (!usdRate) return null;
  if (b.minPrice !== null && b.maxPrice !== null && b.minPrice !== b.maxPrice) {
    const minUsd = Math.ceil(b.minPrice / usdRate);
    const maxUsd = Math.ceil(b.maxPrice / usdRate);
    if (minUsd === maxUsd) return `$${minUsd.toLocaleString()}`;
    return `$${minUsd.toLocaleString()} - $${maxUsd.toLocaleString()}`;
  }
  const val = b.minPrice ?? b.bundlePrice;
  return `$${Math.ceil(val / usdRate).toLocaleString()}`;
}

export default function BundlesPage() {
  const router = useRouter();
  const [me, setMe] = useState<Employee | null>(null);
  const [bundles, setBundles] = useState<BundleItem[]>([]);
  const [usdRate, setUsdRate] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("newest");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BundleItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canEdit = me?.roleKey === "gm" || me?.roleKey === "production";

  async function loadBundles() {
    const token = getStoredToken();
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/products/bundles`, {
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
      if (!res.ok) throw new Error("تعذر تحميل الباكدجات والأطقم");
      setBundles(await res.json());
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
    if (user.roleKey === "hr") {
      router.replace("/workspace");
      return;
    }
    setMe(user);
    void loadBundles();
    void fetchExchangeRate()
      .then((r) => setUsdRate(r.record.adjustedRate))
      .catch(() => {});
  }, [router]);

  async function handleConfirmDelete() {
    const token = getStoredToken();
    if (!token || !deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `${API_URL}/api/products/bundles/${deleteTarget.id}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!res.ok) throw new Error("فشل حذف الباكدج");
      toast(`تم حذف الطقم "${deleteTarget.name}" بنجاح`, "success");
      setDeleteTarget(null);
      await loadBundles();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حذف الباكدج");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  const categories = useMemo(
    () =>
      Array.from(
        new Set(bundles.map((b) => b.category).filter((c): c is string => Boolean(c))),
      ),
    [bundles],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = bundles.filter((b) => {
      if (categoryFilter && b.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        (b.bundleCode || "").toLowerCase().includes(q) ||
        (b.category || "").toLowerCase().includes(q) ||
        (b.notes || "").toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    if (sortBy === "price_asc") {
      sorted.sort((a, b) => (a.minPrice ?? a.bundlePrice) - (b.minPrice ?? b.bundlePrice));
    } else if (sortBy === "price_desc") {
      sorted.sort((a, b) => (b.minPrice ?? b.bundlePrice) - (a.minPrice ?? a.bundlePrice));
    } else if (sortBy === "savings_desc") {
      sorted.sort((a, b) => (b.savings || 0) - (a.savings || 0));
    } else if (sortBy === "name") {
      sorted.sort((a, b) => a.name.localeCompare(b.name, "ar"));
    }
    return sorted;
  }, [bundles, search, categoryFilter, sortBy]);

  const totalVariants = bundles.reduce((s, b) => s + (b.variantsCount || 0), 0);
  const maxSavings = bundles.reduce((m, b) => Math.max(m, b.savings || 0), 0);

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
            <span>🎁</span>
            <span>نظام الباكدجات والأطقم المتكاملة</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            أطقم المكاتب والباكدجات المجمّعة
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            توليفات جاهزة من المنتجات والمتغيرات بسعر الطقم ومقارنة التوفير، مع الأسعار الاسترشادية بالدولار.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            href="/catalog/products"
            className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs sm:text-sm border border-white/15 transition"
          >
            🪑 كتالوج المنتجات
          </Link>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() =>
              exportToExcelCsv(
                `bundles-${new Date().toISOString().slice(0, 10)}`,
                [
                  "الكود",
                  "اسم الطقم",
                  "الفئة",
                  "المتغيرات",
                  "عدد القطع",
                  "السعر (ج.م)",
                  "السعر الاسترشادي ($)",
                  "التوفير (ج.م)",
                ],
                filtered.map((b) => [
                  b.bundleCode || "",
                  b.name,
                  b.category || "",
                  b.variantsCount,
                  b.itemsCount,
                  formatBundleEgpRange(b),
                  formatBundleUsdRange(b, usdRate) || "",
                  b.savings,
                ]),
              )
            }
            className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs sm:text-sm border border-white/15 transition disabled:opacity-40"
          >
            📥 تصدير Excel
          </button>
          {canEdit && (
            <Link
              href="/catalog/bundles/new"
              className="px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs sm:text-sm shadow-md transition"
            >
              ➕ إنشاء باكدج / طقم
            </Link>
          )}
        </div>
      </section>

      {error && <AlertBanner type="error" message={error} />}

      {/* Bundles KPIs */}
      {!loading && (
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-400">إجمالي الباكدجات</div>
            <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
              {bundles.length}
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-400">إجمالي متغيرات الأطقم</div>
            <div className="text-2xl font-black text-sky-600 dark:text-sky-400 mt-1">
              {totalVariants}
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-400">أعلى قيمة توفير</div>
            <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">
              {maxSavings.toLocaleString()} ج.م
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-sky-50/70 dark:bg-sky-950/20 border border-sky-200 dark:border-sky-900/50">
            <div className="text-xs text-sky-700 dark:text-sky-300 font-bold">
              💱 سعر الدولار الاسترشادي
            </div>
            <div className="text-xl font-black text-sky-700 dark:text-sky-300 mt-1">
              {usdRate ? `${usdRate.toFixed(2)} ج.م` : "—"}
            </div>
          </div>
        </section>
      )}

      {/* Search, Sort, Category & View Controls */}
      <section className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="🔍 ابحث باسم الطقم أو الكود (PKG-0001)..."
            className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-white"
          />
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-bold text-slate-800 dark:text-slate-200"
            >
              <option value="newest">الترتيب: الأحدث</option>
              <option value="price_asc">السعر: من الأقل للأعلى</option>
              <option value="price_desc">السعر: من الأعلى للأقل</option>
              <option value="savings_desc">التوفير: الأعلى أولاً</option>
              <option value="name">الاسم: أ - ي</option>
            </select>
            <ViewToggle value={viewMode} onChange={setViewMode} />
          </div>
        </div>

        {categories.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCategoryFilter("")}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                !categoryFilter
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              }`}
            >
              الكل ({bundles.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                  categoryFilter === cat
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </section>

      {loading ? (
        <LoadingSkeleton rows={3} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="🎁"
          title={search || categoryFilter ? "لا توجد أطقم مطابقة" : "لا توجد باكدجات أو أطقم مسجلة"}
          description={search || categoryFilter ? "جرب تغيير كلمة البحث أو الفئة" : "ابدأ بإنشاء أول طقم أو باكدج متكامل"}
          actions={
            search || categoryFilter || !canEdit
              ? []
              : [{ label: "إنشاء باكدج / طقم", href: "/catalog/bundles/new", primary: true, icon: "➕" }]
          }
        />
      ) : viewMode === "table" ? (
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-x-auto">
          <table className="w-full text-right text-xs sm:text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 font-bold">
              <tr>
                <th className="p-3.5">الطقم</th>
                <th className="p-3.5">الكود</th>
                <th className="p-3.5">الفئة</th>
                <th className="p-3.5">المتغيرات / القطع</th>
                <th className="p-3.5">السعر (ج.م)</th>
                <th className="p-3.5">استرشادي ($)</th>
                <th className="p-3.5">التوفير</th>
                {canEdit && <th className="p-3.5">التكلفة (ج.م)</th>}
                <th className="p-3.5">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((b) => {
                const usdText = formatBundleUsdRange(b, usdRate);
                return (
                  <tr key={b.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="p-3.5 font-extrabold text-slate-900 dark:text-white">
                      <Link href={`/catalog/bundles/${b.id}`} className="hover:text-amber-500">
                        {b.name}
                      </Link>
                    </td>
                    <td className="p-3.5 font-mono text-xs text-slate-500">
                      {b.bundleCode || "—"}
                    </td>
                    <td className="p-3.5 text-slate-600 dark:text-slate-300">
                      {b.category || "—"}
                    </td>
                    <td className="p-3.5 text-xs">
                      <span className="px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold">
                        {b.variantsCount} متغير • {b.itemsCount} قطعة
                      </span>
                    </td>
                    <td className="p-3.5 font-black text-emerald-600 dark:text-emerald-400">
                      {formatBundleEgpRange(b)}
                    </td>
                    <td className="p-3.5 font-black text-sky-600 dark:text-sky-400" dir="ltr">
                      {usdText || "—"}
                    </td>
                    <td className="p-3.5 font-bold text-amber-600 dark:text-amber-400">
                      {b.savings > 0 ? `${b.savings.toLocaleString()} ج.م` : "—"}
                    </td>
                    {canEdit && (
                      <td className="p-3.5 font-bold text-rose-600 dark:text-rose-400">
                        {b.costPrice !== undefined ? `${b.costPrice.toLocaleString()} ج.م` : "—"}
                      </td>
                    )}
                    <td className="p-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          href={`/catalog/bundles/${b.id}`}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold"
                        >
                          معاينة
                        </Link>
                        {canEdit && (
                          <>
                            <Link
                              href={`/catalog/bundles/${b.id}/edit`}
                              className="px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-xs font-bold"
                            >
                              تعديل
                            </Link>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(b)}
                              className="px-2 py-1 rounded-lg bg-red-100 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-xs font-bold"
                            >
                              حذف
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ) : viewMode === "list" ? (
        <div className="space-y-3">
          {filtered.map((b) => {
            const usdText = formatBundleUsdRange(b, usdRate);
            return (
              <div
                key={b.id}
                className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs hover:border-amber-400/60 transition flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-center gap-4 min-w-0 flex-1">
                  <div className="h-20 w-20 rounded-xl bg-slate-100 dark:bg-slate-950 overflow-hidden shrink-0 flex items-center justify-center">
                    {b.imageUrl ? (
                      <button
                        type="button"
                        onClick={() => setLightboxSrc(b.imageUrl!)}
                        className="w-full h-full"
                      >
                        <img
                          src={b.imageUrl}
                          alt={b.name}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ) : (
                      <span className="text-2xl opacity-40">🎁</span>
                    )}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/catalog/bundles/${b.id}`}
                        className="text-base font-extrabold text-slate-900 dark:text-white hover:text-amber-500 truncate"
                      >
                        {b.name}
                      </Link>
                      {b.bundleCode && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-amber-600 dark:text-amber-400">
                          {b.bundleCode}
                        </span>
                      )}
                      {b.category && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {b.category}
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                        {b.variantsCount} متغيرات • {b.itemsCount} قطعة
                      </span>
                    </div>
                    {b.savings > 0 && (
                      <div className="text-xs font-bold text-amber-600 dark:text-amber-400">
                        توفير {b.savings.toLocaleString()} ج.م
                      </div>
                    )}
                    {b.notes && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                        {b.notes}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 shrink-0">
                  <div className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center gap-3">
                    <div>
                      <div className="text-[10px] text-slate-400">سعر الطقم</div>
                      <div className="font-black text-sm text-emerald-600 dark:text-emerald-400">
                        {formatBundleEgpRange(b)}
                      </div>
                    </div>
                    {usdText && (
                      <div className="pr-3 border-r border-slate-200 dark:border-slate-800">
                        <div className="text-[10px] text-slate-400">استرشادي</div>
                        <div className="font-black text-sm text-sky-600 dark:text-sky-400" dir="ltr">
                          {usdText}
                        </div>
                      </div>
                    )}
                    {canEdit && b.costPrice !== undefined && (
                      <div className="pr-3 border-r border-slate-200 dark:border-slate-800">
                        <div className="text-[10px] text-slate-400">التكلفة</div>
                        <div className="font-black text-sm text-rose-600 dark:text-rose-400">
                          {b.costPrice.toLocaleString()} ج.م
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Link
                      href={`/catalog/bundles/${b.id}`}
                      className="px-3 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold"
                    >
                      👁️ معاينة
                    </Link>
                    {canEdit && (
                      <>
                        <Link
                          href={`/catalog/bundles/${b.id}/edit`}
                          className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-xs font-bold"
                        >
                          ✏️
                        </Link>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(b)}
                          className="px-2.5 py-2 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-xs font-bold"
                        >
                          🗑️
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((b) => {
            const usdText = formatBundleUsdRange(b, usdRate);
            return (
              <div
                key={b.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden flex flex-col justify-between hover:border-amber-400/60 transition"
              >
                <div>
                  <div className="relative h-48 bg-slate-100 dark:bg-slate-950 flex items-center justify-center overflow-hidden">
                    {b.imageUrl ? (
                      <button
                        type="button"
                        onClick={() => setLightboxSrc(b.imageUrl!)}
                        className="w-full h-full group"
                      >
                        <img
                          src={b.imageUrl}
                          alt={b.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </button>
                    ) : (
                      <span className="text-4xl opacity-40">🎁</span>
                    )}
                    {b.bundleCode && (
                      <span className="absolute top-3 right-3 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-slate-900/80 text-amber-400">
                        {b.bundleCode}
                      </span>
                    )}
                    {b.category && (
                      <span className="absolute top-3 left-3 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/90 dark:bg-slate-900/90 text-slate-800 dark:text-slate-200">
                        {b.category}
                      </span>
                    )}
                  </div>

                  <div className="p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-base font-extrabold text-slate-900 dark:text-white leading-snug">
                        {b.name}
                      </h2>
                      <div className="flex flex-wrap items-center gap-1 shrink-0">
                        <span className="px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold">
                          {b.variantsCount} متغيرات
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-[11px] font-bold">
                          {b.itemsCount} قطعة
                        </span>
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-[10px] font-semibold text-slate-400">سعر الطقم</div>
                        <div className="font-black text-sm text-emerald-600 dark:text-emerald-400 mt-0.5">
                          {formatBundleEgpRange(b)}
                        </div>
                      </div>
                      {usdText && (
                        <div className="text-left border-r border-slate-200 dark:border-slate-800 pr-3">
                          <div className="text-[10px] font-semibold text-slate-400">بالدولار (استرشادي)</div>
                          <div className="font-black text-sm text-sky-600 dark:text-sky-400 mt-0.5" dir="ltr">
                            {usdText}
                          </div>
                        </div>
                      )}
                    </div>

                    {b.savings > 0 && (
                      <div className="inline-block px-2.5 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50 text-[11px] text-amber-700 dark:text-amber-300 font-bold">
                        💰 توفير {b.savings.toLocaleString()} ج.م مقارنة بالقطع منفردة
                      </div>
                    )}
                    {canEdit && b.costPrice !== undefined && (
                      <div className="px-3 py-1.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/50 flex items-center justify-between text-xs">
                        <span className="text-rose-700 dark:text-rose-300 font-semibold">
                          التكلفة ({b.costMode === "manual" ? "سعر خاص" : "من المكونات"})
                        </span>
                        <span className="font-black text-rose-700 dark:text-rose-400">
                          {b.costPrice.toLocaleString()} ج.م
                        </span>
                      </div>
                    )}

                    {b.notes && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                        {b.notes}
                      </p>
                    )}
                  </div>
                </div>

                <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Link
                      href={`/catalog/bundles/${b.id}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-bold transition shadow-xs"
                    >
                      <span>👁️</span>
                      <span>معاينة</span>
                    </Link>
                    {canEdit && (
                      <Link
                        href={`/inventory/bundles/${b.id}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-100 transition"
                        title="توريد باكدج كامل للمخزن"
                      >
                        <span>📦</span>
                        <span>توريد للمخزن</span>
                      </Link>
                    )}
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-1.5">
                      <Link
                        href={`/catalog/bundles/${b.id}/edit`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-950/80 text-amber-700 dark:text-amber-300 text-xs font-bold transition"
                      >
                        <span>✏️</span>
                        <span>تعديل</span>
                      </Link>
                      <button
                        onClick={() => setDeleteTarget(b)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-950/70 text-red-600 dark:text-red-400 text-xs font-bold transition"
                      >
                        <span>🗑️</span>
                        <span>حذف</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ImageLightbox
        src={lightboxSrc}
        alt="صورة الطقم"
        onClose={() => setLightboxSrc(null)}
      />

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="تأكيد حذف الباكدج"
        message={`هل أنت متأكد من حذف "${deleteTarget?.name}"؟`}
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </main>
  );
}
