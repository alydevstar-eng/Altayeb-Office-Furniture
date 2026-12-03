"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { BulkImportModal } from "@/components/BulkImportModal";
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

interface ProductItem {
  id: number;
  productCode: string | null;
  name: string;
  category: string | null;
  basePrice: number | null;
  costPrice?: number;
  minCostPrice?: number | null;
  maxCostPrice?: number | null;
  imageUrl: string | null;
  notes: string | null;
  variantsCount: number;
  minPrice: number | null;
  maxPrice: number | null;
}

type SortKey = "newest" | "price_asc" | "price_desc" | "name";

function formatEgpRange(p: ProductItem): string {
  if (p.minPrice !== null) {
    if (p.minPrice === p.maxPrice || p.maxPrice === null) {
      return `${p.minPrice.toLocaleString()} ج.م`;
    }
    return `${p.minPrice.toLocaleString()} - ${p.maxPrice.toLocaleString()} ج.م`;
  }
  if (p.basePrice !== null) return `${p.basePrice.toLocaleString()} ج.م`;
  return "حسب المتغير";
}

function formatUsdRange(p: ProductItem, usdRate: number | null): string | null {
  if (!usdRate) return null;
  if (p.minPrice !== null) {
    const minUsd = Math.ceil(p.minPrice / usdRate);
    const maxUsd = p.maxPrice !== null ? Math.ceil(p.maxPrice / usdRate) : minUsd;
    if (minUsd === maxUsd) return `$${minUsd.toLocaleString()}`;
    return `$${minUsd.toLocaleString()} - $${maxUsd.toLocaleString()}`;
  }
  if (p.basePrice !== null) {
    return `$${Math.ceil(p.basePrice / usdRate).toLocaleString()}`;
  }
  return null;
}

function getEffectivePrice(p: ProductItem): number {
  return p.minPrice ?? p.basePrice ?? 0;
}

function formatCostRange(p: ProductItem): string | null {
  if (p.variantsCount > 0 && p.minCostPrice !== undefined && p.minCostPrice !== null) {
    if (p.minCostPrice === p.maxCostPrice || p.maxCostPrice === null || p.maxCostPrice === undefined) {
      return `${p.minCostPrice.toLocaleString()} ج.م`;
    }
    return `${p.minCostPrice.toLocaleString()} - ${p.maxCostPrice.toLocaleString()} ج.م`;
  }
  if (p.costPrice !== undefined && p.costPrice !== null) {
    return `${p.costPrice.toLocaleString()} ج.م`;
  }
  return null;
}

