"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FormEvent, Suspense, useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { API_URL, clearStoredAuth, fetchExchangeRate, getStoredEmployee, getStoredToken } from "@/lib/api";

interface ProductVariant {
  id: number;
  sku: string | null;
  color: string | null;
  leatherColor: string | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  price: number;
  costPrice?: number;
}

interface ProductDetail {
  product: {
    id: number;
    productCode: string | null;
    name: string;
    category: string | null;
    basePrice: number | null;
    costPrice?: number;
  };
  variants: ProductVariant[];
}

function toUsdCeil(egp: number, rate: number): number {
  if (!rate || rate <= 0 || egp === 0) return 0;
  return egp > 0 ? Math.ceil(egp / rate) : -Math.ceil(Math.abs(egp) / rate);
}

function EditSupplyCostProductContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<ProductDetail | null>(null);
  const [usdRate, setUsdRate] = useState(50);
  const [baseCost, setBaseCost] = useState("0");
  const [variantCosts, setVariantCosts] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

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
    try {
      const [res, rateData] = await Promise.all([
        fetch(`${API_URL}/api/products/${params.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetchExchangeRate().catch(() => null),
      ]);
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error("تعذر تحميل بيانات المنتج");
      const detail: ProductDetail = await res.json();
      setData(detail);
      if (rateData?.record?.adjustedRate) setUsdRate(Number(rateData.record.adjustedRate));
      setBaseCost(String(detail.product.costPrice ?? 0));
      const vc: Record<number, string> = {};
      for (const v of detail.variants) {
        vc[v.id] = String(v.costPrice ?? 0);
      }
      setVariantCosts(vc);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [params.id, router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSaveAll(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token || !data) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const requests: Promise<Response>[] = [
        fetch(`${API_URL}/api/inventory/product-costs`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            productId: data.product.id,
            costPrice: Number(baseCost || 0),
          }),
        }),
      ];

      for (const v of data.variants) {
        requests.push(
          fetch(`${API_URL}/api/inventory/product-costs`, {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              productId: data.product.id,
              variantId: v.id,
              costPrice: Number(variantCosts[v.id] || 0),
            }),
          }),
        );
      }

      const responses = await Promise.all(requests);
      if (responses.some((r) => !r.ok)) {
        throw new Error("حدث خطأ أثناء حفظ بعض الأسعار");
      }
      setSuccess("تم حفظ جميع أسعار التوريد للمنتج ومتغيراته بنجاح");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر الحفظ");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="max-w-5xl mx-auto px-4 py-8">
        <LoadingSkeleton rows={6} />
      </main>
    );
  }

  if (!data) {
    return (
      <main className="max-w-5xl mx-auto px-4 py-8">
        <AlertBanner type="error" message={error || "المنتج غير موجود"} />
      </main>
    );
  }

  const { product, variants } = data;
  const baseSell = Number(product.basePrice || 0);
  const baseProfit = Number((baseSell - Number(baseCost || 0)).toFixed(2));

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-bold text-emerald-600">
            <Link href="/catalog/suppliers" className="hover:underline">أسعار التوريد</Link>
            {" / "}
            <Link href={`/catalog/suppliers/product/${product.id}`} className="hover:underline">معاينة</Link>
            {" / تعديل"}
          </div>
          <h1 className="text-2xl font-black mt-1">تعديل أسعار التوريد: {product.name}</h1>
        </div>
        <Link
          href={`/catalog/suppliers/product/${product.id}`}
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
        >
          ← العودة للمعاينة
        </Link>
      </div>

      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {success && <AlertBanner type="success" message={success} onDismiss={() => setSuccess(null)} />}

      <form onSubmit={handleSaveAll} className="space-y-6">
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
          <h2 className="text-base font-black">التكلفة الأساسية للمنتج (ج.م)</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div>
              <label className="block text-xs text-slate-500 mb-1">سعر البيع الأساسي</label>
              <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-black">
                {baseSell.toLocaleString("en-US")} ج.م (≈ ${toUsdCeil(baseSell, usdRate)})
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-emerald-700 dark:text-emerald-400 mb-1">
                سعر التوريد الأساسي (ج.م)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={baseCost}
                onChange={(e) => setBaseCost(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-slate-950 text-sm font-black"
              />
            </div>
            <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-[10px] text-slate-400">الربح المتوقع</div>
              <div className={`text-sm font-black ${baseProfit >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                {baseProfit.toLocaleString("en-US")} ج.م (≈ ${toUsdCeil(baseProfit, usdRate)})
              </div>
            </div>
          </div>
        </section>

        {variants.length > 0 && (
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-black">أسعار التوريد للمتغيرات ({variants.length})</h2>
              <button
                type="button"
                onClick={() => {
                  const next: Record<number, string> = {};
                  for (const v of variants) next[v.id] = baseCost;
                  setVariantCosts(next);
                }}
                className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold hover:bg-slate-200"
              >
                📋 نسخ التكلفة الأساسية لكل المتغيرات
              </button>
            </div>

            <div className="space-y-3">
              {variants.map((v) => {
                const vCost = Number(variantCosts[v.id] ?? 0);
                const vProfit = Number((v.price - vCost).toFixed(2));
                const vMargin = v.price > 0 ? ((vProfit / v.price) * 100).toFixed(1) : "0.0";
                const specs = [
                  v.color,
                  v.leatherColor,
                  v.lengthCm && v.widthCm ? `${v.lengthCm}×${v.widthCm} سم` : null,
                ]
                  .filter(Boolean)
                  .join(" • ");
                return (
                  <div
                    key={v.id}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-3 items-center"
                  >
                    <div>
                      <div className="font-mono text-xs font-bold text-amber-600">{v.sku || `#${v.id}`}</div>
                      <div className="text-xs font-bold">{specs || "متغير"}</div>
                    </div>
                    <div className="text-xs">
                      <div className="text-slate-400">سعر البيع</div>
                      <div className="font-black">{v.price.toLocaleString("en-US")} ج.م</div>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-emerald-700 dark:text-emerald-400 mb-1">
                        سعر التوريد (ج.م)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={variantCosts[v.id] ?? "0"}
                        onChange={(e) =>
                          setVariantCosts((prev) => ({ ...prev, [v.id]: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 text-xs font-black"
                      />
                    </div>
                    <div className="text-xs">
                      <div className="text-slate-400">الربح ({vMargin}%)</div>
                      <div className={`font-black ${vProfit >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                        {vProfit.toLocaleString("en-US")} ج.م (≈ ${toUsdCeil(vProfit, usdRate)})
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <div className="flex justify-end gap-3">
          <Link
            href={`/catalog/suppliers/product/${product.id}`}
            className="px-5 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
          >
            إلغاء
          </Link>
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-black shadow"
          >
            {saving ? "جاري الحفظ..." : "💾 حفظ جميع أسعار التوريد"}
          </button>
        </div>
      </form>
    </main>
  );
}

export default function EditSupplyCostProductPage() {
  return (
    <Suspense fallback={<main className="max-w-5xl mx-auto px-4 py-8"><LoadingSkeleton rows={6} /></main>}>
      <EditSupplyCostProductContent />
    </Suspense>
  );
}
