"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { FileDropzone } from "@/components/FileDropzone";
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
  leatherColor: string | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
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
  imageFile: File | null;
  items: DraftComponentItem[];
}

const emptyComponent = (): DraftComponentItem => ({
  productId: "",
  variantId: "",
  quantity: 1,
});

const emptyBundleVariant = (): DraftBundleVariant => ({
  title: "",
  bundlePrice: "",
  costMode: "auto",
  costPrice: "",
  notes: "",
  imageFile: null,
  items: [emptyComponent()],
});

async function uploadImage(token: string, file: File) {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch(`${API_URL}/api/media/upload`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: fd,
  });
  if (!res.ok) throw new Error("فشل رفع الصورة");
  return (await res.json()) as { url: string; public_id: string };
}

export default function NewBundlePage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [notes, setNotes] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);

  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [variantsByProduct, setVariantsByProduct] = useState<
    Record<string, VariantOption[]>
  >({});
  const [bundleVariants, setBundleVariants] = useState<DraftBundleVariant[]>([
    emptyBundleVariant(),
  ]);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      fetch(`${API_URL}/api/products/categories`, {
        headers: { Authorization: `Bearer ${token}` },
      }).then((r) => (r.ok ? r.json() : [])),
      fetch(`${API_URL}/api/products`, {
        headers: { Authorization: `Bearer ${token}` },
      }).then((r) => (r.ok ? r.json() : [])),
    ])
      .then(([cats, prods]: [CategoryOption[], ProductSummary[]]) => {
        setCategories(cats);
        const pkgCat =
          cats.find((c) => c.codePrefix === "PKG") ||
          cats.find((c) => c.name.includes("أطقم")) ||
          cats[0];
        if (pkgCat) setCategoryId(String(pkgCat.id));
        setProducts(prods);
      })
      .catch(() => {});
  }, [router]);

  async function ensureProductVariants(productId: string) {
    if (!productId || variantsByProduct[productId]) return;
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

  function updateBV(vIdx: number, patch: Partial<DraftBundleVariant>) {
    setBundleVariants((prev) =>
      prev.map((bv, i) => (i === vIdx ? { ...bv, ...patch } : bv)),
    );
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

  function calcVariantComponentsTotal(bv: DraftBundleVariant): number {
    return bv.items.reduce((sum, it) => {
      if (!it.productId) return sum;
      const vars = variantsByProduct[it.productId] || [];
      const chosen = vars.find((v) => String(v.id) === it.variantId);
      const prod = products.find((p) => String(p.id) === it.productId);
      const unit = chosen ? chosen.price : prod?.basePrice || 0;
      return sum + unit * Math.max(1, it.quantity);
    }, 0);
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

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;

    setSaving(true);
    setError(null);
    try {
      let mainImg: { url: string; public_id: string } | null = null;
      if (imageFile) {
        mainImg = await uploadImage(token, imageFile);
      }

      const uploadedVariants = [];
      for (const bv of bundleVariants) {
        if (!bv.title.trim() || !bv.bundlePrice.trim()) continue;
        let bvImg: { url: string; public_id: string } | null = null;
        if (bv.imageFile) {
          bvImg = await uploadImage(token, bv.imageFile);
        }
        uploadedVariants.push({
          title: bv.title.trim(),
          bundlePrice: Number(bv.bundlePrice),
          costMode: bv.costMode,
          costPrice: bv.costMode === "manual" ? Number(bv.costPrice || 0) : 0,
          notes: bv.notes,
          imageUrl: bvImg?.url,
          imagePublicId: bvImg?.public_id,
          items: bv.items
            .filter((it) => it.productId)
            .map((it) => ({
              productId: Number(it.productId),
              variantId: it.variantId ? Number(it.variantId) : null,
              quantity: Math.max(1, Number(it.quantity || 1)),
            })),
        });
      }

      if (uploadedVariants.length === 0) {
        throw new Error("يجب إضافة متغير واحد على الأقل للطقم مع الاسم والسعر");
      }

      const res = await fetch(`${API_URL}/api/products/bundles`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name,
          categoryId: categoryId ? Number(categoryId) : null,
          imageUrl: mainImg?.url,
          imagePublicId: mainImg?.public_id,
          notes,
          variants: uploadedVariants,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "فشل حفظ الباكدج");
      router.push(`/catalog/bundles/${data.bundle.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حفظ الباكدج");
    } finally {
      setSaving(false);
    }
  }

  const selectedCat = categories.find((c) => String(c.id) === categoryId);

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            إنشاء باكدج / طقم رئيسي بمتغيراته
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            أنشئ الطقم الرئيسي ثم أضف متغيراته (مثل مقاس 180سم، مقاس 200سم) وكل متغير بمكوناته الخاصة
          </p>
        </div>
        <Link
          href="/catalog/bundles"
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
        >
          ← العودة للباكدجات
        </Link>
      </div>

      {error && <AlertBanner type="error" message={error} />}

      <form onSubmit={handleSubmit} className="space-y-6">
        <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            البيانات الرئيسية للطقم
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                اسم الباكدج / الطقم *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                placeholder="مثال: طقم مكتب مدير تنفيذي A1"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                القسم / الفئة
              </label>
              <SearchableSelect
                value={categoryId}
                onChange={setCategoryId}
                placeholder="— اختر القسم —"
                searchPlaceholder="🔍 ابحث باسم القسم أو الكود..."
                options={categories.map((c) => ({
                  value: String(c.id),
                  label: c.name,
                  sublabel: c.codePrefix,
                }))}
              />
              {selectedCat && (
                <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-1 font-mono">
                  الكود التلقائي: {selectedCat.codePrefix}-XXXX • المتغيرات: {selectedCat.codePrefix}-XXXX-V01
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              placeholder="ملاحظات عامة للطقم..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
            <FileDropzone
              label="الصورة الرئيسية للطقم"
              hint="PNG, JPG, WEBP"
              accept="image/*"
              file={imageFile}
              onFileChange={setImageFile}
              compact
            />
          </div>
        </section>

        {/* Nested Bundle Variants */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              متغيرات الطقم ومكونات كل متغير ({bundleVariants.length})
            </h2>
            <button
              type="button"
              onClick={() =>
                setBundleVariants((prev) => [...prev, emptyBundleVariant()])
              }
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
            >
              ➕ إضافة متغير طقم جديد (مقاس / مواصفة أخرى)
            </button>
          </div>

          {bundleVariants.map((bv, vIdx) => {
            const compTotal = calcVariantComponentsTotal(bv);
            return (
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
                      حذف هذا المتغير
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <input
                    type="text"
                    value={bv.title}
                    onChange={(e) => updateBV(vIdx, { title: e.target.value })}
                    required
                    placeholder="اسم المتغير (مثال: مقاس 180سم - لون جوزي) *"
                    className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  />
                  <div className="flex gap-2">
                    <input
                      type="number"
                      step="0.01"
                      value={bv.bundlePrice}
                      onChange={(e) =>
                        updateBV(vIdx, { bundlePrice: e.target.value })
                      }
                      required
                      placeholder="سعر هذا المتغير (ج.م) *"
                      className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white font-bold"
                    />
                    {compTotal > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          updateBV(vIdx, { bundlePrice: String(compTotal) })
                        }
                        className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 shrink-0"
                      >
                        المجموع ({compTotal.toLocaleString()})
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                  <input
                    type="text"
                    value={bv.notes}
                    onChange={(e) => updateBV(vIdx, { notes: e.target.value })}
                    placeholder="ملاحظات هذا المتغير..."
                    className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-white"
                  />
                  <FileDropzone
                    hint="صورة هذا المتغير (اختياري)"
                    accept="image/*"
                    file={bv.imageFile}
                    onFileChange={(f) => updateBV(vIdx, { imageFile: f })}
                    compact
                  />
                </div>

                {/* Supply / Cost Price Options */}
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

                {/* Components for this Bundle Variant */}
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      مكونات هذا المتغير (مجموع المكونات: {compTotal.toLocaleString()} ج.م)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateBV(vIdx, { items: [...bv.items, emptyComponent()] })
                      }
                      className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold"
                    >
                      ➕ إضافة قطعة
                    </button>
                  </div>

                  {bv.items.map((it, cIdx) => {
                    const prodVars = variantsByProduct[it.productId] || [];
                    return (
                      <div
                        key={cIdx}
                        className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-center"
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
                          value={it.variantId}
                          onChange={(vid) =>
                            updateBVItem(vIdx, cIdx, { variantId: vid })
                          }
                          disabled={!it.productId}
                          placeholder={
                            prodVars.length > 0
                              ? "— اختر متغير المنتج —"
                              : "المنتج الأساسي"
                          }
                          searchPlaceholder="🔍 ابحث باللون أو المقاس أو SKU..."
                          options={prodVars.map((v) => ({
                            value: String(v.id),
                            label: [
                              v.color,
                              v.leatherColor ? `جلد ${v.leatherColor}` : null,
                              v.lengthCm || v.widthCm || v.heightCm
                                ? `${v.lengthCm ?? "-"}×${v.widthCm ?? "-"}×${v.heightCm ?? "-"}سم`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(" | ") || "متغير",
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

                        {bv.items.length > 1 && (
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
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </section>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-sm transition"
        >
          {saving ? "جاري الحفظ..." : "حفظ الباكدج ومتغيراته"}
        </button>
      </form>
    </main>
  );
}
