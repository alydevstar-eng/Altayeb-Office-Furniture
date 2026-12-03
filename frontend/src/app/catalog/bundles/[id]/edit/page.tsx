"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { type FormEvent, Suspense, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { FileDropzone } from "@/components/FileDropzone";
import { LinkedPortfolioSection } from "@/components/LinkedPortfolioSection";
import { SearchableSelect } from "@/components/SearchableSelect";
import { API_URL, getStoredEmployee, getStoredToken } from "@/lib/api";

interface CategoryOption {
  id: number;
  name: string;
  codePrefix: string;
}

interface ProductSummary {
  id: number;
  productCode: string | null;
  name: string;
  basePrice: number | null;
  costPrice?: number;
}

interface VariantOption {
  id: number;
  sku: string | null;
  color: string | null;
  price: number;
  costPrice?: number;
}

interface DraftComponentItem {
  productId: string;
  variantId: string;
  quantity: number;
}

interface DraftBundleVariant {
  title: string;
  bundlePrice: string;
  costMode: "auto" | "manual";
  costPrice: string;
  notes: string;
  existingImageUrl: string | null;
  imageFile: File | null;
  items: DraftComponentItem[];
}

function EditBundleContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [name, setName] = useState("");
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [notes, setNotes] = useState("");
  const [existingImg, setExistingImg] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);

  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [variantsByProduct, setVariantsByProduct] = useState<
    Record<string, VariantOption[]>
  >({});
  const [bundleVariants, setBundleVariants] = useState<DraftBundleVariant[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function ensureProductVariants(productId: string) {
    if (!productId) return;
    const token = getStoredToken();
    if (!token) return;
    try {
      const res = await fetch(`${API_URL}/api/products/${productId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      setVariantsByProduct((prev) => ({
        ...prev,
        [productId]: data.variants || [],
      }));
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (user.roleKey !== "gm" && user.roleKey !== "production") {
      router.replace("/catalog/bundles");
      return;
    }

    Promise.all([
      fetch(`${API_URL}/api/products/bundles/${params.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      }).then((r) => {
        if (!r.ok) throw new Error("تعذر تحميل بيانات الباكدج");
        return r.json();
      }),
      fetch(`${API_URL}/api/products/categories`, {
        headers: { Authorization: `Bearer ${token}` },
      }).then((r) => (r.ok ? r.json() : [])),
      fetch(`${API_URL}/api/products`, {
        headers: { Authorization: `Bearer ${token}` },
      }).then((r) => (r.ok ? r.json() : [])),
    ])
      .then(async ([detail, cats, prods]) => {
        const b = detail.bundle;
        setName(b.name || "");
        setCategoryId(b.categoryId ? String(b.categoryId) : "");
        setNotes(b.notes || "");
        setExistingImg(b.imageUrl || null);
        setCategories(cats);
        setProducts(prods);

        const mappedVars: DraftBundleVariant[] = (detail.variants || []).map(
          (v: {
            title: string;
            bundlePrice: number;
            costMode?: "auto" | "manual";
            costPrice?: number;
            notes: string | null;
            imageUrl: string | null;
            items: { productId: number; variantId: number | null; quantity: number }[];
          }) => ({
            title: v.title,
            bundlePrice: String(v.bundlePrice),
            costMode: v.costMode === "manual" ? "manual" : "auto",
            costPrice: v.costMode === "manual" && v.costPrice !== undefined ? String(v.costPrice) : "",
            notes: v.notes || "",
            existingImageUrl: v.imageUrl || null,
            imageFile: null,
            items:
              v.items.length > 0
                ? v.items.map((it) => ({
                    productId: String(it.productId),
                    variantId: it.variantId ? String(it.variantId) : "",
                    quantity: it.quantity || 1,
                  }))
                : [{ productId: "", variantId: "", quantity: 1 }],
          }),
        );
        setBundleVariants(
          mappedVars.length > 0
            ? mappedVars
            : [
                {
                  title: "النسخة الأساسية",
                  bundlePrice: String(b.bundlePrice ?? 0),
                  costMode: b.costMode === "manual" ? "manual" : "auto",
                  costPrice: b.costMode === "manual" && b.costPrice !== undefined ? String(b.costPrice) : "",
                  notes: "",
                  existingImageUrl: null,
                  imageFile: null,
                  items: [{ productId: "", variantId: "", quantity: 1 }],
                },
              ],
        );

        const pids = new Set<string>();
        for (const v of mappedVars) {
          for (const it of v.items) {
            if (it.productId) pids.add(it.productId);
          }
        }
        await Promise.all(Array.from(pids).map((pid) => ensureProductVariants(pid)));
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "خطأ غير متوقع");
      })
      .finally(() => setLoading(false));
  }, [params.id, router]);

  function updateBV(vIdx: number, patch: Partial<DraftBundleVariant>) {
    setBundleVariants((prev) =>
      prev.map((bv, i) => (i === vIdx ? { ...bv, ...patch } : bv)),
    );
  }

  function calcVariantComponentsCost(bv: DraftBundleVariant): number {
    return bv.items.reduce((sum, it) => {
      if (!it.productId) return sum;
      const vars = variantsByProduct[it.productId] || [];
      const chosen = vars.find((v) => String(v.id) === it.variantId);
      const prod = products.find((p) => String(p.id) === it.productId);
      const unitCost =
        chosen && (chosen.costPrice ?? 0) > 0
          ? Number(chosen.costPrice)
          : Number(prod?.costPrice || 0);
      return sum + unitCost * Math.max(1, it.quantity);
    }, 0);
  }

  function updateBVItem(
    vIdx: number,
    cIdx: number,
    patch: Partial<DraftComponentItem>,
  ) {
    setBundleVariants((prev) =>
      prev.map((bv, i) =>
        i === vIdx
          ? {
              ...bv,
              items: bv.items.map((it, j) =>
                j === cIdx ? { ...it, ...patch } : it,
              ),
            }
          : bv,
      ),
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;

    setSaving(true);
    setError(null);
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
        if (!upRes.ok) throw new Error("فشل رفع الصورة");
        const media = await upRes.json();
        imageUrl = media.url;
        imagePublicId = media.public_id;
      }

      const uploadedVariants = [];
      for (const bv of bundleVariants) {
        if (!bv.title.trim() || !bv.bundlePrice.trim()) continue;
        let bvImgUrl = bv.existingImageUrl || undefined;
        let bvImgId: string | undefined;
        if (bv.imageFile) {
          const fd = new FormData();
          fd.append("file", bv.imageFile);
          const upRes = await fetch(`${API_URL}/api/media/upload`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
            body: fd,
          });
          if (!upRes.ok) throw new Error("فشل رفع صورة المتغير");
          const media = await upRes.json();
          bvImgUrl = media.url;
          bvImgId = media.public_id;
        }
        uploadedVariants.push({
          title: bv.title.trim(),
          bundlePrice: Number(bv.bundlePrice),
          costMode: bv.costMode,
          costPrice: bv.costMode === "manual" ? Number(bv.costPrice || 0) : 0,
          notes: bv.notes,
          imageUrl: bvImgUrl,
          imagePublicId: bvImgId,
          items: bv.items
            .filter((it) => it.productId)
            .map((it) => ({
              productId: Number(it.productId),
              variantId: it.variantId ? Number(it.variantId) : null,
              quantity: Math.max(1, Number(it.quantity || 1)),
            })),
        });
      }

      const res = await fetch(`${API_URL}/api/products/bundles/${params.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name,
          categoryId: categoryId ? Number(categoryId) : null,
          notes,
          ...(imageUrl ? { imageUrl, imagePublicId } : {}),
          variants: uploadedVariants,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "فشل تحديث الباكدج");
      router.push(`/catalog/bundles/${params.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل التحديث");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="max-w-5xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
        جاري تحميل بيانات الباكدج...
      </main>
    );
  }

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
          تعديل الباكدج ومتغيراته
        </h1>
        <Link
          href={`/catalog/bundles/${params.id}`}
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
        >
          ← العودة للتفاصيل
        </Link>
      </div>

      {error && <AlertBanner type="error" message={error} />}

      <form onSubmit={handleSubmit} className="space-y-6">
        <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              placeholder="اسم الطقم"
              className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="ملاحظات الطقم..."
              className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
            <FileDropzone
              label="تحديث الصورة الرئيسية"
              accept="image/*"
              file={imageFile}
              onFileChange={setImageFile}
              existingUrl={existingImg}
              compact
            />
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              متغيرات الطقم ({bundleVariants.length})
            </h2>
            <button
              type="button"
              onClick={() =>
                setBundleVariants((prev) => [
                  ...prev,
                  {
                    title: "",
                    bundlePrice: "",
                    costMode: "auto",
                    costPrice: "",
                    notes: "",
                    existingImageUrl: null,
                    imageFile: null,
                    items: [{ productId: "", variantId: "", quantity: 1 }],
                  },
                ])
              }
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
            >
              ➕ إضافة متغير طقم
            </button>
          </div>

          {bundleVariants.map((bv, vIdx) => (
            <div
              key={vIdx}
              className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-black text-indigo-600 dark:text-indigo-400">
                  متغير الطقم #{vIdx + 1}
                </span>
                {bundleVariants.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setBundleVariants((prev) =>
                        prev.filter((_, i) => i !== vIdx),
                      )
                    }
                    className="text-xs font-bold text-red-500 hover:underline"
                  >
                    حذف المتغير
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={bv.title}
                  onChange={(e) => updateBV(vIdx, { title: e.target.value })}
                  required
                  placeholder="اسم المتغير"
                  className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
                <input
                  type="number"
                  step="0.01"
                  value={bv.bundlePrice}
                  onChange={(e) =>
                    updateBV(vIdx, { bundlePrice: e.target.value })
                  }
                  required
                  placeholder="السعر"
                  className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white font-bold"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-900/50 space-y-2.5">
                <div className="text-xs font-extrabold text-emerald-800 dark:text-emerald-300">
                  💵 سعر التوريد / التكلفة للطقم (جنيه مصري)
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => updateBV(vIdx, { costMode: "auto" })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                      bv.costMode === "auto"
                        ? "bg-emerald-600 text-white border-emerald-600"
                        : "bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                    }`}
                  >
                    🧮 احتساب تلقائي من المنتجات المكونة ({calcVariantComponentsCost(bv).toLocaleString("en-US")} ج.م)
                  </button>
                  <button
                    type="button"
                    onClick={() => updateBV(vIdx, { costMode: "manual" })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                      bv.costMode === "manual"
                        ? "bg-amber-500 text-slate-950 border-amber-500"
                        : "bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                    }`}
                  >
                    ✏️ تحديد سعر توريد خاص بالطقم
                  </button>
                </div>
                {bv.costMode === "manual" && (
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={bv.costPrice}
                      onChange={(e) => updateBV(vIdx, { costPrice: e.target.value })}
                      placeholder="أدخل سعر التوريد الخاص بالطقم (ج.م)"
                      className="w-60 px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 text-xs font-bold"
                    />
                    <span className="text-xs text-slate-500">ج.م</span>
                  </div>
                )}
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    مكونات هذا المتغير
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateBV(vIdx, {
                        items: [
                          ...bv.items,
                          { productId: "", variantId: "", quantity: 1 },
                        ],
                      })
                    }
                    className="px-3 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold"
                  >
                    ➕ قطعة
                  </button>
                </div>

                {bv.items.map((it, cIdx) => {
                  const prodVars = variantsByProduct[it.productId] || [];
                  return (
                    <div
                      key={cIdx}
                      className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-center"
                    >
                      <SearchableSelect
                        value={it.productId}
                        onChange={(pid) => {
                          updateBVItem(vIdx, cIdx, {
                            productId: pid,
                            variantId: "",
                          });
                          void ensureProductVariants(pid);
                        }}
                        placeholder="— اختر المنتج —"
                        searchPlaceholder="🔍 ابحث باسم المنتج أو الكود..."
                        options={products.map((p) => ({
                          value: String(p.id),
                          label: p.name,
                          sublabel: p.productCode || `#${p.id}`,
                        }))}
                      />
                      <SearchableSelect
                        value={it.variantId}
                        onChange={(vid) =>
                          updateBVItem(vIdx, cIdx, { variantId: vid })
                        }
                        allowClear
                        placeholder="المنتج الأساسي"
                        searchPlaceholder="🔍 ابحث باللون أو SKU..."
                        options={prodVars.map((v) => ({
                          value: String(v.id),
                          label: v.color || v.sku || "متغير",
                          sublabel: `${v.sku || ""} • ${v.price.toLocaleString()} ج.م`,
                        }))}
                      />
                      <input
                        type="number"
                        min={1}
                        value={it.quantity}
                        onChange={(e) =>
                          updateBVItem(vIdx, cIdx, {
                            quantity: Math.max(1, Number(e.target.value || 1)),
                          })
                        }
                        className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white font-bold"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateBV(vIdx, {
                            items: bv.items.filter((_, j) => j !== cIdx),
                          })
                        }
                        className="text-xs font-bold text-red-500 hover:underline text-left"
                      >
                        إزالة
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </section>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-sm transition"
        >
          {saving ? "جاري الحفظ..." : "حفظ التعديلات"}
        </button>
      </form>

      <LinkedPortfolioSection
        bundleId={Number(params.id)}
        entityName={name}
        mainImageUrl={existingImg}
        variants={bundleVariants.map((v, idx) => ({
          id: idx + 1,
          label: v.title || `متغير #${idx + 1}`,
          price: v.bundlePrice ? Number(v.bundlePrice) : null,
          imageUrl: v.existingImageUrl,
        }))}
      />
    </main>
  );
}

export default function EditBundlePage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-5xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <EditBundleContent />
    </Suspense>
  );
}
