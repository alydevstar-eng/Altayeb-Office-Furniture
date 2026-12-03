"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { ViewToggle, type ViewMode } from "@/components/ViewToggle";
import { API_URL, clearStoredAuth, getStoredEmployee, getStoredToken } from "@/lib/api";
import { exportToExcelCsv } from "@/lib/export";

interface VariantCost {
  id: number;
  productId: number;
  sku: string | null;
  label: string;
  price: number;
  costPrice: number;
  profit: number;
  profitUsd: number;
  marginPct: number;
}

interface ProductCost {
  id: number;
  productCode: string | null;
  name: string;
  category: string | null;
  basePrice: number;
  costPrice: number;
  profit: number;
  profitUsd: number;
  marginPct: number;
  variants: VariantCost[];
}

interface BundleVariantCost {
  id: number;
  bundleId: number;
  sku: string | null;
  title: string;
  bundlePrice: number;
  costMode: "auto" | "manual";
  autoCostPrice: number;
  costPrice: number;
  manualCostPrice: number;
  profit: number;
  profitUsd: number;
  marginPct: number;
}

interface BundleCost {
  id: number;
  bundleCode: string | null;
  name: string;
  category: string | null;
  bundlePrice: number;
  costMode: "auto" | "manual";
  autoCostPrice: number;
  costPrice: number;
  manualCostPrice: number;
  profit: number;
  profitUsd: number;
  marginPct: number;
  variants: BundleVariantCost[];
}

type CostStatusFilter = "all" | "missing" | "negative" | "healthy";

function toUsdCeil(egp: number, rate: number): number {
  if (!rate || rate <= 0 || egp === 0) return 0;
  return egp > 0 ? Math.ceil(egp / rate) : -Math.ceil(Math.abs(egp) / rate);
}

function MarginBadge({ marginPct, costPrice }: { marginPct: number; costPrice: number }) {
  if (costPrice <= 0) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
        غير محدد
      </span>
    );
  }
  if (marginPct <= 0) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300">
        {marginPct}% (خسارة)
      </span>
    );
  }
  if (marginPct >= 25) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
        {marginPct}% ممتاز
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300">
      {marginPct}%
    </span>
  );
}

