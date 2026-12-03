"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { ImageLightbox } from "@/components/ImageLightbox";
import { LinkedPortfolioSection } from "@/components/LinkedPortfolioSection";
import { ShowroomQrCard } from "@/components/ShowroomQrCard";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  fetchExchangeRate,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";

interface BundleComponentItem {
  id: number;
  productId: number;
  productCode: string | null;
  productName: string;
  productImageUrl: string | null;
  variantId: number | null;
  variantSku: string | null;
  color: string | null;
  leatherColor: string | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  variantImageUrl: string | null;
  unitPrice: number;
  unitCost?: number;
  quantity: number;
  subtotal: number;
}

interface BundleVariant {
  id: number;
  sku: string | null;
  title: string;
  bundlePrice: number;
  componentsTotalPrice: number;
  savings: number;
  costMode?: "auto" | "manual";
  costPrice?: number;
  autoCostPrice?: number;
  imageUrl: string | null;
  notes: string | null;
  itemsCount: number;
  items: BundleComponentItem[];
}

interface BundleDetail {
  bundle: {
    id: number;
    bundleCode: string | null;
    name: string;
    category: string | null;
    bundlePrice: number;
    minPrice: number | null;
    maxPrice: number | null;
    variantsCount: number;
    imageUrl: string | null;
    notes: string | null;
    publicToken?: string;
    qrScanCount?: number;
  };
  variants: BundleVariant[];
}

function BundleDetailContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [me, setMe] = useState<Employee | null>(null);
  const [data, setData] = useState<BundleDetail | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [usdRate, setUsdRate] = useState<number | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [deleteVarId, setDeleteVarId] = useState<number | null>(null);
  const [deletingVar, setDeletingVar] = useState(false);
  const [warehouseAvail, setWarehouseAvail] = useState<
    {
      warehouseId: number;
      warehouseName: string;
      variants: {
        variantId: number;
        availableUnits: number;
        limitingItem: string | null;
      }[];
    }[]
  >([]);

  const canEdit = me?.roleKey === "gm" || me?.roleKey === "production";

  async function loadBundle() {
    const token = getStoredToken();
    if (!token) return;
    setLoading(true);
    try {
      const [res, whRes] = await Promise.all([
        fetch(`${API_URL}/api/products/bundles/${params.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/inventory/warehouses`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      void fetchExchangeRate()
        .then((r) => setUsdRate(r.record.adjustedRate))
        .catch(() => {});
      if (!res.ok) throw new Error("تعذر تحميل تفاصيل الباكدج");
      const json: BundleDetail = await res.json();
      setData(json);
      if (json.variants.length > 0) {
        setSelectedVariantId((prev) =>
          json.variants.some((v) => v.id === prev) ? prev : json.variants[0].id,
        );
      }

      if (whRes.ok) {
        const whs: { id: number; name: string }[] = await whRes.json();
        const perWh = await Promise.all(
          whs.map(async (w) => {
            const avRes = await fetch(
              `${API_URL}/api/inventory/bundles-availability?warehouseId=${w.id}`,
              { headers: { Authorization: `Bearer ${token}` } },
            );
            const avList: {
              bundleId: number;
              variantId: number;
              availableUnits: number;
              limitingItem: string | null;
            }[] = avRes.ok ? await avRes.json() : [];
            return {
              warehouseId: w.id,
              warehouseName: w.name,
              variants: avList
                .filter((a) => a.bundleId === Number(params.id))
                .map((a) => ({
                  variantId: a.variantId,
                  availableUnits: a.availableUnits,
                  limitingItem: a.limitingItem,
                })),
            };
          }),
        );
        setWarehouseAvail(perWh);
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
    void loadBundle();
  }, [params.id, router]);

  async function handleDeleteVariant() {
    const token = getStoredToken();
    if (!token || !deleteVarId) return;
    setDeletingVar(true);
    try {
      const res = await fetch(
        `${API_URL}/api/products/bundles/${params.id}/variants/${deleteVarId}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!res.ok) throw new Error("فشل حذف متغير الطقم");
      setDeleteVarId(null);
      await loadBundle();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حذف المتغير");
      setDeleteVarId(null);
    } finally {
      setDeletingVar(false);
    }
  }

  if (loading) {
    return (
      <main className="max-w-5xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
        جاري تحميل تفاصيل الباكدج...
      </main>
    );
  }

  if (!data) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-16 space-y-4">
        <AlertBanner type="error" message={error || "الباكدج غير موجود"} />
        <Link href="/catalog/bundles" className="text-sm font-bold text-amber-600">
          ← العودة للباكدجات
        </Link>
      </main>
    );
  }

  const { bundle, variants } = data;
  const activeVariant =
    variants.find((v) => v.id === selectedVariantId) || variants[0] || null;

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
              🎁 {bundle.name}
            </h1>
            {bundle.bundleCode && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
                {bundle.bundleCode}
              </span>
            )}
          </div>
          {bundle.category && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              القسم: {bundle.category} • {variants.length} متغيرات
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/catalog/bundles"
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
          >
            ← الباكدجات
          </Link>
          {canEdit && (
            <>
              <Link
                href={`/inventory/bundles/${bundle.id}${activeVariant ? `?variantId=${activeVariant.id}` : ""}`}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
              >
                📦 توريد باكدج كامل للمخزن
              </Link>
              <Link
                href={`/catalog/bundles/${bundle.id}/edit`}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
              >
                تعديل الطقم والمتغيرات
              </Link>
            </>
          )}
        </div>
      </div>

      {error && <AlertBanner type="error" message={error} />}

      <ShowroomQrCard
        entityType="bundle"
        title={bundle.name}
        code={bundle.bundleCode}
        basePrice={bundle.bundlePrice}
        publicToken={bundle.publicToken}
        qrScanCount={bundle.qrScanCount}
        variants={variants.map((v) => ({
          sku: v.sku,
          label: v.title,
          price: v.bundlePrice,
        }))}
      />

      {/* Bundle Main Card */}
      <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="h-56 rounded-2xl bg-slate-100 dark:bg-slate-950 overflow-hidden flex items-center justify-center">
          {(activeVariant?.imageUrl || bundle.imageUrl) ? (
            <button
              type="button"
              onClick={() =>
                setLightboxSrc((activeVariant?.imageUrl || bundle.imageUrl)!)
              }
              className="w-full h-full"
            >
              <img
                src={(activeVariant?.imageUrl || bundle.imageUrl)!}
                alt={bundle.name}
                className="w-full h-full object-cover"
              />
            </button>
          ) : (
            <span className="text-5xl opacity-35">🎁</span>
          )}
        </div>

        <div className="md:col-span-2 space-y-4">
          {bundle.notes && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300">
              {bundle.notes}
            </div>
          )}

          {/* Bundle Variant Selector */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
              اختر متغير الطقم لمعاينة مكوناته وسعره:
            </div>
            <div className="flex flex-wrap gap-2">
              {variants.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setSelectedVariantId(v.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                    activeVariant?.id === v.id
                      ? "bg-amber-500 text-slate-950 border-amber-500 shadow-sm"
                      : "bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-800 hover:border-amber-400"
                  }`}
                >
                  <span>{v.title}</span>
                  {v.sku && (
                    <span className="mr-1.5 font-mono opacity-75">
                      ({v.sku})
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>

          {activeVariant && (
            <div className={`grid grid-cols-1 ${canEdit ? "sm:grid-cols-4" : "sm:grid-cols-3"} gap-3`}>
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
                <div className="text-xs text-emerald-700 dark:text-emerald-300">
                  سعر المتغير
                </div>
                <div className="font-black text-xl text-emerald-600 dark:text-emerald-400">
                  {activeVariant.bundlePrice.toLocaleString()} ج.م
                </div>
                {usdRate && (
                  <div className="text-xs font-bold text-sky-600 dark:text-sky-400 mt-1 flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-400 font-medium">استرشادي:</span>
                    <span dir="ltr">${Math.ceil(activeVariant.bundlePrice / usdRate).toLocaleString()}</span>
                  </div>
                )}
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-400">مجموع القطع منفردة</div>
                <div className="font-black text-xl text-slate-800 dark:text-slate-200">
                  {activeVariant.componentsTotalPrice.toLocaleString()} ج.م
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900">
                <div className="text-xs text-amber-700 dark:text-amber-300">
                  قيمة التوفير
                </div>
                <div className="font-black text-xl text-amber-600 dark:text-amber-400">
                  {activeVariant.savings.toLocaleString()} ج.م
                </div>
              </div>
              {canEdit && activeVariant.costPrice !== undefined && (
                <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900">
                  <div className="text-xs text-rose-700 dark:text-rose-300">
                    التكلفة ({activeVariant.costMode === "manual" ? "سعر خاص" : "من المكونات"})
                  </div>
                  <div className="font-black text-xl text-rose-600 dark:text-rose-400">
                    {activeVariant.costPrice.toLocaleString("en-US")} ج.م
                  </div>
                  <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                    الربح: {(activeVariant.bundlePrice - activeVariant.costPrice).toLocaleString("en-US")} ج.م
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Bundle Warehouse Availability (Calculated Automatically) */}
      {activeVariant && (
        <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                🏭 توافر المتغير ({activeVariant.title}) في المخازن
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                محسوب آلياً بناءً على أقل مكون متوفر داخل كل مخزن
              </p>
            </div>
            <Link
              href="/inventory"
              className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold"
            >
              📦 عرض كل المخازن
            </Link>
          </div>

          {warehouseAvail.length === 0 ? (
            <p className="text-xs text-slate-500">لا توجد مخازن مسجلة.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {warehouseAvail.map((wh) => {
                const match = wh.variants.find(
                  (v) => v.variantId === activeVariant.id,
                );
                const avail = match?.availableUnits ?? 0;
                return (
                  <Link
                    key={wh.warehouseId}
                    href={`/inventory/warehouses/${wh.warehouseId}`}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-cyan-400 transition flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                        🏭 {wh.warehouseName}
                      </div>
                      {match?.limitingItem && (
                        <div className="text-[11px] text-red-500 truncate mt-0.5">
                          نقص في: {match.limitingItem}
                        </div>
                      )}
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-black shrink-0 ${
                        avail > 0
                          ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                          : "bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300"
                      }`}
                    >
                      {avail} طقم
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Active Variant Components */}
      {activeVariant && (
        <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                مكونات: {activeVariant.title} ({activeVariant.items.length})
              </h2>
              {activeVariant.notes && (
                <p className="text-xs text-slate-500 mt-0.5">{activeVariant.notes}</p>
              )}
            </div>
          </div>

          {activeVariant.items.length === 0 ? (
            <p className="text-sm text-slate-400">لا توجد مكونات مسجلة لهذا المتغير.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {activeVariant.items.map((item) => {
                const img = item.variantImageUrl || item.productImageUrl;
                return (
                  <div
                    key={item.id}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex gap-4"
                  >
                    <div className="h-24 w-24 rounded-xl bg-slate-200 dark:bg-slate-900 overflow-hidden shrink-0 flex items-center justify-center">
                      {img ? (
                        <button
                          type="button"
                          onClick={() => setLightboxSrc(img)}
                          className="w-full h-full"
                        >
                          <img
                            src={img}
                            alt={item.productName}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ) : (
                        <span className="text-2xl opacity-40">🪑</span>
                      )}
                    </div>

                    <div className="flex-1 space-y-1.5 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          href={`/catalog/products/${item.productId}`}
                          className="font-bold text-sm text-slate-900 dark:text-white hover:underline truncate"
                        >
                          {item.productName}
                        </Link>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 shrink-0">
                          الكمية: {item.quantity}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                        {(item.variantSku || item.productCode) && (
                          <span className="font-mono px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800">
                            {item.variantSku || item.productCode}
                          </span>
                        )}
                        {item.color && (
                          <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                            اللون: {item.color}
                          </span>
                        )}
                        {item.leatherColor && (
                          <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                            الجلد: {item.leatherColor}
                          </span>
                        )}
                      </div>

                      {(item.lengthCm || item.widthCm || item.heightCm) && (
                        <div className="text-[11px] text-slate-500 font-mono">
                          المقاس: {item.lengthCm ?? "—"} × {item.widthCm ?? "—"} ×{" "}
                          {item.heightCm ?? "—"} سم
                        </div>
                      )}

                      <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        {item.unitPrice.toLocaleString()} ج.م × {item.quantity} ={" "}
                        {item.subtotal.toLocaleString()} ج.م
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      <LinkedPortfolioSection
        bundleId={bundle.id}
        entityName={bundle.name}
        mainImageUrl={bundle.imageUrl}
        variants={variants.map((v) => ({
          id: v.id,
          label: v.title,
          price: v.bundlePrice,
          imageUrl: v.imageUrl,
        }))}
      />

      <ImageLightbox
        src={lightboxSrc}
        alt={bundle.name}
        onClose={() => setLightboxSrc(null)}
      />

      <ConfirmDeleteModal
        open={deleteVarId !== null}
        title="حذف متغير الطقم"
        message="هل أنت متأكد من حذف هذا المتغير من الطقم؟"
        loading={deletingVar}
        onConfirm={() => void handleDeleteVariant()}
        onCancel={() => setDeleteVarId(null)}
      />
    </main>
  );
}

export default function BundleDetailPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-5xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <BundleDetailContent />
    </Suspense>
  );
}
