"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { type FormEvent, Suspense, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { SearchableSelect } from "@/components/SearchableSelect";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";

interface ProductSummary {
  id: number;
  productCode: string | null;
  name: string;
}

interface VariantOption {
  id: number;
  sku: string | null;
  color: string | null;
  leatherColor: string | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
}

interface WarehouseDetailData {
  warehouse: {
    id: number;
    code: string | null;
    name: string;
    address: string | null;
    phone: string | null;
    managerName: string | null;
    notes: string | null;
    itemsCount: number;
    totalUnits: number;
    shortageCount: number;
  };
  stocks: {
    id: number;
    productId: number;
    productCode: string | null;
    productName: string;
    variantId: number | null;
    variantSku: string | null;
    color: string | null;
    leatherColor: string | null;
    quantity: number;
    minStock: number;
    status: string;
    notes: string | null;
  }[];
  bundlesAvailability: {
    bundleId: number;
    bundleName: string;
    variantId: number;
    variantSku: string | null;
    variantTitle: string;
    availableUnits: number;
    limitingItem: string | null;
  }[];
  movements: {
    id: number;
    productName: string;
    variantSku: string | null;
    movementType: string;
    quantityDelta: number;
    previousQty: number;
    newQty: number;
    notes: string | null;
    authorName: string | null;
    createdAt: string;
  }[];
}

function WarehouseDetailContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [me, setMe] = useState<Employee | null>(null);
  const [data, setData] = useState<WarehouseDetailData | null>(null);
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [variants, setVariants] = useState<VariantOption[]>([]);

  const [productId, setProductId] = useState("");
  const [variantId, setVariantId] = useState("");
  const [movementType, setMovementType] = useState<
    "increase" | "decrease" | "adjustment"
  >("increase");
  const [quantity, setQuantity] = useState("1");
  const [minStock, setMinStock] = useState("5");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const [searchStock, setSearchStock] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const canManageStock = me?.roleKey === "gm" || me?.roleKey === "production";

  async function loadAll() {
    const token = getStoredToken();
    if (!token) return;
    setLoading(true);
    try {
      const [whRes, prodRes] = await Promise.all([
        fetch(`${API_URL}/api/inventory/warehouses/${params.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/products`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (whRes.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!whRes.ok) throw new Error("تعذر تحميل بيانات المخزن");
      setData(await whRes.json());
      if (prodRes.ok) setProducts(await prodRes.json());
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
    setMe(user);
    void loadAll();
  }, [params.id, router]);

  async function loadVariantsForProduct(pid: string) {
    setProductId(pid);
    setVariantId("");
    setVariants([]);
    if (!pid) return;
    const token = getStoredToken();
    if (!token) return;
    const res = await fetch(`${API_URL}/api/products/${pid}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const json = await res.json();
      setVariants(json.variants || []);
    }
  }

  async function handleAdjustStock(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    setSaving(true);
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
          warehouseId: Number(params.id),
          productId: Number(productId),
          variantId: variantId ? Number(variantId) : null,
          movementType,
          quantity: Number(quantity),
          minStock: Number(minStock),
          notes,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "فشل تحديث الكمية");
      setNotes("");
      setSuccess(
        `تم تحديث المخزون بنجاح (الكمية السابقة: ${body.previousQty} ← الحالية: ${body.newQty})`,
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل تحديث الكمية");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="max-w-6xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
        جاري تحميل تفاصيل المخزن...
      </main>
    );
  }

  if (!data) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-16 space-y-4">
        <AlertBanner type="error" message={error || "المخزن غير موجود"} />
        <Link href="/inventory" className="text-sm font-bold text-amber-600">
          ← العودة للمخازن
        </Link>
      </main>
    );
  }

  const { warehouse, stocks, bundlesAvailability, movements } = data;
  const filteredStocks = stocks.filter((s) => {
    const q = searchStock.trim().toLowerCase();
    if (!q) return true;
    return (
      s.productName.toLowerCase().includes(q) ||
      (s.productCode || "").toLowerCase().includes(q) ||
      (s.variantSku || "").toLowerCase().includes(q) ||
      (s.color || "").toLowerCase().includes(q)
    );
  });

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
              🏭 {warehouse.name}
            </h1>
            {warehouse.code && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-cyan-100 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300">
                {warehouse.code}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {warehouse.address || "بدون عنوان"}
            {warehouse.managerName && ` • المسؤول: ${warehouse.managerName}`}
            {warehouse.phone && ` • 📞 ${warehouse.phone}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/inventory"
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
          >
            ← كل المخازن
          </Link>
          {(me?.roleKey === "production" || me?.roleKey === "gm") && (
            <Link
              href={`/inventory/adjust?warehouseId=${warehouse.id}`}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
            >
              ⚙️ التحكم الشامل بالكميات
            </Link>
          )}
          {me?.roleKey === "gm" && (
            <Link
              href={`/management/warehouses/${warehouse.id}/edit`}
              className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold"
            >
              تعديل المخزن
            </Link>
          )}
        </div>
      </div>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />
      <AlertBanner type="success" message={success} onDismiss={() => setSuccess(null)} />

      {/* KPIs */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">الأصناف المسجلة</div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            {warehouse.itemsCount}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">إجمالي القطع</div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            {warehouse.totalUnits}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">حالات العجز</div>
          <div className="text-2xl font-black text-red-600 dark:text-red-400 mt-1">
            {warehouse.shortageCount}
          </div>
        </div>
      </section>

      {/* Stock Adjustment Form (GM & Production ONLY) */}
      {canManageStock && (
        <form
          onSubmit={handleAdjustStock}
          className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4"
        >
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            تسجيل حركة مخزن (زيادة / عجز وصرف / تسوية كمية)
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <SearchableSelect
              value={productId}
              onChange={(pid) => void loadVariantsForProduct(pid)}
              required
              placeholder="— اختر المنتج —"
              searchPlaceholder="🔍 ابحث باسم المنتج أو الكود..."
              options={products.map((p) => ({
                value: String(p.id),
                label: p.name,
                sublabel: p.productCode || `#${p.id}`,
              }))}
            />

            <SearchableSelect
              value={variantId}
              onChange={setVariantId}
              disabled={!productId}
              allowClear
              placeholder={
                variants.length > 0 ? "— اختر المتغير —" : "المنتج الأساسي"
              }
              searchPlaceholder="🔍 ابحث باللون أو SKU..."
              options={variants.map((v) => ({
                value: String(v.id),
                label: [v.color, v.leatherColor].filter(Boolean).join(" / ") || "متغير",
                sublabel: v.sku || undefined,
              }))}
            />

            <SearchableSelect
              value={movementType}
              onChange={(v) =>
                setMovementType(v as "increase" | "decrease" | "adjustment")
              }
              options={[
                { value: "increase", label: "➕ زيادة / توريد للمخزن" },
                { value: "decrease", label: "➖ عجز / صرف من المخزن" },
                { value: "adjustment", label: "⚖️ تسوية (تعيين الرصيد الفعلي)" },
              ]}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-center">
            <input
              type="number"
              min={0}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              required
              placeholder="الكمية *"
              className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white font-bold"
            />
            <input
              type="number"
              min={0}
              value={minStock}
              onChange={(e) => setMinStock(e.target.value)}
              placeholder="حد العجز (افتراضي 5)"
              className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ملاحظات الحركة أو سبب العجز..."
              className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs sm:text-sm font-black transition"
            >
              {saving ? "جاري التنفيذ..." : "تنفيذ الحركة"}
            </button>
          </div>
        </form>
      )}

      {/* Stock Table */}
      <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            الكميات المتوفرة بالمخزن ({filteredStocks.length})
          </h2>
          <input
            type="text"
            value={searchStock}
            onChange={(e) => setSearchStock(e.target.value)}
            placeholder="🔍 ابحث بالمنتج أو الكود أو اللون..."
            className="w-full sm:w-72 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
          />
        </div>

        {filteredStocks.length === 0 ? (
          <p className="text-xs text-slate-400">لا توجد أصناف مسجلة في هذا المخزن.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-right">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400 text-xs">
                  <th className="py-2.5 pl-4">الكود / SKU</th>
                  <th className="py-2.5 pl-4">المنتج والمتغير</th>
                  <th className="py-2.5 pl-4">الكمية الحالية</th>
                  <th className="py-2.5 pl-4">حد العجز</th>
                  <th className="py-2.5 pl-4">الحالة</th>
                  <th className="py-2.5">ملاحظات</th>
                </tr>
              </thead>
              <tbody>
                {filteredStocks.map((s) => (
                  <tr
                    key={s.id}
                    className="border-b border-slate-100 dark:border-slate-800/60"
                  >
                    <td className="py-3 pl-4 font-mono text-xs font-bold text-amber-600 dark:text-amber-400">
                      {s.variantSku || s.productCode}
                    </td>
                    <td className="py-3 pl-4">
                      <Link
                        href={`/catalog/products/${s.productId}`}
                        className="font-bold text-slate-900 dark:text-white hover:underline"
                      >
                        {s.productName}
                      </Link>
                      {(s.color || s.leatherColor) && (
                        <div className="text-[11px] text-slate-400">
                          {[s.color, s.leatherColor].filter(Boolean).join(" • ")}
                        </div>
                      )}
                    </td>
                    <td className="py-3 pl-4 font-black text-base text-slate-900 dark:text-white">
                      {s.quantity}
                    </td>
                    <td className="py-3 pl-4 text-slate-500">{s.minStock}</td>
                    <td className="py-3 pl-4">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          s.status === "متوفر"
                            ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                            : "bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400"
                        }`}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td className="py-3 text-xs text-slate-500">
                      {s.notes || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Warehouse Bundle Availability */}
      {bundlesAvailability.length > 0 && (
        <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            توفر الباكدجات داخل هذا المخزن (محسوب آلياً)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {bundlesAvailability.map((b) => (
              <div
                key={b.variantId}
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {b.bundleName} — {b.variantTitle}
                  </div>
                  {b.limitingItem && (
                    <div className="text-[10px] text-red-500 truncate">
                      نقص: {b.limitingItem}
                    </div>
                  )}
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-black shrink-0 ${
                    b.availableUnits > 0
                      ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700"
                      : "bg-red-100 dark:bg-red-950/60 text-red-600"
                  }`}
                >
                  {b.availableUnits}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recent Movements (Production & GM only) */}
      {(me?.roleKey === "production" || me?.roleKey === "gm") && (
        <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            أحدث الحركات في هذا المخزن ({movements.length})
          </h2>
          {movements.length === 0 ? (
            <p className="text-xs text-slate-400">لا توجد حركات مسجلة بعد.</p>
          ) : (
            <div className="space-y-2">
              {movements.slice(0, 15).map((m) => (
                <div
                  key={m.id}
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {m.productName}
                    </span>
                    {m.variantSku && (
                      <span className="mr-1.5 font-mono text-slate-400">
                        ({m.variantSku})
                      </span>
                    )}
                    {m.notes && (
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        📝 {m.notes}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className={`font-black ${
                        m.quantityDelta >= 0 ? "text-emerald-600" : "text-red-600"
                      }`}
                    >
                      {m.quantityDelta >= 0
                        ? `+${m.quantityDelta}`
                        : m.quantityDelta}
                    </span>
                    <span className="text-slate-400 font-mono">
                      ({m.previousQty} ← {m.newQty})
                    </span>
                    {m.authorName && (
                      <span className="text-slate-400">• {m.authorName}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </main>
  );
}

export default function WarehouseDetailPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-5xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <WarehouseDetailContent />
    </Suspense>
  );
}
