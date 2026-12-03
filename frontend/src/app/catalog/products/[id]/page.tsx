"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { type FormEvent, Suspense, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { FileDropzone } from "@/components/FileDropzone";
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
  imageUrl: string | null;
  notes: string | null;
}

interface ProductDetail {
  product: {
    id: number;
    productCode: string | null;
    name: string;
    category: string | null;
    basePrice: number | null;
    costPrice?: number;
    imageUrl: string | null;
    notes: string | null;
    publicToken?: string;
    qrScanCount?: number;
    variantsCount: number;
  };
  variants: ProductVariant[];
}

function ProductDetailContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [me, setMe] = useState<Employee | null>(null);
  const [usdRate, setUsdRate] = useState<number | null>(null);
  const [data, setData] = useState<ProductDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  // Add/Edit variant form
  const [editingVariantId, setEditingVariantId] = useState<number | null>(null);
  const [sku, setSku] = useState("");
  const [color, setColor] = useState("");
  const [leatherColor, setLeatherColor] = useState("");
  const [lengthCm, setLengthCm] = useState("");
  const [widthCm, setWidthCm] = useState("");
  const [heightCm, setHeightCm] = useState("");
  const [price, setPrice] = useState("");
  const [vCostPrice, setVCostPrice] = useState("");
  const [vNotes, setVNotes] = useState("");
  const [vImageFile, setVImageFile] = useState<File | null>(null);
  const [savingVar, setSavingVar] = useState(false);

  const [deleteVarId, setDeleteVarId] = useState<number | null>(null);
  const [deletingVar, setDeletingVar] = useState(false);
  const [stocks, setStocks] = useState<
    {
      id: number;
      warehouseId: number;
      warehouseName: string;
      variantId: number | null;
      variantSku: string | null;
      color: string | null;
      quantity: number;
      minStock: number;
      status: string;
    }[]
  >([]);

  const canEdit = me?.roleKey === "gm" || me?.roleKey === "production";

  async function loadProduct() {
    const token = getStoredToken();
    if (!token) return;
    setLoading(true);
    try {
      const [res, stockRes] = await Promise.all([
        fetch(`${API_URL}/api/products/${params.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/inventory/stocks?productId=${params.id}`, {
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
      if (!res.ok) throw new Error("تعذر تحميل تفاصيل المنتج");
      setData(await res.json());
      if (stockRes.ok) {
        setStocks(await stockRes.json());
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
    void loadProduct();
    fetchExchangeRate()
      .then((res) => setUsdRate(res.record.adjustedRate))
      .catch(() => {});
  }, [params.id, router]);

  function resetVariantForm() {
    setEditingVariantId(null);
    setSku("");
    setColor("");
    setLeatherColor("");
    setLengthCm("");
    setWidthCm("");
    setHeightCm("");
    setPrice("");
    setVCostPrice("");
    setVNotes("");
    setVImageFile(null);
  }

  function startEditVariant(v: ProductVariant) {
    setEditingVariantId(v.id);
    setSku(v.sku || "");
    setColor(v.color || "");
    setLeatherColor(v.leatherColor || "");
    setLengthCm(v.lengthCm !== null ? String(v.lengthCm) : "");
    setWidthCm(v.widthCm !== null ? String(v.widthCm) : "");
    setHeightCm(v.heightCm !== null ? String(v.heightCm) : "");
    setPrice(String(v.price));
    setVCostPrice(v.costPrice !== undefined ? String(v.costPrice) : "0");
    setVNotes(v.notes || "");
    setVImageFile(null);
  }

  async function handleSaveVariant(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    setSavingVar(true);
    setError(null);
    setSuccess(null);
    try {
      let imageUrl: string | undefined;
      let imagePublicId: string | undefined;
      if (vImageFile) {
        const fd = new FormData();
        fd.append("file", vImageFile);
        const upRes = await fetch(`${API_URL}/api/media/upload`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: fd,
        });
        if (!upRes.ok) throw new Error("فشل رفع صورة المتغير");
        const media = await upRes.json();
        imageUrl = media.url;
        imagePublicId = media.public_id;
      }

      const url = editingVariantId
        ? `${API_URL}/api/products/${params.id}/variants/${editingVariantId}`
        : `${API_URL}/api/products/${params.id}/variants`;
      const method = editingVariantId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          sku,
          color,
          leatherColor,
          lengthCm: lengthCm || null,
          widthCm: widthCm || null,
          heightCm: heightCm || null,
          price: Number(price),
          costPrice: vCostPrice ? Number(vCostPrice) : 0,
          ...(imageUrl ? { imageUrl, imagePublicId } : {}),
          notes: vNotes,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "فشل حفظ المتغير");

      resetVariantForm();
      setSuccess(
        editingVariantId ? "تم تحديث المتغير بنجاح." : "تمت إضافة المتغير بنجاح.",
      );
      await loadProduct();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حفظ المتغير");
    } finally {
      setSavingVar(false);
    }
  }

  async function handleDeleteVariant() {
    const token = getStoredToken();
    if (!token || !deleteVarId) return;
    setDeletingVar(true);
    try {
      const res = await fetch(
        `${API_URL}/api/products/${params.id}/variants/${deleteVarId}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "فشل حذف المتغير");
      setDeleteVarId(null);
      await loadProduct();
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
        جاري تحميل تفاصيل المنتج...
      </main>
    );
  }

  if (!data) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-16 space-y-4">
        <AlertBanner type="error" message={error || "المنتج غير موجود"} />
        <Link href="/catalog/products" className="text-sm font-bold text-amber-600">
          ← العودة للمنتجات
        </Link>
      </main>
    );
  }

  const { product, variants } = data;

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
              {product.name}
            </h1>
            {product.productCode && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
                {product.productCode}
              </span>
            )}
          </div>
          {product.category && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              الفئة: {product.category}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/catalog/products"
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
          >
            ← الكتالوج
          </Link>
          {canEdit && (
            <>
              <Link
                href={`/inventory/products/${product.id}`}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
              >
                📦 التحكم في كميات المخزون
              </Link>
              <Link
                href={`/catalog/products/${product.id}/edit`}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
              >
                تعديل المنتج
              </Link>
            </>
          )}
        </div>
      </div>

      <ShowroomQrCard
        entityType="product"
        title={product.name}
        code={product.productCode}
        basePrice={product.basePrice}
        publicToken={product.publicToken}
        qrScanCount={product.qrScanCount}
        variants={variants.map((v) => ({
          sku: v.sku,
          label: [v.color, v.leatherColor].filter(Boolean).join(" / ") || v.sku || "متغير",
          price: v.price,
        }))}
      />

      {error && <AlertBanner type="error" message={error} />}
      {success && <AlertBanner type="success" message={success} />}

      {/* Product Overview Card */}
      <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="h-56 rounded-2xl bg-slate-100 dark:bg-slate-950 overflow-hidden flex items-center justify-center">
          {product.imageUrl ? (
            <button
              type="button"
              onClick={() => setLightboxSrc(product.imageUrl!)}
              className="w-full h-full"
            >
              <img
                src={product.imageUrl}
                alt={product.name}
                className="w-full h-full object-cover"
              />
            </button>
          ) : (
            <span className="text-5xl opacity-35">🪑</span>
          )}
        </div>
        <div className="md:col-span-2 space-y-4">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-400">عدد المتغيرات</div>
              <div className="font-black text-lg text-sky-600 dark:text-sky-400">
                {variants.length}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-400">السعر الأساسي</div>
              <div className="font-black text-lg text-emerald-600 dark:text-emerald-400">
                {product.basePrice !== null
                  ? `${product.basePrice.toLocaleString()} ج.م`
                  : "حسب المتغير"}
              </div>
              {product.basePrice !== null && usdRate && (
                <div className="text-xs font-bold text-sky-600 dark:text-sky-400 mt-1 flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-400 font-medium">استرشادي:</span>
                  <span dir="ltr">${Math.ceil(product.basePrice / usdRate).toLocaleString()}</span>
                </div>
              )}
              {canEdit && product.costPrice !== undefined && (
                <div className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs font-bold text-rose-600 dark:text-rose-400">
                  التكلفة / التوريد: {Number(product.costPrice).toLocaleString("en-US")} ج.م
                </div>
              )}
            </div>
          </div>
          {product.notes && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300">
              <div className="text-xs font-bold text-slate-400 mb-1">
                ملاحظات المنتج
              </div>
              {product.notes}
            </div>
          )}
        </div>
      </section>

      {/* Warehouse Stock Availability Section */}
      <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              🏭 الكميات والتوافر في المخازن
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              إجمالي المتاح بكل المخازن:{" "}
              <strong className="text-emerald-600 dark:text-emerald-400">
                {stocks.reduce((s, r) => s + Number(r.quantity || 0), 0)} قطعة
              </strong>
            </p>
          </div>
          {canEdit && (
            <Link
              href={`/inventory/products/${product.id}`}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
            >
              ⚙️ إدارة كميات المخزون
            </Link>
          )}
        </div>

        {stocks.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            لا توجد أرصدة مسجلة لهذا المنتج في المخازن حتى الآن.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {stocks.map((s) => (
              <Link
                key={s.id}
                href={`/inventory/warehouses/${s.warehouseId}`}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-cyan-400 transition flex items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                    🏭 {s.warehouseName}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {s.color || s.variantSku || "المنتج الأساسي"}
                  </div>
                </div>
                <div className="text-left shrink-0">
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-black ${
                      s.quantity <= 0
                        ? "bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300"
                        : s.quantity <= s.minStock
                          ? "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
                          : "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                    }`}
                  >
                    {s.quantity} قطعة
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Variants List (Read-only on details page; manage on /edit) */}
      <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            قائمة المتغيرات والمقاسات والأسعار ({variants.length})
          </h2>
          {canEdit && (
            <Link
              href={`/catalog/products/${product.id}/edit`}
              className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition"
            >
              ✏️ إدارة وتعديل المتغيرات
            </Link>
          )}
        </div>

        {variants.length === 0 ? (
          <p className="text-sm text-slate-400">لا توجد متغيرات مسجلة لهذا المنتج.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {variants.map((v) => (
              <div
                key={v.id}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex gap-4"
              >
                <div className="h-24 w-24 rounded-xl bg-slate-200 dark:bg-slate-900 overflow-hidden shrink-0 flex items-center justify-center">
                  {v.imageUrl ? (
                    <button
                      type="button"
                      onClick={() => setLightboxSrc(v.imageUrl!)}
                      className="w-full h-full"
                    >
                      <img
                        src={v.imageUrl}
                        alt={v.color || "متغير"}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ) : (
                    <span className="text-2xl opacity-40">🎨</span>
                  )}
                </div>

                <div className="flex-1 space-y-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="font-black text-base text-emerald-600 dark:text-emerald-400">
                        {v.price.toLocaleString()} ج.م
                      </span>
                      {usdRate && (
                        <span className="mr-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/40 text-xs font-bold text-sky-600 dark:text-sky-400" dir="ltr">
                          ${Math.ceil(v.price / usdRate).toLocaleString()}
                        </span>
                      )}
                      {canEdit && v.costPrice !== undefined && (
                        <div className="text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-0.5">
                          التكلفة: {Number(v.costPrice).toLocaleString("en-US")} ج.م
                        </div>
                      )}
                    </div>
                    {v.sku && (
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {v.sku}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2 text-xs text-slate-700 dark:text-slate-200">
                    {v.color && (
                      <span className="px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                        اللون: {v.color}
                      </span>
                    )}
                    {v.leatherColor && (
                      <span className="px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                        الجلد: {v.leatherColor}
                      </span>
                    )}
                  </div>
                  {(v.lengthCm || v.widthCm || v.heightCm) && (
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                      المقاس (طول×عرض×ارتفاع): {v.lengthCm ?? "—"} ×{" "}
                      {v.widthCm ?? "—"} × {v.heightCm ?? "—"} سم
                    </div>
                  )}
                  {v.notes && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {v.notes}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <LinkedPortfolioSection
        productId={product.id}
        entityName={product.name}
        mainImageUrl={product.imageUrl}
        variants={variants.map((v) => ({
          id: v.id,
          label: [v.color, v.leatherColor].filter(Boolean).join(" / ") || v.sku || `متغير #${v.id}`,
          sku: v.sku,
          price: v.price,
          imageUrl: v.imageUrl,
        }))}
      />

      <ImageLightbox
        src={lightboxSrc}
        alt={product.name}
        onClose={() => setLightboxSrc(null)}
      />

      <ConfirmDeleteModal
        open={deleteVarId !== null}
        title="حذف المتغير"
        message="هل أنت متأكد من حذف هذا المتغير؟"
        loading={deletingVar}
        onConfirm={() => void handleDeleteVariant()}
        onCancel={() => setDeleteVarId(null)}
      />
    </main>
  );
}

export default function ProductDetailPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-5xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <ProductDetailContent />
    </Suspense>
  );
}