export default function SupplyCostsPage() {
  const router = useRouter();
  const [tab, setTab] = useState<"products" | "bundles">("products");
  const [statusFilter, setStatusFilter] = useState<CostStatusFilter>("all");
  const [usdRate, setUsdRate] = useState<number>(50);
  const [products, setProducts] = useState<ProductCost[]>([]);
  const [bundles, setBundles] = useState<BundleCost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("table");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [expandedProducts, setExpandedProducts] = useState<Record<number, boolean>>({});

  // Drafts
  const [productDrafts, setProductDrafts] = useState<Record<number, string>>({});
  const [variantDrafts, setVariantDrafts] = useState<Record<number, string>>({});
  const [bundleModeDrafts, setBundleModeDrafts] = useState<Record<number, "auto" | "manual">>({});
  const [bundleCostDrafts, setBundleCostDrafts] = useState<Record<number, string>>({});
  const [bvModeDrafts, setBvModeDrafts] = useState<Record<number, "auto" | "manual">>({});
  const [bvCostDrafts, setBvCostDrafts] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (!["gm", "production"].includes(user.roleKey)) {
      router.replace("/workspace");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/inventory/product-costs`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.message || "تعذر تحميل أسعار التوريد والتكلفة");
      }
      const data = await res.json();
      setUsdRate(Number(data.usdRate || 50));
      const pList: ProductCost[] = Array.isArray(data.products) ? data.products : [];
      const bList: BundleCost[] = Array.isArray(data.bundles) ? data.bundles : [];
      setProducts(pList);
      setBundles(bList);

      const pD: Record<number, string> = {};
      const vD: Record<number, string> = {};
      for (const p of pList) {
        pD[p.id] = String(p.costPrice ?? 0);
        for (const v of p.variants) {
          vD[v.id] = String(v.costPrice ?? 0);
        }
      }
      setProductDrafts(pD);
      setVariantDrafts(vD);

      const bMD: Record<number, "auto" | "manual"> = {};
      const bCD: Record<number, string> = {};
      const bvMD: Record<number, "auto" | "manual"> = {};
      const bvCD: Record<number, string> = {};
      for (const b of bList) {
        bMD[b.id] = b.costMode;
        bCD[b.id] = String(b.costMode === "manual" ? b.manualCostPrice : b.autoCostPrice);
        for (const bv of b.variants) {
          bvMD[bv.id] = bv.costMode;
          bvCD[bv.id] = String(bv.costMode === "manual" ? bv.manualCostPrice : bv.autoCostPrice);
        }
      }
      setBundleModeDrafts(bMD);
      setBundleCostDrafts(bCD);
      setBvModeDrafts(bvMD);
      setBvCostDrafts(bvCD);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveCost(
    key: string,
    payload: {
      productId?: number;
      variantId?: number;
      bundleId?: number;
      bundleVariantId?: number;
      costMode?: "auto" | "manual";
      costPrice: number;
    },
    label: string,
  ) {
    const token = getStoredToken();
    if (!token) return;
    setSavingKey(key);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`${API_URL}/api/inventory/product-costs`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.message || "تعذر حفظ سعر التوريد");
      }
      setSuccessMsg(`تم حفظ سعر التوريد لـ "${label}" بنجاح`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر الحفظ");
    } finally {
      setSavingKey(null);
    }
  }

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) if (p.category) set.add(p.category);
    for (const b of bundles) if (b.category) set.add(b.category);
    return Array.from(set).sort();
  }, [products, bundles]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter && p.category !== categoryFilter) return false;
      if (statusFilter === "missing") {
        const hasMissing = p.variants.length > 0 ? p.variants.some((v) => v.costPrice <= 0) : p.costPrice <= 0;
        if (!hasMissing) return false;
      } else if (statusFilter === "negative") {
        const hasNeg =
          p.variants.length > 0
            ? p.variants.some((v) => v.costPrice > 0 && v.profit <= 0)
            : p.costPrice > 0 && p.profit <= 0;
        if (!hasNeg) return false;
      } else if (statusFilter === "healthy") {
        const hasHealthy =
          p.variants.length > 0
            ? p.variants.some((v) => v.costPrice > 0 && v.marginPct >= 25)
            : p.costPrice > 0 && p.marginPct >= 25;
        if (!hasHealthy) return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.productCode || "").toLowerCase().includes(q) ||
        p.variants.some(
          (v) =>
            (v.sku || "").toLowerCase().includes(q) ||
            v.label.toLowerCase().includes(q),
        )
      );
    });
  }, [products, search, categoryFilter, statusFilter]);

  const filteredBundles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bundles.filter((b) => {
      if (categoryFilter && b.category !== categoryFilter) return false;
      if (statusFilter === "missing" && b.costPrice > 0) return false;
      if (statusFilter === "negative" && !(b.costPrice > 0 && b.profit <= 0)) return false;
      if (statusFilter === "healthy" && !(b.costPrice > 0 && b.marginPct >= 25)) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        (b.bundleCode || "").toLowerCase().includes(q) ||
        b.variants.some(
          (bv) =>
            (bv.sku || "").toLowerCase().includes(q) ||
            bv.title.toLowerCase().includes(q),
        )
      );
    });
  }, [bundles, search, categoryFilter, statusFilter]);

  const stats = useMemo(() => {
    let totalVariants = 0;
    let missing = 0;
    let negative = 0;
    let marginSum = 0;
    let marginCount = 0;
    for (const p of products) {
      totalVariants += p.variants.length;
      if (p.variants.length > 0) {
        for (const v of p.variants) {
          if (v.costPrice <= 0) missing++;
          else {
            if (v.profit <= 0) negative++;
            marginSum += v.marginPct;
            marginCount++;
          }
        }
      } else {
        if (p.costPrice <= 0) missing++;
        else {
          if (p.profit <= 0) negative++;
          marginSum += p.marginPct;
          marginCount++;
        }
      }
    }
    for (const b of bundles) {
      if (b.costPrice <= 0) missing++;
      else {
        if (b.profit <= 0) negative++;
        marginSum += b.marginPct;
        marginCount++;
      }
    }
    return {
      totalVariants,
      missing,
      negative,
      avgMargin: marginCount > 0 ? Number((marginSum / marginCount).toFixed(1)) : 0,
    };
  }, [products, bundles]);

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
            <span>💵</span>
            <span>الكتالوج — أسعار الشراء والتوريد (جنيه مصري)</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            مركز التحكم في أسعار التوريد والتكلفة
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
            إدارة متكاملة لتكاليف التوريد بالجنيه المصري لجميع المنتجات والمتغيرات والأطقم، مع صفحات معاينة وتعديل متقدمة ومحاكاة هوامش الربح.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/analytics/profits"
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black shadow transition"
          >
            📈 قسم الأرباح (التحليلات)
          </Link>
          <button
            type="button"
            onClick={() => {
              if (tab === "products") {
                const rows: (string | number)[][] = [];
                for (const p of filteredProducts) {
                  if (p.variants.length > 0) {
                    for (const v of p.variants) {
                      rows.push([
                        v.sku || p.productCode || "",
                        `${p.name} — ${v.label}`,
                        p.category || "",
                        v.price,
                        toUsdCeil(v.price, usdRate),
                        v.costPrice,
                        v.profit,
                        v.profitUsd,
                        `${v.marginPct}%`,
                      ]);
                    }
                  } else {
                    rows.push([
                      p.productCode || "",
                      p.name,
                      p.category || "",
                      p.basePrice,
                      toUsdCeil(p.basePrice, usdRate),
                      p.costPrice,
                      p.profit,
                      p.profitUsd,
                      `${p.marginPct}%`,
                    ]);
                  }
                }
                exportToExcelCsv(
                  "supply-costs-products",
                  ["الكود", "المنتج / المتغير", "القسم", "سعر البيع ج.م", "سعر البيع $", "سعر التوريد ج.م", "الربح ج.م", "الربح $", "الهامش %"],
                  rows,
                );
              } else {
                exportToExcelCsv(
                  "supply-costs-bundles",
                  ["الكود", "الطقم", "طريقة التكلفة", "سعر البيع ج.م", "سعر البيع $", "التكلفة ج.م", "الربح ج.م", "الربح $", "الهامش %"],
                  filteredBundles.map((b) => [
                    b.bundleCode || "",
                    b.name,
                    b.costMode === "auto" ? "تلقائي من المكونات" : "سعر خاص",
                    b.bundlePrice,
                    toUsdCeil(b.bundlePrice, usdRate),
                    b.costPrice,
                    b.profit,
                    b.profitUsd,
                    `${b.marginPct}%`,
                  ]),
                );
              }
            }}
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/15"
          >
            📥 تصدير Excel
          </button>
        </div>
      </section>

      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {successMsg && (
        <AlertBanner type="success" message={successMsg} onDismiss={() => setSuccessMsg(null)} />
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="text-xs text-slate-500">المنتجات والمتغيرات والأطقم</div>
          <div className="text-xl font-black text-slate-900 dark:text-slate-100 mt-1">
            {products.length} منتج · {stats.totalVariants} متغير · {bundles.length} طقم
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="text-xs text-slate-500">متوسط هامش الربح</div>
          <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            {stats.avgMargin}%
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="text-xs text-slate-500">عناصر بدون سعر توريد</div>
          <div className={`text-xl font-black mt-1 ${stats.missing > 0 ? "text-amber-600" : "text-emerald-600"}`}>
            {stats.missing} عنصر
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="text-xs text-slate-500">هامش سالب / خسارة · الصرف</div>
          <div className="flex items-center justify-between mt-1">
            <span className={`text-xl font-black ${stats.negative > 0 ? "text-rose-600" : "text-slate-600 dark:text-slate-300"}`}>
              {stats.negative} عنصر
            </span>
            <span className="text-xs font-bold text-emerald-600">1$ ≈ {usdRate} ج.م</span>
          </div>
        </div>
      </div>

      {/* Status Quick Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold text-slate-500">حالة التكلفة:</span>
        {[
          { key: "all", label: "الكل" },
          { key: "missing", label: `بدون سعر توريد (${stats.missing})` },
          { key: "negative", label: `هامش سالب/صفر (${stats.negative})` },
          { key: "healthy", label: "هامش ممتاز (≥ 25%)" },
        ].map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setStatusFilter(f.key as CostStatusFilter)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
              statusFilter === f.key
                ? "bg-slate-900 text-white dark:bg-emerald-600 border-transparent"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:bg-slate-50"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Tabs + Search + ViewToggle */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab("products")}
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition ${
              tab === "products"
                ? "bg-amber-500 text-slate-950 border-amber-500"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800"
            }`}
          >
            🪑 المنتجات والمتغيرات ({filteredProducts.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("bundles")}
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition ${
              tab === "bundles"
                ? "bg-amber-500 text-slate-950 border-amber-500"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800"
            }`}
          >
            🎁 الأطقم والباكدجات ({filteredBundles.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بالاسم أو الكود أو SKU..."
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs w-56"
          />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="">كل الأقسام</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <ViewToggle value={viewMode} onChange={setViewMode} />
        </div>
      </div>

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : tab === "products" ? (
        viewMode === "table" ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="p-3">الكود / SKU</th>
                  <th className="p-3">المنتج / المتغير</th>
                  <th className="p-3">سعر البيع (ج.م / $)</th>
                  <th className="p-3">سعر التوريد (ج.م)</th>
                  <th className="p-3">الربح (ج.م / $)</th>
                  <th className="p-3">الهامش</th>
                  <th className="p-3">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredProducts.map((p) => {
                  const pCostVal = Number(productDrafts[p.id] ?? p.costPrice ?? 0);
                  const pProfit = Number((p.basePrice - pCostVal).toFixed(2));
                  const pProfitUsd = toUsdCeil(pProfit, usdRate);
                  const pMargin = p.basePrice > 0 ? Number(((pProfit / p.basePrice) * 100).toFixed(1)) : 0;
                  const isExpanded = expandedProducts[p.id] ?? true;

                  return (
                    <Fragment key={`p-${p.id}`}>
                      <tr className="bg-slate-50/40 dark:bg-slate-800/20">
                        <td className="p-3 font-mono font-bold text-amber-600">
                          <div className="flex items-center gap-1.5">
                            {p.variants.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedProducts((prev) => ({
                                    ...prev,
                                    [p.id]: !isExpanded,
                                  }))
                                }
                                className="w-5 h-5 rounded bg-slate-200 dark:bg-slate-700 text-[10px] font-black flex items-center justify-center"
                                title={isExpanded ? "طي المتغيرات" : "عرض المتغيرات"}
                              >
                                {isExpanded ? "−" : "+"}
                              </button>
                            )}
                            <span>{p.productCode || `#${p.id}`}</span>
                          </div>
                        </td>
                        <td className="p-3">
                          <Link
                            href={`/catalog/suppliers/product/${p.id}`}
                            className="font-bold text-slate-900 dark:text-slate-100 hover:text-amber-500"
                          >
                            {p.name}
                          </Link>
                          <div className="text-[11px] text-slate-500">
                            {p.category || "بدون قسم"}
                            {p.variants.length > 0 ? ` • ${p.variants.length} متغيرات` : ""}
                          </div>
                        </td>
                        <td className="p-3">
                          <div className="font-bold">{p.basePrice.toLocaleString("en-US")} ج.م</div>
                          <div className="text-[11px] text-emerald-600 font-semibold">
                            ≈ ${toUsdCeil(p.basePrice, usdRate).toLocaleString("en-US")}
                          </div>
                        </td>
                        <td className="p-3">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={productDrafts[p.id] ?? "0"}
                              onChange={(e) =>
                                setProductDrafts((d) => ({ ...d, [p.id]: e.target.value }))
                              }
                              className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-bold"
                            />
                            <button
                              type="button"
                              disabled={savingKey === `p-${p.id}`}
                              onClick={() =>
                                saveCost(
                                  `p-${p.id}`,
                                  { productId: p.id, costPrice: Number(productDrafts[p.id] || 0) },
                                  p.name,
                                )
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold"
                            >
                              {savingKey === `p-${p.id}` ? "..." : "حفظ"}
                            </button>
                          </div>
                        </td>
                        <td className="p-3">
                          <div className={`font-black ${pProfit >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                            {pProfit.toLocaleString("en-US")} ج.م
                          </div>
                          <div className={`text-[11px] font-bold ${pProfitUsd >= 0 ? "text-emerald-600/80" : "text-rose-500"}`}>
                            ≈ ${pProfitUsd.toLocaleString("en-US")}
                          </div>
                        </td>
                        <td className="p-3">
                          <MarginBadge marginPct={pMargin} costPrice={pCostVal} />
                        </td>
                        <td className="p-3">
                          <div className="flex items-center gap-1.5">
                            <Link
                              href={`/catalog/suppliers/product/${p.id}`}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white font-bold hover:opacity-90"
                            >
                              👁️ معاينة
                            </Link>
                            <Link
                              href={`/catalog/suppliers/product/${p.id}/edit`}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold hover:bg-amber-500/30"
                            >
                              ✏️ تعديل
                            </Link>
                          </div>
                        </td>
                      </tr>
                      {isExpanded &&
                        p.variants.map((v) => {
                          const vCostVal = Number(variantDrafts[v.id] ?? v.costPrice ?? 0);
                          const vProfit = Number((v.price - vCostVal).toFixed(2));
                          const vProfitUsd = toUsdCeil(vProfit, usdRate);
                          const vMargin = v.price > 0 ? Number(((vProfit / v.price) * 100).toFixed(1)) : 0;
                          return (
                            <tr key={`v-${v.id}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                              <td className="p-3 pr-8 font-mono text-[11px] text-slate-500">
                                ↳ {v.sku || `#${v.id}`}
                              </td>
                              <td className="p-3 text-slate-700 dark:text-slate-300">{v.label}</td>
                              <td className="p-3">
                                <div className="font-semibold">{v.price.toLocaleString("en-US")} ج.م</div>
                                <div className="text-[11px] text-emerald-600">
                                  ≈ ${toUsdCeil(v.price, usdRate).toLocaleString("en-US")}
                                </div>
                              </td>
                              <td className="p-3">
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    min={0}
                                    step="0.01"
                                    value={variantDrafts[v.id] ?? "0"}
                                    onChange={(e) =>
                                      setVariantDrafts((d) => ({ ...d, [v.id]: e.target.value }))
                                    }
                                    className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-bold"
                                  />
                                  <button
                                    type="button"
                                    disabled={savingKey === `v-${v.id}`}
                                    onClick={() =>
                                      saveCost(
                                        `v-${v.id}`,
                                        {
                                          productId: p.id,
                                          variantId: v.id,
                                          costPrice: Number(variantDrafts[v.id] || 0),
                                        },
                                        `${p.name} (${v.label})`,
                                      )
                                    }
                                    className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 dark:text-slate-950 hover:opacity-90 disabled:opacity-50 text-white font-bold"
                                  >
                                    {savingKey === `v-${v.id}` ? "..." : "حفظ"}
                                  </button>
                                </div>
                              </td>
                              <td className="p-3">
                                <div className={`font-black ${vProfit >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                                  {vProfit.toLocaleString("en-US")} ج.م
                                </div>
                                <div className={`text-[11px] font-bold ${vProfitUsd >= 0 ? "text-emerald-600/80" : "text-rose-500"}`}>
                                  ≈ ${vProfitUsd.toLocaleString("en-US")}
                                </div>
                              </td>
                              <td className="p-3">
                                <MarginBadge marginPct={vMargin} costPrice={vCostVal} />
                              </td>
                              <td className="p-3 text-[11px] text-slate-400">—</td>
                            </tr>
                          );
                        })}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className={viewMode === "grid" ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" : "space-y-3"}>
            {filteredProducts.map((p) => {
              const pCostVal = Number(productDrafts[p.id] ?? p.costPrice ?? 0);
              const pProfit = Number((p.basePrice - pCostVal).toFixed(2));
              const pProfitUsd = toUsdCeil(pProfit, usdRate);
              return (
                <div
                  key={p.id}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-mono font-bold text-amber-600">
                        {p.productCode || `#${p.id}`}
                      </div>
                      <Link href={`/catalog/suppliers/product/${p.id}`} className="font-black text-sm hover:text-amber-500">
                        {p.name}
                      </Link>
                      {p.category && <div className="text-[11px] text-slate-500">{p.category}</div>}
                    </div>
                    <div className="text-left text-xs">
                      <div className="font-bold">{p.basePrice.toLocaleString("en-US")} ج.م</div>
                      <div className="text-emerald-600 text-[11px]">
                        ≈ ${toUsdCeil(p.basePrice, usdRate).toLocaleString("en-US")}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={productDrafts[p.id] ?? "0"}
                      onChange={(e) => setProductDrafts((d) => ({ ...d, [p.id]: e.target.value }))}
                      className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-bold"
                    />
                    <button
                      type="button"
                      disabled={savingKey === `p-${p.id}`}
                      onClick={() =>
                        saveCost(
                          `p-${p.id}`,
                          { productId: p.id, costPrice: Number(productDrafts[p.id] || 0) },
                          p.name,
                        )
                      }
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                    >
                      حفظ
                    </button>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500">صافي الربح:</span>
                    <span className={`font-black ${pProfit >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                      {pProfit.toLocaleString("en-US")} ج.م (≈ ${pProfitUsd})
                    </span>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <Link
                      href={`/catalog/suppliers/product/${p.id}`}
                      className="flex-1 text-center py-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold"
                    >
                      👁️ معاينة التفاصيل
                    </Link>
                    <Link
                      href={`/catalog/suppliers/product/${p.id}/edit`}
                      className="flex-1 text-center py-1.5 rounded-xl bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-bold"
                    >
                      ✏️ تعديل متقدم
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* Bundles Tab */
        <div className={viewMode === "grid" ? "grid grid-cols-1 md:grid-cols-2 gap-4" : "space-y-4"}>
          {filteredBundles.map((b) => {
            const mode = bundleModeDrafts[b.id] ?? b.costMode;
            const effectiveCost =
              mode === "auto" ? b.autoCostPrice : Number(bundleCostDrafts[b.id] ?? b.manualCostPrice ?? 0);
            const profit = Number((b.bundlePrice - effectiveCost).toFixed(2));
            const profitUsd = toUsdCeil(profit, usdRate);
            const margin = b.bundlePrice > 0 ? Number(((profit / b.bundlePrice) * 100).toFixed(1)) : 0;

            return (
              <div
                key={b.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-mono font-bold text-indigo-600">
                      {b.bundleCode || `#${b.id}`}
                    </span>
                    <Link href={`/catalog/suppliers/bundle/${b.id}`} className="block text-base font-black hover:text-amber-500">
                      {b.name}
                    </Link>
                    {b.category && <div className="text-xs text-slate-500">{b.category}</div>}
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="text-left text-xs ml-2">
                      <div className="font-black text-sm">{b.bundlePrice.toLocaleString("en-US")} ج.م</div>
                      <div className="text-emerald-600 font-bold">
                        ≈ ${toUsdCeil(b.bundlePrice, usdRate).toLocaleString("en-US")}
                      </div>
                    </div>
                    <Link
                      href={`/catalog/suppliers/bundle/${b.id}`}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold"
                    >
                      👁️ معاينة
                    </Link>
                    <Link
                      href={`/catalog/suppliers/bundle/${b.id}/edit`}
                      className="px-2.5 py-1.5 rounded-xl bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-bold"
                    >
                      ✏️ تعديل
                    </Link>
                  </div>
                </div>

                {b.variants.length === 0 ? (
                  <div className="space-y-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setBundleModeDrafts((m) => ({ ...m, [b.id]: "auto" }))}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                          mode === "auto"
                            ? "bg-emerald-600 text-white border-emerald-600"
                            : "bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                        }`}
                      >
                        🧮 تلقائي من المكونات ({b.autoCostPrice.toLocaleString("en-US")} ج.م)
                      </button>
                      <button
                        type="button"
                        onClick={() => setBundleModeDrafts((m) => ({ ...m, [b.id]: "manual" }))}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                          mode === "manual"
                            ? "bg-amber-500 text-slate-950 border-amber-500"
                            : "bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                        }`}
                      >
                        ✏️ سعر توريد خاص
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        disabled={mode === "auto"}
                        value={mode === "auto" ? String(b.autoCostPrice) : bundleCostDrafts[b.id] ?? "0"}
                        onChange={(e) =>
                          setBundleCostDrafts((d) => ({ ...d, [b.id]: e.target.value }))
                        }
                        className="w-40 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-bold disabled:opacity-60"
                      />
                      <span className="text-xs text-slate-500">ج.م</span>
                      <button
                        type="button"
                        disabled={savingKey === `b-${b.id}`}
                        onClick={() =>
                          saveCost(
                            `b-${b.id}`,
                            {
                              bundleId: b.id,
                              costMode: mode,
                              costPrice: mode === "manual" ? Number(bundleCostDrafts[b.id] || 0) : b.autoCostPrice,
                            },
                            b.name,
                          )
                        }
                        className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                      >
                        {savingKey === `b-${b.id}` ? "..." : "حفظ"}
                      </button>
                      <div className="mr-auto flex items-center gap-2">
                        <MarginBadge marginPct={margin} costPrice={effectiveCost} />
                        <span className={`text-xs font-black ${profit >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                          {profit.toLocaleString("en-US")} ج.م (≈ ${profitUsd})
                        </span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {b.variants.map((bv) => {
                      const vMode = bvModeDrafts[bv.id] ?? bv.costMode;
                      const vCost =
                        vMode === "auto"
                          ? bv.autoCostPrice
                          : Number(bvCostDrafts[bv.id] ?? bv.manualCostPrice ?? 0);
                      const vProfit = Number((bv.bundlePrice - vCost).toFixed(2));
                      const vProfitUsd = toUsdCeil(vProfit, usdRate);
                      return (
                        <div
                          key={bv.id}
                          className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
                        >
                          <div className="flex justify-between text-xs font-bold">
                            <span>{bv.title}</span>
                            <span>{bv.bundlePrice.toLocaleString("en-US")} ج.م</span>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => setBvModeDrafts((m) => ({ ...m, [bv.id]: "auto" }))}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                                vMode === "auto"
                                  ? "bg-emerald-600 text-white border-emerald-600"
                                  : "bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                              }`}
                            >
                              🧮 تلقائي ({bv.autoCostPrice.toLocaleString("en-US")} ج.م)
                            </button>
                            <button
                              type="button"
                              onClick={() => setBvModeDrafts((m) => ({ ...m, [bv.id]: "manual" }))}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                                vMode === "manual"
                                  ? "bg-amber-500 text-slate-950 border-amber-500"
                                  : "bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                              }`}
                            >
                              ✏️ سعر خاص
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              disabled={vMode === "auto"}
                              value={vMode === "auto" ? String(bv.autoCostPrice) : bvCostDrafts[bv.id] ?? "0"}
                              onChange={(e) =>
                                setBvCostDrafts((d) => ({ ...d, [bv.id]: e.target.value }))
                              }
                              className="w-36 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-bold disabled:opacity-60"
                            />
                            <button
                              type="button"
                              disabled={savingKey === `bv-${bv.id}`}
                              onClick={() =>
                                saveCost(
                                  `bv-${bv.id}`,
                                  {
                                    bundleId: b.id,
                                    bundleVariantId: bv.id,
                                    costMode: vMode,
                                    costPrice: vMode === "manual" ? Number(bvCostDrafts[bv.id] || 0) : bv.autoCostPrice,
                                  },
                                  `${b.name} (${bv.title})`,
                                )
                              }
                              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                            >
                              حفظ
                            </button>
                            <span className={`text-xs font-bold mr-auto ${vProfit >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                              ربح: {vProfit.toLocaleString("en-US")} ج.م (≈ ${vProfitUsd})
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
