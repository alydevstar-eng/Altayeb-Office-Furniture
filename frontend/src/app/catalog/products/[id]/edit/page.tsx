"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { type FormEvent, Suspense, useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { FileDropzone } from "@/components/FileDropzone";
import { LinkedPortfolioSection } from "@/components/LinkedPortfolioSection";
import { SearchableSelect } from "@/components/SearchableSelect";
import { API_URL, getMediaViewUrl, getStoredEmployee, getStoredToken } from "@/lib/api";

interface CategoryOption {
  id: number;
  name: string;
  codePrefix: string;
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
  costPrice?: number;
  imageUrl: string | null;
  notes: string | null;
}

function EditProductContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [name, setName] = useState("");
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [basePrice, setBasePrice] = useState("");
  const [costPrice, setCostPrice] = useState("");
  const [notes, setNotes] = useState("");
  const [existingImgUrl, setExistingImgUrl] = useState<string | null>(null);
  const [externalImgUrl, setExternalImgUrl] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);

  // Variants
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [showVarModal, setShowVarModal] = useState(false);
  const [editingVariantId, setEditingVariantId] = useState<number | null>(null);
  const [color, setColor] = useState("");
  const [leatherColor, setLeatherColor] = useState("");
  const [price, setPrice] = useState("");
  const [vCostPrice, setVCostPrice] = useState("");
  const [lengthCm, setLengthCm] = useState("");
  const [widthCm, setWidthCm] = useState("");
  const [heightCm, setHeightCm] = useState("");
  const [sku, setSku] = useState("");
  const [vNotes, setVNotes] = useState("");
  const [vImageFile, setVImageFile] = useState<File | null>(null);
  const [vExternalImgUrl, setVExternalImgUrl] = useState("");
  const [savingVar, setSavingVar] = useState(false);
  const [deleteVarId, setDeleteVarId] = useState<number | null>(null);
  const [deletingVar, setDeletingVar] = useState(false);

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
    if (user.roleKey !== "gm" && user.roleKey !== "production") {
      router.replace("/catalog/products");
      return;
    }

    try {
      const [res, catRes] = await Promise.all([
        fetch(`${API_URL}/api/products/${params.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/products/categories`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (!res.ok) throw new Error("تعذر تحميل بيانات المنتج");
      const data = await res.json();
      const cats: CategoryOption[] = catRes.ok ? await catRes.json() : [];
      setCategories(cats);
      const p = data.product;
      setName(p.name || "");
      setCategoryId(p.categoryId ? String(p.categoryId) : "");
      setBasePrice(p.basePrice !== null ? String(p.basePrice) : "");
      setCostPrice(p.costPrice !== undefined && p.costPrice !== null ? String(p.costPrice) : "0");
      setNotes(p.notes || "");
      setExistingImgUrl(p.imageUrl || null);
      setVariants(Array.isArray(data.variants) ? data.variants : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [params.id, router]);

  useEffect(() => {
    void load();
  }, [load]);

  function resetVariantForm() {
    setShowVarModal(false);
    setEditingVariantId(null);
    setColor("");
    setLeatherColor("");
    setPrice("");
    setVCostPrice("");
    setLengthCm("");
    setWidthCm("");
    setHeightCm("");
    setSku("");
    setVNotes("");
    setVImageFile(null);
    setVExternalImgUrl("");
  }

  function startAddVariant() {
    resetVariantForm();
    setShowVarModal(true);
  }

  function startEditVariant(v: ProductVariant) {
    setEditingVariantId(v.id);
    setColor(v.color || "");
    setLeatherColor(v.leatherColor || "");
    setPrice(String(v.price));
    setVCostPrice(v.costPrice !== undefined ? String(v.costPrice) : "");
    setLengthCm(v.lengthCm !== null ? String(v.lengthCm) : "");
    setWidthCm(v.widthCm !== null ? String(v.widthCm) : "");
    setHeightCm(v.heightCm !== null ? String(v.heightCm) : "");
    setSku(v.sku || "");
    setVNotes(v.notes || "");
    setVImageFile(null);
    setVExternalImgUrl(v.imageUrl || "");
    setShowVarModal(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;

    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      let imageUrl: string | undefined;
      let imagePublicId: string | undefined;
      if (imageFile) {
        const fd = new FormData();
        fd.append("file", imageFile);
        const upRes = await fetch(`${API_URL}/api/media/upload`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: fd,
        });
        if (!upRes.ok) throw new Error("فشل رفع صورة المنتج");
        const media = await upRes.json();
        imageUrl = media.url;
        imagePublicId = media.public_id;
      } else if (externalImgUrl.trim()) {
        const extRes = await fetch(`${API_URL}/api/media/external`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ url: externalImgUrl.trim(), resourceType: "image" }),
        });
        const extData = await extRes.json().catch(() => ({}));
        if (!extRes.ok) throw new Error(extData.message || "الرابط الخارجي غير صالح");
        imageUrl = extData.url;
        imagePublicId = extData.public_id;
      }

      const res = await fetch(`${API_URL}/api/products/${params.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name,
          categoryId: categoryId ? Number(categoryId) : null,
          basePrice: basePrice ? Number(basePrice) : null,
          costPrice: costPrice !== "" ? Number(costPrice) : 0,
          notes,
          ...(imageUrl ? { imageUrl, imagePublicId } : {}),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "فشل تحديث المنتج");
      setSuccess("تم حفظ بيانات المنتج الأساسية بنجاح");
      setImageFile(null);
      setExternalImgUrl("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل التحديث");
    } finally {
      setSaving(false);
    }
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
      } else if (vExternalImgUrl.trim() && vExternalImgUrl.trim().startsWith("http")) {
        const extRes = await fetch(`${API_URL}/api/media/external`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ url: vExternalImgUrl.trim(), resourceType: "image" }),
        });
        if (extRes.ok) {
          const extData = await extRes.json();
          imageUrl = extData.url;
          imagePublicId = extData.public_id;
        }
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
          sku: sku || undefined,
          color: color || undefined,
          leatherColor: leatherColor || undefined,
          lengthCm: lengthCm ? Number(lengthCm) : null,
          widthCm: widthCm ? Number(widthCm) : null,
          heightCm: heightCm ? Number(heightCm) : null,
          price: Number(price),
          costPrice: vCostPrice !== "" ? Number(vCostPrice) : undefined,
          notes: vNotes || undefined,
          ...(imageUrl ? { imageUrl, imagePublicId } : {}),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "فشل حفظ المتغير");
      resetVariantForm();
      setSuccess(editingVariantId ? "تم تحديث المتغير بنجاح" : "تمت إضافة المتغير بنجاح");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حفظ المتغير");
    } finally {
      setSavingVar(false);
    }
  }

  async function handleDeleteVariant() {
    if (!deleteVarId) return;
    const token = getStoredToken();
    if (!token) return;
    setDeletingVar(true);
    try {
      const res = await fetch(
        `${API_URL}/api/products/${params.id}/variants/${deleteVarId}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!res.ok) throw new Error("فشل حذف المتغير");
      setDeleteVarId(null);
      setSuccess("تم حذف المتغير بنجاح");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حذف المتغير");
    } finally {
      setDeletingVar(false);
    }
  }

  if (loading) {
    return (
      <main className="max-w-5xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
        جاري التحميل...
      </main>
    );
  }

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">
            ✏️ تعديل المنتج والمتغيرات والوسائط
          </h1>
          <p className="text-xs text-slate-500 mt-1">{name}</p>
        </div>
        <Link
          href={`/catalog/products/${params.id}`}
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
        >
          ← العودة لصفحة المنتج
        </Link>
      </div>

      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {success && <AlertBanner type="success" message={success} onDismiss={() => setSuccess(null)} />}

      {/* Basic Product Info & Main Image */}
      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-5"
      >
        <h2 className="text-base font-black text-slate-900 dark:text-white">
          📦 البيانات الأساسية وصورة المنتج
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              اسم المنتج *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              القسم
            </label>
            <SearchableSelect
              value={categoryId}
              onChange={setCategoryId}
              allowClear
              placeholder="— اختر القسم —"
              searchPlaceholder="🔍 ابحث باسم القسم..."
              options={categories.map((c) => ({
                value: String(c.id),
                label: c.name,
                sublabel: c.codePrefix,
              }))}
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              السعر الأساسي
            </label>
            <input
              type="number"
              step="0.01"
              value={basePrice}
              onChange={(e) => setBasePrice(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-emerald-700 dark:text-emerald-400 mb-1.5">
              سعر التوريد / التكلفة (ج.م)
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={costPrice}
              onChange={(e) => setCostPrice(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-slate-950 text-sm font-bold text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
          <div className="space-y-2">
            {existingImgUrl && (
              <div className="flex items-center gap-3 p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <img
                  src={getMediaViewUrl(existingImgUrl)}
                  alt={name}
                  className="h-14 w-14 rounded-lg object-cover"
                />
                <span className="text-xs text-slate-500">الصورة الحالية للمنتج</span>
              </div>
            )}
            <FileDropzone
              label="صورة المنتج الرئيسية"
              hint="PNG, JPG, WEBP"
              accept="image/*"
              file={imageFile}
              onFileChange={setImageFile}
              existingUrl={existingImgUrl ? getMediaViewUrl(existingImgUrl) : null}
              externalUrl={externalImgUrl}
              onExternalUrlChange={setExternalImgUrl}
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              ملاحظات المنتج
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={4}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-sm transition"
          >
            {saving ? "جاري الحفظ..." : "💾 حفظ بيانات المنتج"}
          </button>
        </div>
      </form>

      {/* Variants Manager */}
      <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-black text-slate-900 dark:text-white">
              🎨 إدارة المتغيرات والمقاسات والأسعار ({variants.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              اضغط على «تعديل» في أي متغير لفتح نافذة تعديل منظمة ومباشرة.
            </p>
          </div>
          <button
            type="button"
            onClick={startAddVariant}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-xs"
          >
            ➕ إضافة متغير جديد
          </button>
        </div>

        {variants.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            لا توجد متغيرات مسجلة لهذا المنتج حتى الآن.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {variants.map((v) => (
              <div
                key={v.id}
                className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-16 w-16 rounded-xl bg-slate-200 dark:bg-slate-900 overflow-hidden shrink-0 flex items-center justify-center">
                    {v.imageUrl ? (
                      <img
                        src={getMediaViewUrl(v.imageUrl)}
                        alt={v.color || "متغير"}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="text-xl opacity-40">🎨</span>
                    )}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="text-xs font-black text-slate-900 dark:text-white truncate">
                      {[v.color, v.leatherColor].filter(Boolean).join(" / ") || v.sku || `متغير #${v.id}`}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="text-emerald-600 dark:text-emerald-400 font-black">
                        {Number(v.price).toLocaleString()} ج.م
                      </span>
                      {v.costPrice !== undefined && (
                        <span className="text-rose-500 font-bold">
                          (تكلفة: {Number(v.costPrice).toLocaleString()})
                        </span>
                      )}
                      {v.sku && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-mono text-[10px]">
                          {v.sku}
                        </span>
                      )}
                    </div>
                    {(v.lengthCm || v.widthCm || v.heightCm) && (
                      <div className="text-[10px] text-slate-500 font-mono">
                        المقاس: {v.lengthCm ?? "—"} × {v.widthCm ?? "—"} × {v.heightCm ?? "—"} سم
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => startEditVariant(v)}
                    className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black"
                  >
                    ✏️ تعديل
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteVarId(v.id)}
                    className="px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 text-xs font-bold"
                  >
                    🗑️ حذف
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Variant Add / Edit Modal */}
      {showVarModal && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveVariant}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                {editingVariantId ? "✏️ تعديل بيانات المتغير" : "➕ إضافة متغير جديد للمنتج"}
              </h3>
              <button
                type="button"
                onClick={resetVariantForm}
                className="px-3 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
              >
                إلغاء ✕
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold mb-1">اللون</label>
                <input
                  type="text"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  placeholder="مثال: بني / أسود"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1">لون الجلد</label>
                <input
                  type="text"
                  value={leatherColor}
                  onChange={(e) => setLeatherColor(e.target.value)}
                  placeholder="مثال: هافان / أبيض"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1">سعر البيع (ج.م) *</label>
                <input
                  type="number"
                  step="0.01"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1">سعر التكلفة (ج.م)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={vCostPrice}
                  onChange={(e) => setVCostPrice(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-slate-50 dark:bg-slate-950 text-xs font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold mb-1">الطول (سم)</label>
                <input
                  type="number"
                  step="0.1"
                  value={lengthCm}
                  onChange={(e) => setLengthCm(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1">العرض (سم)</label>
                <input
                  type="number"
                  step="0.1"
                  value={widthCm}
                  onChange={(e) => setWidthCm(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1">الارتفاع (سم)</label>
                <input
                  type="number"
                  step="0.1"
                  value={heightCm}
                  onChange={(e) => setHeightCm(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1">SKU</label>
                <input
                  type="text"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="تلقائي"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold mb-1">ملاحظات المتغير</label>
              <input
                type="text"
                value={vNotes}
                onChange={(e) => setVNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
              />
            </div>

            <FileDropzone
              label="صورة المتغير"
              hint="PNG, JPG, WEBP"
              accept="image/*"
              file={vImageFile}
              onFileChange={setVImageFile}
              externalUrl={vExternalImgUrl}
              onExternalUrlChange={setVExternalImgUrl}
              compact
            />

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={resetVariantForm}
                className="px-4 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingVar}
                className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black disabled:opacity-50"
              >
                {savingVar ? "جاري الحفظ..." : editingVariantId ? "💾 حفظ تعديل المتغير" : "➕ إضافة المتغير"}
              </button>
            </div>
          </form>
        </div>
      )}

      <LinkedPortfolioSection
        productId={Number(params.id)}
        entityName={name}
        mainImageUrl={existingImgUrl}
        variants={variants.map((v) => ({
          id: v.id,
          label: [v.color, v.leatherColor].filter(Boolean).join(" / ") || v.sku || `متغير #${v.id}`,
          sku: v.sku,
          price: v.price,
          imageUrl: v.imageUrl,
        }))}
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

export default function EditProductPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-5xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <EditProductContent />
    </Suspense>
  );
}
