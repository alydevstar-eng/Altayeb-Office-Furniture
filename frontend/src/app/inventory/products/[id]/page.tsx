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

interface WarehouseItem {
  id: number;
  code: string | null;
  name: string;
}

interface ProductDetail {
  id: number;
  name: string;
  productCode: string | null;
  category: string | null;
  imageUrl: string | null;
  basePrice: number | null;
}

interface ProductVariant {
  id: number;
  sku: string | null;
  color: string | null;
  leatherColor: string | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  price: number;
}

interface StockRow {
  id: number;
  warehouseId: number;
  warehouseName: string;
  productId: number;
  variantId: number | null;
  quantity: number;
  minStock: number;
}

interface MovementRow {
  id: number;
  warehouseName: string;
  variantSku: string | null;
  color: string | null;
  movementType: string;
  quantity: number;
  previousQty: number;
  newQty: number;
  notes: string | null;
  createdByName: string | null;
  createdAt: string;
}

interface VariantDraft {
  movementType: "in" | "out" | "adjust";
  quantity: string;
  minStock: string;
  notes: string;
}

function ProductStockControlContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialWarehouseId = searchParams.get("warehouseId");
  const initialMode = searchParams.get("mode");

  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseItem[]>([]);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>(
    initialWarehouseId || "",
  );
  const [allStocks, setAllStocks] = useState<StockRow[]>([]);
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, VariantDraft>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [defaultMode, setDefaultMode] = useState<"in" | "out" | "adjust">(
    initialMode === "adjust" ? "out" : "in",
  );

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (user.roleKey !== "production" && user.roleKey !== "gm") {
      router.replace(`/catalog/products/${params.id}`);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const [prodRes, ovRes, stocksRes, movRes] = await Promise.all([
        fetch(`${API_URL}/api/products/${params.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/inventory/overview`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/inventory/stocks?productId=${params.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/inventory/movements?productId=${params.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (prodRes.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!prodRes.ok) throw new Error("تعذر تحميل بيانات المنتج");
      const prodJson = await prodRes.json();
      setProduct(prodJson.product);
      setVariants(prodJson.variants || []);

      if (ovRes.ok) {
        const ov = await ovRes.json();
        const whs: WarehouseItem[] = ov.warehouses || [];
        setWarehouses(whs);
        setSelectedWarehouseId((prev) => {
          if (prev && whs.some((w) => String(w.id) === prev)) return prev;
          if (
            initialWarehouseId &&
            whs.some((w) => String(w.id) === initialWarehouseId)
          ) {
            return initialWarehouseId;
          }
          return whs[0] ? String(whs[0].id) : "";
        });
      }

      if (stocksRes.ok) {
        setAllStocks(await stocksRes.json());
      }
      if (movRes.ok) {
        const movs: MovementRow[] = await movRes.json();
        setMovements(movs.slice(0, 20));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ في تحميل البيانات");
    } finally {
      setLoading(false);
    }
  }, [initialWarehouseId, params.id, router]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const warehouseTotals = useMemo(() => {
    const map = new Map<number, number>();
    for (const s of allStocks) {
      map.set(
        s.warehouseId,
        (map.get(s.warehouseId) || 0) + Number(s.quantity || 0),
      );
    }
    return map;
  }, [allStocks]);

  const totalAcrossAllWarehouses = useMemo(
    () => allStocks.reduce((sum, s) => sum + Number(s.quantity || 0), 0),
    [allStocks],
  );

  const selectedWarehouseStocks = useMemo(() => {
    const map = new Map<number, StockRow>();
    for (const s of allStocks) {
      if (String(s.warehouseId) === selectedWarehouseId) {
        map.set(s.variantId ?? 0, s);
      }
    }
    return map;
  }, [allStocks, selectedWarehouseId]);

  const variantGlobalTotals = useMemo(() => {
    const map = new Map<number, number>();
    for (const s of allStocks) {
      const k = s.variantId ?? 0;
      map.set(k, (map.get(k) || 0) + Number(s.quantity || 0));
    }
    return map;
  }, [allStocks]);

  function getDraft(key: string, currentMin: number): VariantDraft {
    return (
      drafts[key] || {
        movementType: defaultMode,
        quantity: "1",
        minStock: String(currentMin ?? 0),
        notes: "",
      }
    );
  }

  function updateDraft(
    key: string,
    currentMin: number,
    patch: Partial<VariantDraft>,
  ) {
    setDrafts((prev) => ({
      ...prev,
      [key]: { ...getDraft(key, currentMin), ...patch },
    }));
  }

  function applyGlobalMode(mode: "in" | "out" | "adjust") {
    setDefaultMode(mode);
    setDrafts((prev) => {
      const next: Record<string, VariantDraft> = {};
      for (const [k, d] of Object.entries(prev)) {
        next[k] = { ...d, movementType: mode };
      }
      return next;
    });
  }

  async function submitAdjustment(
    variantId: number | null,
    currentMin: number,
    override?: Partial<VariantDraft>,
  ) {
    const token = getStoredToken();
    if (!token || !selectedWarehouseId || !product) return;

    const key = String(variantId ?? 0);
    const draft = { ...getDraft(key, currentMin), ...override };
    const qty = Number(draft.quantity);
    if (Number.isNaN(qty) || qty < 0) {
      setError("يرجى إدخال كمية صحيحة");
      return;
    }

    setSavingKey(key);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`${API_URL}/api/inventory/stock/adjust`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          warehouseId: Number(selectedWarehouseId),
          productId: product.id,
          variantId,
          movementType: draft.movementType,
          quantity: qty,
          minStock: Number(draft.minStock || 0),
          notes: draft.notes,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "فشل تحديث الكمية");

      setSuccess(
        `تم تحديث الرصيد بنجاح (السابق: ${body.previousQty} ← الحالي: ${body.newQty})`,
      );
      updateDraft(key, Number(draft.minStock || 0), { notes: "" });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل تحديث الكمية");
    } finally {
      setSavingKey(null);
    }
  }

  if (loading) {
    return (
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        <LoadingSkeleton rows={5} />
      </main>
    );
  }

  if (!product) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-16 space-y-4">
        <AlertBanner type="error" message={error || "المنتج غير موجود"} />
        <Link href="/inventory" className="text-sm font-bold text-amber-600">
          ← العودة للمخازن
        </Link>
      </main>
    );
  }

  const rows =
    variants.length > 0
      ? variants.map((v) => ({
          variantId: v.id,
          title:
            [
              v.color,
              v.leatherColor ? `جلد: ${v.leatherColor}` : null,
              v.lengthCm || v.widthCm || v.heightCm
                ? `${v.lengthCm ?? "-"}×${v.widthCm ?? "-"}×${v.heightCm ?? "-"} سم`
                : null,
            ]
              .filter(Boolean)
              .join(" • ") || `متغير #${v.id}`,
          sku: v.sku,
          price: v.price,
        }))
      : [
          {
            variantId: null as number | null,
            title: "المنتج الأساسي (بدون متغيرات)",
            sku: product.productCode,
            price: product.basePrice ?? 0,
          },
        ];

  const activeWarehouse = warehouses.find(
    (w) => String(w.id) === selectedWarehouseId,
  );

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      {/* Product Stock Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-cyan-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          <div className="h-20 w-20 rounded-2xl bg-slate-800 overflow-hidden flex items-center justify-center shrink-0 border border-slate-700">
            {product.imageUrl ? (
              <img
                src={product.imageUrl}
                alt={product.name}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-3xl opacity-60">🪑</span>
            )}
          </div>
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                إدارة كميات المتغيرات
              </span>
              {product.productCode && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-amber-500/20 text-amber-300">
                  {product.productCode}
                </span>
              )}
              {product.category && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/10 text-slate-200">
                  {product.category}
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-3xl font-black truncate">
              {product.name}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300">
              إجمالي المخزون بكل المخازن:{" "}
              <strong className="text-emerald-400">
                {totalAcrossAllWarehouses} قطعة
              </strong>{" "}
              • عدد المتغيرات: <strong>{rows.length}</strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href={`/catalog/products/${product.id}`}
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/15 transition"
          >
            👁️ صفحة المنتج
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
          {/* Warehouse Distribution Strip */}
          <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {warehouses.map((w) => {
              const qty = warehouseTotals.get(w.id) || 0;
              const isSelected = String(w.id) === selectedWarehouseId;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setSelectedWarehouseId(String(w.id))}
                  className={`p-3.5 rounded-2xl border text-right transition ${
                    isSelected
                      ? "bg-cyan-50 dark:bg-cyan-950/40 border-cyan-500 ring-2 ring-cyan-500/20"
                      : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-cyan-400"
                  }`}
                >
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
                    🏭 {w.name}
                  </div>
                  <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-1">
                    {qty} قطعة
                  </div>
                </button>
              );
            })}
          </section>

          {/* Controls Toolbar */}
          <section className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="w-full md:w-80">
              <label className="block text-xs font-bold text-slate-500 mb-1">
                المخزن النشط للتحكم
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

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-500 ml-1">
                وضع الحركة الافتراضي:
              </span>
              {(
                [
                  { id: "in", label: "➕ تزويد وزيادة", active: "bg-emerald-600 text-white" },
                  { id: "out", label: "➖ صرف / عجز", active: "bg-red-600 text-white" },
                  { id: "adjust", label: "⚖️ تسوية جردية", active: "bg-amber-500 text-slate-950" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => applyGlobalMode(tab.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-black transition ${
                    defaultMode === tab.id
                      ? tab.active
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </section>

          {/* Variants Control Cards */}
          <section className="space-y-4">
            <h2 className="text-base font-black text-slate-900 dark:text-white">
              متغيرات المنتج داخل: {activeWarehouse?.name}
            </h2>

            {rows.map((row) => {
              const key = String(row.variantId ?? 0);
              const stockRow = selectedWarehouseStocks.get(row.variantId ?? 0);
              const currentQty = stockRow?.quantity ?? 0;
              const currentMin = stockRow?.minStock ?? 0;
              const globalQty =
                variantGlobalTotals.get(row.variantId ?? 0) ?? 0;
              const draft = getDraft(key, currentMin);
              const qtyNum = Math.max(0, Number(draft.quantity || 0));
              const expectedQty =
                draft.movementType === "in"
                  ? currentQty + qtyNum
                  : draft.movementType === "out"
                    ? Math.max(0, currentQty - qtyNum)
                    : qtyNum;
              const isShortage = currentQty <= currentMin;
              const isSaving = savingKey === key;

              return (
                <div
                  key={key}
                  className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-base font-extrabold text-slate-900 dark:text-white">
                        {row.title}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        {row.sku && (
                          <span className="font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                            {row.sku}
                          </span>
                        )}
                        {row.price > 0 && (
                          <span className="font-bold text-emerald-600 dark:text-emerald-400">
                            {Number(row.price).toLocaleString()} ج.م
                          </span>
                        )}
                        <span>إجمالي كل المخازن: {globalQty}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`px-3 py-1 rounded-full font-black ${
                          isShortage
                            ? "bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300"
                            : "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                        }`}
                      >
                        الرصيد بالمخزن: {currentQty}
                      </span>
                      <span className="px-3 py-1 rounded-full bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 font-black">
                        المتوقع بعد التنفيذ: {expectedQty}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">
                        نوع الحركة
                      </label>
                      <select
                        value={draft.movementType}
                        onChange={(e) =>
                          updateDraft(key, currentMin, {
                            movementType: e.target.value as
                              | "in"
                              | "out"
                              | "adjust",
                          })
                        }
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-bold text-slate-900 dark:text-white"
                      >
                        <option value="in">➕ تزويد / زيادة</option>
                        <option value="out">➖ صرف / عجز</option>
                        <option value="adjust">⚖️ تسوية الرصيد</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">
                        الكمية
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={draft.quantity}
                        onChange={(e) =>
                          updateDraft(key, currentMin, {
                            quantity: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-bold text-slate-900 dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">
                        حد العجز (minStock)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={draft.minStock}
                        onChange={(e) =>
                          updateDraft(key, currentMin, {
                            minStock: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 mb-1">
                        ملاحظات الحركة
                      </label>
                      <input
                        type="text"
                        value={draft.notes}
                        onChange={(e) =>
                          updateDraft(key, currentMin, {
                            notes: e.target.value,
                          })
                        }
                        placeholder="مثال: توريد تشغيل / صرف عميل..."
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() =>
                          void submitAdjustment(row.variantId, currentMin)
                        }
                        className="flex-1 px-3.5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-black transition"
                      >
                        {isSaving ? "جاري..." : "تنفيذ"}
                      </button>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() =>
                          void submitAdjustment(row.variantId, currentMin, {
                            movementType: "in",
                            quantity: "1",
                            notes: "زيادة سريعة +1",
                          })
                        }
                        className="px-2.5 py-2.5 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-black"
                      >
                        +1
                      </button>
                      <button
                        type="button"
                        disabled={isSaving || currentQty <= 0}
                        onClick={() =>
                          void submitAdjustment(row.variantId, currentMin, {
                            movementType: "out",
                            quantity: "1",
                            notes: "صرف سريع -1",
                          })
                        }
                        className="px-2.5 py-2.5 rounded-xl bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 text-xs font-black disabled:opacity-40"
                      >
                        -1
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </section>

          {/* Product Movements History */}
          <section className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-4">
            <h2 className="text-base font-black text-slate-900 dark:text-white">
              📜 آخر حركات هذا المنتج ({movements.length})
            </h2>
            {movements.length === 0 ? (
              <p className="text-xs text-slate-500">
                لا توجد حركات مسجلة لهذا المنتج حتى الآن.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2.5 pl-3">المخزن</th>
                      <th className="py-2.5 pl-3">المتغير</th>
                      <th className="py-2.5 pl-3">النوع</th>
                      <th className="py-2.5 pl-3">الكمية</th>
                      <th className="py-2.5 pl-3">السابق ← الجديد</th>
                      <th className="py-2.5 pl-3">الملاحظات</th>
                      <th className="py-2.5">بواسطة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {movements.map((m) => (
                      <tr key={m.id}>
                        <td className="py-2.5 pl-3 font-bold text-slate-800 dark:text-slate-200">
                          {m.warehouseName}
                        </td>
                        <td className="py-2.5 pl-3 text-slate-500">
                          {m.color || m.variantSku || "الأساسي"}
                        </td>
                        <td className="py-2.5 pl-3">
                          <span
                            className={`px-2 py-0.5 rounded-full font-bold ${
                              m.movementType === "in"
                                ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                                : m.movementType === "out"
                                  ? "bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300"
                                  : "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
                            }`}
                          >
                            {m.movementType === "in"
                              ? "زيادة"
                              : m.movementType === "out"
                                ? "صرف/عجز"
                                : "تسوية"}
                          </span>
                        </td>
                        <td className="py-2.5 pl-3 font-black">{m.quantity}</td>
                        <td className="py-2.5 pl-3 font-mono">
                          {m.previousQty} ← {m.newQty}
                        </td>
                        <td className="py-2.5 pl-3 text-slate-500">
                          {m.notes || "—"}
                        </td>
                        <td className="py-2.5 text-slate-500">
                          {m.createdByName || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}

export default function InventoryProductDetailPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-7xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <ProductStockControlContent />
    </Suspense>
  );
}