export default function ProductsPage() {
  const router = useRouter();
  const [me, setMe] = useState<Employee | null>(null);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [bundlesCount, setBundlesCount] = useState(0);
  const [categoriesCount, setCategoriesCount] = useState(0);
  const [usdRate, setUsdRate] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("newest");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProductItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canEdit = me?.roleKey === "gm" || me?.roleKey === "production";
  const [showImport, setShowImport] = useState(false);

  async function loadProducts(q?: string, cat?: string) {
    const token = getStoredToken();
    if (!token) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (q?.trim()) qs.set("q", q.trim());
      if (cat?.trim()) qs.set("category", cat.trim());
      const [res, bunRes, catRes] = await Promise.all([
        fetch(`${API_URL}/api/products?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/products/bundles`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/products/categories`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (res.status === 403) {
        router.replace("/workspace");
        return;
      }
      if (!res.ok) throw new Error("تعذر تحميل كتالوج المنتجات");
      setProducts(await res.json());
      if (bunRes.ok) {
        const b = await bunRes.json();
        setBundlesCount(Array.isArray(b) ? b.length : 0);
      }
      if (catRes.ok) {
        const c = await catRes.json();
        setCategoriesCount(Array.isArray(c) ? c.length : 0);
      }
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
    void loadProducts();
    void fetchExchangeRate()
      .then((r) => setUsdRate(r.record.adjustedRate))
      .catch(() => {});
  }, [router]);

  async function handleConfirmDelete() {
    const token = getStoredToken();
    if (!token || !deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/products/${deleteTarget.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "فشل حذف المنتج");
      setDeleteTarget(null);
      toast(`تم حذف المنتج "${deleteTarget.name}" بنجاح`, "success");
      await loadProducts(search, categoryFilter);
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حذف المنتج");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  const categories = useMemo(
    () =>
      Array.from(
        new Set(products.map((p) => p.category).filter((c): c is string => Boolean(c))),
      ),
    [products],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = products.filter((p) => {
      const matchCat = !categoryFilter || p.category === categoryFilter;
      if (!matchCat) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.productCode || "").toLowerCase().includes(q) ||
        (p.category || "").toLowerCase().includes(q) ||
        (p.notes || "").toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    if (sortBy === "price_asc") {
      sorted.sort((a, b) => getEffectivePrice(a) - getEffectivePrice(b));
    } else if (sortBy === "price_desc") {
      sorted.sort((a, b) => getEffectivePrice(b) - getEffectivePrice(a));
    } else if (sortBy === "name") {
      sorted.sort((a, b) => a.name.localeCompare(b.name, "ar"));
    }
    return sorted;
  }, [products, search, categoryFilter, sortBy]);

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-amber-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
            <span>🪑</span>
            <span>
              {canEdit
                ? "إدارة الإنتاج والمنتجات والمتغيرات"
                : "كتالوج المنتجات والمتغيرات (معاينة للمبيعات)"}
            </span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            المنتجات والمقاسات والألوان والأسعار
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            استعراض المنتجات، الألوان، ألوان الجلد، المقاسات، والأسعار بالجنيه والدولار الاسترشادي.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            href="/catalog/bundles"
            className="px-4 py-3 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 font-bold text-xs sm:text-sm border border-indigo-400/30 transition"
          >
            🎁 الباكدجات والأطقم
          </Link>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() =>
              exportToExcelCsv(
                `products-${new Date().toISOString().slice(0, 10)}`,
                [
                  "الكود",
                  "اسم المنتج",
                  "الفئة",
                  "عدد المتغيرات",
                  "السعر (ج.م)",
                  "السعر الاسترشادي ($)",
                  "ملاحظات",
                ],
                filtered.map((p) => [
                  p.productCode || "",
                  p.name,
                  p.category || "",
                  p.variantsCount,
                  formatEgpRange(p),
                  formatUsdRange(p, usdRate) || "",
                  p.notes || "",
                ]),
              )
            }
            className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs sm:text-sm border border-white/15 transition disabled:opacity-40"
          >
            📥 تصدير Excel
          </button>
          {canEdit && (
            <>
              <Link
                href="/catalog/categories"
                className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs sm:text-sm border border-white/15 transition"
              >
                🗂️ الأقسام والأكواد
              </Link>
              <button
                type="button"
                onClick={() => setShowImport(true)}
                className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs sm:text-sm border border-white/15 transition"
              >
                📤 استيراد Excel
              </button>
              <Link
                href="/catalog/products/new"
                className="px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs sm:text-sm shadow-md transition"
              >
                ➕ إضافة منتج جديد
              </Link>
            </>
          )}
        </div>
      </section>

      {error && <AlertBanner type="error" message={error} />}

      {/* Products & Production Hub KPIs */}
      {!loading && (
        <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-400">إجمالي المنتجات</div>
            <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">
              {products.length}
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-400">إجمالي المتغيرات</div>
            <div className="text-2xl font-black text-sky-600 dark:text-sky-400 mt-1">
              {products.reduce((s, p) => s + (p.variantsCount || 0), 0)}
            </div>
          </div>
          <Link
            href="/catalog/bundles"
            className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400/60 transition"
          >
            <div className="text-xs text-slate-400">الباكدجات والأطقم ↗</div>
            <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
              {bundlesCount}
            </div>
          </Link>
          <Link
            href={canEdit ? "/catalog/categories" : "/catalog/products"}
            className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-400/60 transition"
          >
            <div className="text-xs text-slate-400">
              الأقسام الرئيسية {canEdit ? "↗" : ""}
            </div>
            <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
              {categoriesCount}
            </div>
          </Link>
          <div className="col-span-2 lg:col-span-1 p-4 rounded-2xl bg-sky-50/70 dark:bg-sky-950/20 border border-sky-200 dark:border-sky-900/50">
            <div className="text-xs text-sky-700 dark:text-sky-300 font-bold">
              💱 سعر الدولار الاسترشادي
            </div>
            <div className="text-xl font-black text-sky-700 dark:text-sky-300 mt-1">
              {usdRate ? `${usdRate.toFixed(2)} ج.م` : "—"}
            </div>
          </div>
        </section>
      )}

      {/* Search, Sort & View Controls */}
      <section className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="🔍 ابحث باسم المنتج أو الكود (PRD-0001) أو الملاحظات..."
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
              <option value="name">الاسم: أ - ي</option>
            </select>
            <ViewToggle value={viewMode} onChange={setViewMode} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCategoryFilter("")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
              !categoryFilter
                ? "bg-amber-500 text-slate-950"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
            }`}
          >
            الكل ({products.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                categoryFilter === cat
                  ? "bg-amber-500 text-slate-950"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </section>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="🪑"
          title={search || categoryFilter ? "لا توجد نتائج مطابقة" : "لا توجد منتجات بعد"}
          description={search || categoryFilter ? "جرب تغيير كلمة البحث أو الفئة" : "ابدأ بإضافة أول منتج في الكتالوج"}
          actions={search || categoryFilter ? [] : [{ label: "إضافة منتج جديد", href: "/catalog/products/new", primary: true, icon: "➕" }]}
        />
      ) : viewMode === "table" ? (
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-x-auto">
          <table className="w-full text-right text-xs sm:text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 font-bold">
              <tr>
                <th className="p-3.5">المنتج</th>
                <th className="p-3.5">الكود</th>
                <th className="p-3.5">الفئة</th>
                <th className="p-3.5">المتغيرات</th>
                <th className="p-3.5">السعر (ج.م)</th>
                <th className="p-3.5">استرشادي ($)</th>
                {canEdit && <th className="p-3.5">التكلفة (ج.م)</th>}
                <th className="p-3.5">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((p) => {
                const usdText = formatUsdRange(p, usdRate);
                return (
                  <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="p-3.5 font-extrabold text-slate-900 dark:text-white">
                      <Link href={`/catalog/products/${p.id}`} className="hover:text-amber-500">
                        {p.name}
                      </Link>
                    </td>
                    <td className="p-3.5 font-mono text-xs text-slate-500">
                      {p.productCode || "—"}
                    </td>
                    <td className="p-3.5 text-slate-600 dark:text-slate-300">
                      {p.category || "—"}
                    </td>
                    <td className="p-3.5">
                      <span className="px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-xs font-bold">
                        {p.variantsCount}
                      </span>
                    </td>
                    <td className="p-3.5 font-black text-emerald-600 dark:text-emerald-400">
                      {formatEgpRange(p)}
                    </td>
                    <td className="p-3.5 font-black text-sky-600 dark:text-sky-400" dir="ltr">
                      {usdText || "—"}
                    </td>
                    {canEdit && (
                      <td className="p-3.5 font-bold text-rose-600 dark:text-rose-400">
                        {formatCostRange(p) || "—"}
                      </td>
                    )}
                    <td className="p-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          href={`/catalog/products/${p.id}`}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold"
                        >
                          معاينة
                        </Link>
                        {canEdit && (
                          <>
                            <Link
                              href={`/catalog/products/${p.id}/edit`}
                              className="px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-xs font-bold"
                            >
                              تعديل
                            </Link>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(p)}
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
          {filtered.map((p) => {
            const usdText = formatUsdRange(p, usdRate);
            return (
              <div
                key={p.id}
                className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs hover:border-amber-400/60 transition flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-center gap-4 min-w-0 flex-1">
                  <div className="h-20 w-20 rounded-xl bg-slate-100 dark:bg-slate-950 overflow-hidden shrink-0 flex items-center justify-center">
                    {p.imageUrl ? (
                      <button
                        type="button"
                        onClick={() => setLightboxSrc(p.imageUrl!)}
                        className="w-full h-full"
                      >
                        <img
                          src={p.imageUrl}
                          alt={p.name}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ) : (
                      <span className="text-2xl opacity-40">🪑</span>
                    )}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/catalog/products/${p.id}`}
                        className="text-base font-extrabold text-slate-900 dark:text-white hover:text-amber-500 truncate"
                      >
                        {p.name}
                      </Link>
                      {p.productCode && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-amber-600 dark:text-amber-400">
                          {p.productCode}
                        </span>
                      )}
                      {p.category && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {p.category}
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300">
                        {p.variantsCount} متغيرات
                      </span>
                    </div>
                    {p.notes && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                        {p.notes}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 shrink-0">
                  <div className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center gap-3">
                    <div>
                      <div className="text-[10px] text-slate-400">السعر</div>
                      <div className="font-black text-sm text-emerald-600 dark:text-emerald-400">
                        {formatEgpRange(p)}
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
                    {canEdit && formatCostRange(p) && (
                      <div className="pr-3 border-r border-slate-200 dark:border-slate-800">
                        <div className="text-[10px] text-slate-400">التكلفة</div>
                        <div className="font-black text-sm text-rose-600 dark:text-rose-400">
                          {formatCostRange(p)}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Link
                      href={`/catalog/products/${p.id}`}
                      className="px-3 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold"
                    >
                      👁️ معاينة
                    </Link>
                    {canEdit && (
                      <>
                        <Link
                          href={`/catalog/products/${p.id}/edit`}
                          className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-xs font-bold"
                        >
                          ✏️
                        </Link>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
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
          {filtered.map((p) => {
            const usdText = formatUsdRange(p, usdRate);
            return (
              <div
                key={p.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden flex flex-col justify-between hover:border-amber-400/60 transition"
              >
                <div>
                  <div className="relative h-48 bg-slate-100 dark:bg-slate-950 flex items-center justify-center overflow-hidden">
                    {p.imageUrl ? (
                      <button
                        type="button"
                        onClick={() => setLightboxSrc(p.imageUrl!)}
                        className="w-full h-full group"
                        title="اضغط لتكبير الصورة"
                      >
                        <img
                          src={p.imageUrl}
                          alt={p.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </button>
                    ) : (
                      <span className="text-4xl opacity-40">🪑</span>
                    )}
                    {p.productCode && (
                      <span className="absolute top-3 right-3 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-slate-900/80 text-amber-400 backdrop-blur-xs">
                        {p.productCode}
                      </span>
                    )}
                    {p.category && (
                      <span className="absolute top-3 left-3 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/90 dark:bg-slate-900/90 text-slate-800 dark:text-slate-200">
                        {p.category}
                      </span>
                    )}
                  </div>

                  <div className="p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-base font-extrabold text-slate-900 dark:text-white leading-snug">
                        {p.name}
                      </h2>
                      <span className="px-2.5 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-[11px] font-bold shrink-0">
                        {p.variantsCount} متغيرات
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-[10px] font-semibold text-slate-400">السعر الأساسي</div>
                        <div className="font-black text-sm text-emerald-600 dark:text-emerald-400 mt-0.5">
                          {formatEgpRange(p)}
                        </div>
                      </div>
                      {usdText && (
                        <div className="text-left pl-1 border-r border-slate-200 dark:border-slate-800 pr-3">
                          <div className="text-[10px] font-semibold text-slate-400">بالدولار (استرشادي)</div>
                          <div className="font-black text-sm text-sky-600 dark:text-sky-400 mt-0.5" dir="ltr">
                            {usdText}
                          </div>
                        </div>
                      )}
                    </div>
                    {canEdit && formatCostRange(p) && (
                      <div className="px-3 py-1.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/50 flex items-center justify-between text-xs">
                        <span className="text-rose-700 dark:text-rose-300 font-semibold">التكلفة / التوريد</span>
                        <span className="font-black text-rose-700 dark:text-rose-400">{formatCostRange(p)}</span>
                      </div>
                    )}

                    {p.notes && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                        {p.notes}
                      </p>
                    )}
                  </div>
                </div>

                <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Link
                      href={`/catalog/products/${p.id}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-bold transition shadow-xs"
                    >
                      <span>👁️</span>
                      <span>معاينة</span>
                    </Link>
                    {canEdit && (
                      <Link
                        href={`/inventory/products/${p.id}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-100 transition"
                        title="التحكم في كميات المخزون"
                      >
                        <span>📦</span>
                        <span>الكميات</span>
                      </Link>
                    )}
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-1.5">
                      <Link
                        href={`/catalog/products/${p.id}/edit`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-950/80 text-amber-700 dark:text-amber-300 text-xs font-bold transition"
                      >
                        <span>✏️</span>
                        <span>تعديل</span>
                      </Link>
                      <button
                        onClick={() => setDeleteTarget(p)}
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
        alt="صورة المنتج"
        onClose={() => setLightboxSrc(null)}
      />

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="تأكيد حذف المنتج"
        message={`هل أنت متأكد من حذف "${deleteTarget?.name}" وجميع متغيراته؟`}
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      <BulkImportModal
        type="products"
        open={showImport}
        onClose={() => setShowImport(false)}
        onSuccess={() => void loadProducts()}
      />
    </main>
  );
}
