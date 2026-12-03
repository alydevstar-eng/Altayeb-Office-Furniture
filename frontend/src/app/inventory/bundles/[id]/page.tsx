"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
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

interface BundleItem {
  id: number;
  productId: number;
  productName: string;
  productCode: string | null;
  productImageUrl: string | null;
  variantId: number | null;
  variantSku: string | null;
  color: string | null;
  leatherColor: string | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  variantImageUrl: string | null;
  quantity: number;
}

interface BundleVariant {
  id: number;
  sku: string | null;
  title: string;
  bundlePrice: number;
  imageUrl: string | null;
  notes: string | null;
  items: BundleItem[];
}

interface BundleDetailPayload {
  bundle: {
    id: number;
    bundleCode: string | null;
    name: string;
    category: string | null;
    imageUrl: string | null;
  };
  variants: BundleVariant[];
}

interface WarehouseItem {
  id: number;
  code: string | null;
  name: string;
}

interface StockRow {
  productId: number;
  variantId: number | null;
  quantity: number;
}

function InventoryBundleIncreaseContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialVariantId = searchParams.get("variantId");
  const initialWarehouseId = searchParams.get("warehouseId");

  const [data, setData] = useState<BundleDetailPayload | null>(null);
  const [warehouses, setWarehouses] = useState<WarehouseItem[]>([]);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>(
    initialWarehouseId || "",
  );
  const [selectedVariantId, setSelectedVariantId] = useState<number | null>(
    initialVariantId ? Number(initialVariantId) : null,
  );
  const [stocks, setStocks] = useState<StockRow[]>([]);
  const [bundleCount, setBundleCount] = useState<string>("1");
  const [notes, setNotes] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<{
    bundleCount: number;
    variantTitle: string;
    warehouseName: string;
    updatedComponents: {
      productName: string;
      variantLabel: string;
      addedQty: number;
      previousQty: number;
      newQty: number;
    }[];
  } | null>(null);

  const loadStocks = useCallback(async (whId: string) => {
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

  const loadAll = useCallback(async () => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (user.roleKey !== "production" && user.roleKey !== "gm") {
      router.replace(`/catalog/bundles/${params.id}`);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const [bundleRes, whRes] = await Promise.all([
        fetch(`${API_URL}/api/products/bundles/${params.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/inventory/warehouses`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (bundleRes.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!bundleRes.ok) throw new Error("تعذر تحميل بيانات الباكدج");
      const json: BundleDetailPayload = await bundleRes.json();
      setData(json);

      if (json.variants.length > 0) {
        setSelectedVariantId((prev) =>
          prev && json.variants.some((v) => v.id === prev)
            ? prev
            : json.variants[0].id,
        );
      }

      if (whRes.ok) {
        const whs: WarehouseItem[] = await whRes.json();
        setWarehouses(whs);
        const chosenWh =
          initialWarehouseId &&
          whs.some((w) => String(w.id) === initialWarehouseId)
            ? initialWarehouseId
            : whs[0]
              ? String(whs[0].id)
              : "";
        setSelectedWarehouseId(chosenWh);
        if (chosenWh) {
          await loadStocks(chosenWh);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ في التحميل");
    } finally {
      setLoading(false);
    }
  }, [initialWarehouseId, loadStocks, params.id, router]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (selectedWarehouseId) {
      void loadStocks(selectedWarehouseId);
    }
  }, [selectedWarehouseId, loadStocks]);

  const stockMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of stocks) {
      m.set(`${s.productId}:${s.variantId ?? 0}`, Number(s.quantity || 0));
    }
    return m;
  }, [stocks]);

  const activeVariant = useMemo(
    () =>
      data?.variants.find((v) => v.id === selectedVariantId) ??
      data?.variants[0] ??
      null,
    [data, selectedVariantId],
  );

  const countNum = Math.max(0, Math.round(Number(bundleCount || 0)));

  async function handleIncreaseBundle(customCount?: number) {
    const token = getStoredToken();
    if (!token || !data || !activeVariant || !selectedWarehouseId) return;
    const finalCount = customCount ?? countNum;
    if (!finalCount || finalCount <= 0) {
      setError("يرجى إدخال عدد باكدجات صحيح أكبر من صفر");
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(
        `${API_URL}/api/inventory/stock/increase-bundle`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            warehouseId: Number(selectedWarehouseId),
            bundleId: data.bundle.id,
            bundleVariantId: activeVariant.id,
            bundleCount: finalCount,
            notes,
          }),
        },
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "فشل توريد الباكدج");

      setLastResult(body);
      setSuccess(
        `تم توريد ${finalCount} من "${data.bundle.name} — ${activeVariant.title}" وتحديث ${body.updatedComponents?.length ?? 0} مكون في "${body.warehouseName}" بنجاح!`,
      );
      setNotes("");
      setBundleCount("1");
      await loadStocks(selectedWarehouseId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل توريد الباكدج");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        <LoadingSkeleton rows={5} />
      </main>
    );
  }

  if (!data) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-16 space-y-4">
        <AlertBanner type="error" message={error || "الباكدج غير موجود"} />
        <Link href="/inventory" className="text-sm font-bold text-amber-600">
          ← العودة للمخازن
        </Link>
      </main>
    );
  }

  const { bundle, variants } = data;

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-7">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-emerald-950 to-teal-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          <div className="h-20 w-20 rounded-2xl bg-slate-800 overflow-hidden flex items-center justify-center shrink-0 border border-slate-700">
            {bundle.imageUrl ? (
              <img
                src={bundle.imageUrl}
                alt={bundle.name}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-3xl opacity-70">🎁</span>
            )}
          </div>
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                توريد طقم كامل ← زيادة المكونات آلياً
              </span>
              {bundle.bundleCode && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-amber-500/20 text-amber-300">
                  {bundle.bundleCode}
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-3xl font-black truncate">
              {bundle.name}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300">
              اختر متغير الطقم (مثل المقاس) وعدد الأطقم الواردة ليتم تزويد كل المنتجات المكونة له دفعة واحدة.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            href={`/catalog/bundles/${bundle.id}`}
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/15 transition"
          >
            👁️ تفاصيل الباكدج
          </Link>
          <Link
            href="/inventory/adjust?tab=bundles"
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-black transition"
          >
            ← التحكم في الكميات والباكدجات
          </Link>
        </div>
      </section>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />
      <AlertBanner
        type="success"
        message={success}
        onDismiss={() => setSuccess(null)}
      />

      {warehouses.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
          لا توجد مخازن مسجلة حتى الآن.
        </div>
      ) : (
        <>
          {/* Warehouse + Variant + Count Card */}
          <section className="bg-white dark:bg-slate-900 p-5 sm:p-7 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                  1. المخزن المستلم للباكدج *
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
                  2. اختر متغير الباكدج (المقاس / التوليفة) *
                </label>
                <div className="flex flex-wrap gap-2">
                  {variants.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedVariantId(v.id)}
                      className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold border transition ${
                        activeVariant?.id === v.id
                          ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                          : "bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-800 hover:border-emerald-400"
                      }`}
                    >
                      <span>{v.title}</span>
                      {v.sku && (
                        <span className="mr-1.5 font-mono opacity-80">
                          ({v.sku})
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end pt-4 border-t border-slate-100 dark:border-slate-800">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                  3. عدد الباكدجات الواردة *
                </label>
                <input
                  type="number"
                  min={1}
                  value={bundleCount}
                  onChange={(e) => setBundleCount(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-base font-black text-slate-900 dark:text-white"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {[1, 2, 5, 10].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setBundleCount(String(n))}
                      className="px-3 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-black hover:bg-emerald-100 transition"
                    >
                      +{n} طقم
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                  ملاحظات التوريد (اختياري)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="مثال: أمر تشغيل #402 / شحنة المصنع..."
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <button
                  type="button"
                  disabled={
                    submitting || !activeVariant || activeVariant.items.length === 0
                  }
                  onClick={() => void handleIncreaseBundle()}
                  className="w-full py-3 px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black text-sm shadow-md transition"
                >
                  {submitting
                    ? "جاري توريد المكونات..."
                    : `➕ تأكيد توريد ${countNum || 0} باكدج وتزويد المكونات`}
                </button>
              </div>
            </div>
          </section>

          {/* Live Component Translation Preview */}
          {activeVariant && (
            <section className="bg-white dark:bg-slate-900 p-5 sm:p-7 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                    🧩 معاينة ترجمة الباكدج إلى مكونات ({activeVariant.items.length} مكون)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    كل قطعة من المكونات التالية ستزيد بمقدار (كمية المكون × {countNum} باكدج)
                  </p>
                </div>
              </div>

              {activeVariant.items.length === 0 ? (
                <p className="text-sm text-amber-600 font-bold">
                  هذا المتغير لا يحتوي على مكونات بعد.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {activeVariant.items.map((item) => {
                    const key = `${item.productId}:${item.variantId ?? 0}`;
                    const currentQty = stockMap.get(key) ?? 0;
                    const addedQty = Number(item.quantity) * countNum;
                    const expectedQty = currentQty + addedQty;
                    const img = item.variantImageUrl || item.productImageUrl;
                    const variantMeta = [
                      item.color,
                      item.leatherColor ? `جلد: ${item.leatherColor}` : null,
                      item.lengthCm || item.widthCm || item.heightCm
                        ? `${item.lengthCm ?? "-"}×${item.widthCm ?? "-"}×${item.heightCm ?? "-"} سم`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" • ");

                    return (
                      <div
                        key={item.id}
                        className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center gap-4"
                      >
                        <div className="h-16 w-16 rounded-xl bg-slate-200 dark:bg-slate-900 overflow-hidden shrink-0 flex items-center justify-center">
                          {img ? (
                            <img
                              src={img}
                              alt={item.productName}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="text-2xl opacity-50">🪑</span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="font-extrabold text-sm text-slate-900 dark:text-white truncate">
                              {item.productName}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-slate-200 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-300">
                              {item.quantity} لكل طقم
                            </span>
                          </div>
                          {variantMeta && (
                            <div className="text-xs text-slate-500 truncate">
                              {variantMeta}
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-2 text-xs pt-1">
                            <span className="px-2.5 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold">
                              الحالي: {currentQty}
                            </span>
                            <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-black">
                              +{addedQty} قطعة
                            </span>
                            <span className="px-2.5 py-0.5 rounded-full bg-cyan-100 dark:bg-cyan-950/60 text-cyan-800 dark:text-cyan-300 font-black">
                              المتوقع: {expectedQty}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Last Operation Summary */}
          {lastResult && (
            <section className="bg-emerald-50/70 dark:bg-emerald-950/20 p-5 rounded-3xl border border-emerald-200 dark:border-emerald-800/60 space-y-3">
              <h3 className="text-sm font-black text-emerald-800 dark:text-emerald-300">
                ✅ ملخص آخر عملية توريد ({lastResult.bundleCount} × {lastResult.variantTitle} في {lastResult.warehouseName})
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                {lastResult.updatedComponents.map((c, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/70 dark:border-emerald-800/50 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-white truncate">
                        {c.productName}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {c.variantLabel}
                      </div>
                    </div>
                    <div className="text-left shrink-0 font-mono">
                      <span className="text-emerald-600 font-black">
                        +{c.addedQty}
                      </span>
                      <div className="text-[11px] text-slate-400">
                        {c.previousQty} ← {c.newQty}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}

export default function InventoryBundlePage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-7xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <InventoryBundleIncreaseContent />
    </Suspense>
  );
}
