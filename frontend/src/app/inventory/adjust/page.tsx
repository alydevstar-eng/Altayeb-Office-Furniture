"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { SearchableSelect } from "@/components/SearchableSelect";
import {
  API_URL,
  clearStoredAuth,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";

interface WarehouseItem {
  id: number;
  code: string | null;
  name: string;
  totalUnits: number;
  shortageCount: number;
}

interface ProductSummary {
  id: number;
  name: string;
  productCode: string | null;
  category: string | null;
  imageUrl: string | null;
  variantsCount: number;
}

interface BundleSummary {
  id: number;
  name: string;
  bundleCode: string | null;
  category: string | null;
  imageUrl: string | null;
  variantsCount: number;
  bundlePrice: number;
  minPrice: number | null;
  maxPrice: number | null;
}

interface StockRow {
  id: number;
  warehouseId: number;
  productId: number;
  variantId: number | null;
  quantity: number;
  minStock: number;
}

function UnifiedInventoryControlContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialWarehouseId = searchParams.get("warehouseId");
  const initialTab = searchParams.get("tab") === "bundles" ? "bundles" : "products";

  const [activeTab, setActiveTab] = useState<"products" | "bundles">(initialTab);
  const [warehouses, setWarehouses] = useState<WarehouseItem[]>([]);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>(
    initialWarehouseId || "",
  );
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [bundles, setBundles] = useState<BundleSummary[]>([]);
  const [stocks, setStocks] = useState<StockRow[]>([]);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [stockFilter, setStockFilter] = useState<"all" | "low" | "in_stock">(
    "all",
  );

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStocksForWarehouse = useCallback(async (whId: string) => {
    const token = getStoredToken();
    if (!token || !whId) {
      setStocks([]);
      return;
    }
    const res = await fetch(
      `${API_URL}/api/inventory/stocks?warehouseId=${whId}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (res.ok) {
      setStocks(await res.json());
    }
  }, []);

  const loadInitial = useCallback(async () => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (user.roleKey !== "production" && user.roleKey !== "gm") {
      router.replace("/inventory");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const [ovRes, prodRes, bundleRes] = await Promise.all([
        fetch(`${API_URL}/api/inventory/overview`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/products`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/products/bundles`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (ovRes.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!ovRes.ok) throw new Error("تعذر تحميل بيانات المخازن");
      const ov = await ovRes.json();
      const whs: WarehouseItem[] = ov.warehouses || [];
      setWarehouses(whs);

      const chosenWh =
        initialWarehouseId && whs.some((w) => String(w.id) === initialWarehouseId)
          ? initialWarehouseId
          : whs[0]
            ? String(whs[0].id)
            : "";
      setSelectedWarehouseId(chosenWh);
      if (chosenWh) {
        await loadStocksForWarehouse(chosenWh);
      }

      if (prodRes.ok) setProducts(await prodRes.json());
      if (bundleRes.ok) setBundles(await bundleRes.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر تحميل البيانات");
    } finally {
      setLoading(false);
    }
  }, [initialWarehouseId, loadStocksForWarehouse, router]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    if (selectedWarehouseId) {
      void loadStocksForWarehouse(selectedWarehouseId);
    }
  }, [selectedWarehouseId, loadStocksForWarehouse]);

  const categories = useMemo(() => {
    const list =
      activeTab === "products"
        ? products.map((p) => p.category)
        : bundles.map((b) => b.category);
    return Array.from(new Set(list.filter(Boolean) as string[]));
  }, [activeTab, products, bundles]);

  const productStats = useMemo(() => {
    const map = new Map<number, { totalQty: number; hasLow: boolean }>();
    for (const s of stocks) {
      const prev = map.get(s.productId) || { totalQty: 0, hasLow: false };
      prev.totalQty += Number(s.quantity || 0);
      if (s.quantity <= s.minStock) prev.hasLow = true;
      map.set(s.productId, prev);
    }
    return map;
  }, [stocks]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== "all" && p.category !== categoryFilter) return false;
      const st = productStats.get(p.id) || { totalQty: 0, hasLow: false };
      if (stockFilter === "low" && !st.hasLow) return false;
      if (stockFilter === "in_stock" && st.totalQty <= 0) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.productCode || "").toLowerCase().includes(q) ||
        (p.category || "").toLowerCase().includes(q)
      );
    });
  }, [products, categoryFilter, stockFilter, search, productStats]);

  const filteredBundles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bundles.filter((b) => {
      if (categoryFilter !== "all" && b.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        (b.bundleCode || "").toLowerCase().includes(q) ||
        (b.category || "").toLowerCase().includes(q)
      );
    });
  }, [bundles, categoryFilter, search]);

  const activeWarehouse = warehouses.find(
    (w) => String(w.id) === selectedWarehouseId,
  );

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            <span>⚙️</span>
            <span>قسم الإنتاج والإدارة — التحكم الشامل في المخزون</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            التحكم في كميات المنتجات وتوريد الباكدجات
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            منصة موحدة لإدارة أرصدة المنتجات ومتغيراتها (زيادة / صرف / تسوية) أو توريد باكدج كامل لزيادة مكوناته دفعة واحدة.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            href="/inventory/movements"
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/15 transition"
          >
            📜 سجل الحركات والملاحظات
          </Link>
          <Link
            href="/inventory"
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-black transition"
          >
            ← مركز المخازن
          </Link>
        </div>
      </section>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : warehouses.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
          لا توجد مخازن مسجلة حتى الآن.
        </div>
      ) : (
        <>
          {/* Mode Tabs: Products vs Bundles */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setActiveTab("products");
                setCategoryFilter("all");
              }}
              className={`px-5 py-3 rounded-2xl text-xs sm:text-sm font-black transition flex items-center gap-2 ${
                activeTab === "products"
                  ? "bg-amber-500 text-slate-950 shadow-md"
                  : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-amber-400"
              }`}
            >
              <span>🪑</span>
              <span>المنتجات والمتغيرات ({products.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("bundles");
                setCategoryFilter("all");
              }}
              className={`px-5 py-3 rounded-2xl text-xs sm:text-sm font-black transition flex items-center gap-2 ${
                activeTab === "bundles"
                  ? "bg-emerald-600 text-white shadow-md"
                  : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-emerald-400"
              }`}
            >
              <span>🎁</span>
              <span>توريد الباكدجات والأطقم ({bundles.length})</span>
            </button>
          </div>

          {/* Warehouse selector & Filters */}
          <section className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                  المخزن المستهدف *
                </label>
                <SearchableSelect
                  value={selectedWarehouseId}
                  onChange={setSelectedWarehouseId}
                  options={warehouses.map((w) => ({
                    value: String(w.id),
                    label: w.name,
                    subLabel: w.code || undefined,
                  }))}
                  placeholder="اختر المخزن..."
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                  {activeTab === "products"
                    ? "بحث عن منتج رئيسي"
                    : "بحث عن باكدج أو طقم"}
                </label>
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="الاسم أو الكود..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                  القسم
                </label>
                <SearchableSelect
                  value={categoryFilter}
                  onChange={setCategoryFilter}
                  options={[
                    { value: "all", label: "جميع الأقسام" },
                    ...categories.map((c) => ({ value: c, label: c })),
                  ]}
                  placeholder="القسم..."
                />
              </div>

              {activeTab === "products" && (
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                    حالة الرصيد
                  </label>
                  <SearchableSelect
                    value={stockFilter}
                    onChange={(v) =>
                      setStockFilter(v as "all" | "low" | "in_stock")
                    }
                    options={[
                      { value: "all", label: "الكل" },
                      { value: "in_stock", label: "المتوفر فقط" },
                      { value: "low", label: "أصناف في حالة عجز" },
                    ]}
                    placeholder="الحالة..."
                  />
                </div>
              )}
            </div>

            {activeWarehouse && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  المخزن النشط:{" "}
                  <strong className="text-slate-900 dark:text-white">
                    {activeWarehouse.name}
                  </strong>
                </span>
                <span>
                  {activeTab === "products"
                    ? `عدد المنتجات: ${filteredProducts.length}`
                    : `عدد الباكدجات: ${filteredBundles.length}`}
                </span>
              </div>
            )}
          </section>

          {/* Products List */}
          {activeTab === "products" ? (
            <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredProducts.map((p) => {
                const st = productStats.get(p.id) || {
                  totalQty: 0,
                  hasLow: false,
                };
                return (
                  <div
                    key={p.id}
                    className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between gap-4 hover:border-amber-400/70 transition"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="h-16 w-16 rounded-xl bg-slate-100 dark:bg-slate-950 overflow-hidden flex items-center justify-center shrink-0">
                        {p.imageUrl ? (
                          <img
                            src={p.imageUrl}
                            alt={p.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-2xl opacity-50">🪑</span>
                        )}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h2 className="text-base font-extrabold text-slate-900 dark:text-white truncate">
                            {p.name}
                          </h2>
                          {p.productCode && (
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                              {p.productCode}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span>المتغيرات: {p.variantsCount}</span>
                          <span>•</span>
                          <span>
                            الرصيد:{" "}
                            <strong className="text-emerald-600 dark:text-emerald-400">
                              {st.totalQty} قطعة
                            </strong>
                          </span>
                          {st.hasLow && (
                            <span className="px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 text-[11px] font-bold">
                              يوجد عجز
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                      <Link
                        href={`/catalog/products/${p.id}`}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-200 transition"
                      >
                        <span>👁️</span>
                        <span>معاينة</span>
                      </Link>
                      <Link
                        href={`/inventory/products/${p.id}?warehouseId=${selectedWarehouseId}`}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition shadow-xs"
                      >
                        <span>⚙️</span>
                        <span>إدارة كميات المتغيرات</span>
                      </Link>
                    </div>
                  </div>
                );
              })}
            </section>
          ) : (
            /* Bundles Supply Section */
            <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredBundles.map((b) => (
                <div
                  key={b.id}
                  className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between gap-4 hover:border-emerald-400/70 transition"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="h-16 w-16 rounded-xl bg-slate-100 dark:bg-slate-950 overflow-hidden flex items-center justify-center shrink-0">
                      {b.imageUrl ? (
                        <img
                          src={b.imageUrl}
                          alt={b.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-2xl opacity-50">🎁</span>
                      )}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h2 className="text-base font-extrabold text-slate-900 dark:text-white truncate">
                          {b.name}
                        </h2>
                        {b.bundleCode && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                            {b.bundleCode}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        {b.category && <span>{b.category} •</span>}
                        <span>{b.variantsCount} متغيرات</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <Link
                      href={`/catalog/bundles/${b.id}`}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-200 transition"
                    >
                      <span>👁️</span>
                      <span>معاينة الباكدج</span>
                    </Link>
                    <Link
                      href={`/inventory/bundles/${b.id}?warehouseId=${selectedWarehouseId}`}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition shadow-xs"
                    >
                      <span>🎁</span>
                      <span>توريد باكدج كامل للمخزن</span>
                    </Link>
                  </div>
                </div>
              ))}
            </section>
          )}
        </>
      )}
    </main>
  );
}

export default function InventoryAdjustPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-7xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <UnifiedInventoryControlContent />
    </Suspense>
  );
}
