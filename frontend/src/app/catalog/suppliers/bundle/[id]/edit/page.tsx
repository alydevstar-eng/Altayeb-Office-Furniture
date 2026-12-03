"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FormEvent, Suspense, useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { API_URL, clearStoredAuth, fetchExchangeRate, getStoredEmployee, getStoredToken } from "@/lib/api";

interface BundleVariant {
  id: number;
  sku: string | null;
  title: string;
  bundlePrice: number;
  costMode?: "auto" | "manual";
  costPrice?: number;
  autoCostPrice?: number;
}

interface BundleDetail {
  bundle: {
    id: number;
    bundleCode: string | null;
    name: string;
    bundlePrice: number;
    costMode?: "auto" | "manual";
    costPrice?: number;
    autoCostPrice?: number;
  };
  variants: BundleVariant[];
}

function toUsdCeil(egp: number, rate: number): number {
  if (!rate || rate <= 0 || egp === 0) return 0;
  return egp > 0 ? Math.ceil(egp / rate) : -Math.ceil(Math.abs(egp) / rate);
}

function EditSupplyCostBundleContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<BundleDetail | null>(null);
  const [usdRate, setUsdRate] = useState(50);
  const [varModes, setVarModes] = useState<Record<number, "auto" | "manual">>({});
  const [varCosts, setVarCosts] = useState<Record<number, string>>({});
  const [bundleMode, setBundleMode] = useState<"auto" | "manual">("auto");
  const [bundleCost, setBundleCost] = useState("0");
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
        fetch(`${API_URL}/api/products/bundles/${params.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetchExchangeRate().catch(() => null),
      ]);
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error("تعذر تحميل بيانات الطقم");
      const detail: BundleDetail = await res.json();
      setData(detail);
      if (rateData?.record?.adjustedRate) setUsdRate(Number(rateData.record.adjustedRate));
      setBundleMode(detail.bundle.costMode === "manual" ? "manual" : "auto");
      setBundleCost(String(detail.bundle.costPrice ?? 0));

      const vm: Record<number, "auto" | "manual"> = {};
      const vc: Record<number, string> = {};
      for (const v of detail.variants) {
        vm[v.id] = v.costMode === "manual" ? "manual" : "auto";
        vc[v.id] = String(v.costPrice ?? 0);
      }
      setVarModes(vm);
      setVarCosts(vc);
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
      const requests: Promise<Response>[] = [];
      if (data.variants.length === 0) {
        requests.push(
          fetch(`${API_URL}/api/inventory/product-costs`, {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              bundleId: data.bundle.id,
              costMode: bundleMode,
              costPrice: bundleMode === "manual" ? Number(bundleCost || 0) : Number(data.bundle.autoCostPrice || 0),
            }),
          }),
        );
      } else {
        for (const v of data.variants) {
          const m = varModes[v.id] ?? "auto";
          requests.push(
            fetch(`${API_URL}/api/inventory/product-costs`, {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                bundleId: data.bundle.id,
                bundleVariantId: v.id,
                costMode: m,
                costPrice: m === "manual" ? Number(varCosts[v.id] || 0) : Number(v.autoCostPrice || 0),
              }),
            }),
          );
        }
      }

      const responses = await Promise.all(requests);
      if (responses.some((r) => !r.ok)) throw new Error("فشل حفظ بعض التعديلات");
      setSuccess("تم حفظ إعدادات تكلفة الطقم بنجاح");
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
        <AlertBanner type="error" message={error || "الطقم غير موجود"} />
      </main>
    );
  }

  const { bundle, variants } = data;

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-bold text-indigo-600">
            <Link href="/catalog/suppliers" className="hover:underline">أسعار التوريد</Link>
            {" / "}
            <Link href={`/catalog/suppliers/bundle/${bundle.id}`} className="hover:underline">معاينة</Link>
            {" / تعديل"}
          </div>
          <h1 className="text-2xl font-black mt-1">تعديل تكلفة الطقم: {bundle.name}</h1>
        </div>
        <Link
          href={`/catalog/suppliers/bundle/${bundle.id}`}
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
        >
          ← العودة للمعاينة
        </Link>
      </div>

      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {success && <AlertBanner type="success" message={success} onDismiss={() => setSuccess(null)} />}

      <form onSubmit={handleSaveAll} className="space-y-4">
        {variants.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setBundleMode("auto")}
                className={`px-4 py-2 rounded-xl text-xs font-bold border ${
                  bundleMode === "auto"
                    ? "bg-emerald-600 text-white border-emerald-600"
                    : "bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700"
                }`}
              >
                🧮 احتساب تلقائي من المنتجات المكونة ({Number(bundle.autoCostPrice || 0).toLocaleString("en-US")} ج.م)
              </button>
              <button
                type="button"
                onClick={() => setBundleMode("manual")}
                className={`px-4 py-2 rounded-xl text-xs font-bold border ${
                  bundleMode === "manual"
                    ? "bg-amber-500 text-slate-950 border-amber-500"
                    : "bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700"
                }`}
              >
                ✏️ سعر توريد خاص بالطقم
              </button>
            </div>
            <input
              type="number"
              min={0}
              step="0.01"
              disabled={bundleMode === "auto"}
              value={bundleMode === "auto" ? String(bundle.autoCostPrice || 0) : bundleCost}
              onChange={(e) => setBundleCost(e.target.value)}
              className="w-60 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-black disabled:opacity-60"
            />
          </div>
        ) : (
          variants.map((v) => {
            const mode = varModes[v.id] ?? "auto";
            const effCost = mode === "auto" ? Number(v.autoCostPrice || 0) : Number(varCosts[v.id] || 0);
            const profit = Number((v.bundlePrice - effCost).toFixed(2));
            return (
              <div
                key={v.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4"
              >
                <div className="flex justify-between items-center">
                  <div>
                    <div className="font-mono text-xs text-indigo-600 font-bold">{v.sku || `#${v.id}`}</div>
                    <h2 className="text-base font-black">{v.title}</h2>
                  </div>
                  <div className="text-left text-xs">
                    <div className="font-black text-sm">{v.bundlePrice.toLocaleString("en-US")} ج.م</div>
                    <div className="text-emerald-600 font-bold">
                      الربح: {profit.toLocaleString("en-US")} ج.م (≈ ${toUsdCeil(profit, usdRate)})
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setVarModes((m) => ({ ...m, [v.id]: "auto" }))}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold border ${
                      mode === "auto"
                        ? "bg-emerald-600 text-white border-emerald-600"
                        : "bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700"
                    }`}
                  >
                    🧮 احتساب تلقائي من المكونات ({Number(v.autoCostPrice || 0).toLocaleString("en-US")} ج.م)
                  </button>
                  <button
                    type="button"
                    onClick={() => setVarModes((m) => ({ ...m, [v.id]: "manual" }))}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold border ${
                      mode === "manual"
                        ? "bg-amber-500 text-slate-950 border-amber-500"
                        : "bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700"
                    }`}
                  >
                    ✏️ سعر توريد خاص بهذه الفئة
                  </button>
                </div>

                {mode === "manual" && (
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={varCosts[v.id] ?? "0"}
                      onChange={(e) => setVarCosts((c) => ({ ...c, [v.id]: e.target.value }))}
                      className="w-60 px-3.5 py-2.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-950 text-sm font-black"
                    />
                    <span className="text-xs text-slate-500">ج.م</span>
                  </div>
                )}
              </div>
            );
          })
        )}

        <div className="flex justify-end gap-3">
          <Link
            href={`/catalog/suppliers/bundle/${bundle.id}`}
            className="px-5 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
          >
            إلغاء
          </Link>
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-black shadow"
          >
            {saving ? "جاري الحفظ..." : "💾 حفظ التعديلات"}
          </button>
        </div>
      </form>
    </main>
  );
}

export default function EditSupplyCostBundlePage() {
  return (
    <Suspense fallback={<main className="max-w-5xl mx-auto px-4 py-8"><LoadingSkeleton rows={6} /></main>}>
      <EditSupplyCostBundleContent />
    </Suspense>
  );
}
