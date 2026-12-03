"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { FileDropzone } from "@/components/FileDropzone";
import { SearchableSelect } from "@/components/SearchableSelect";
import { API_URL, getStoredEmployee, getStoredToken } from "@/lib/api";

interface DraftVariant {
  sku: string;
  color: string;
  leatherColor: string;
  lengthCm: string;
  widthCm: string;
  heightCm: string;
  price: string;
  costPrice: string;
  notes: string;
  imageFile: File | null;
}

interface CategoryOption {
  id: number;
  name: string;
  codePrefix: string;
}

const emptyVariant = (): DraftVariant => ({
  sku: "",
  color: "",
  leatherColor: "",
  lengthCm: "",
  widthCm: "",
  heightCm: "",
  price: "",
  costPrice: "",
  notes: "",
  imageFile: null,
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

export default function NewProductPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [basePrice, setBasePrice] = useState("");
  const [costPrice, setCostPrice] = useState("");
  const [notes, setNotes] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [variants, setVariants] = useState<DraftVariant[]>([emptyVariant()]);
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
      router.replace("/catalog/products");
      return;
    }
    fetch(`${API_URL}/api/products/categories`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : []))
      .then((cats: CategoryOption[]) => {
        setCategories(cats);
        if (cats.length > 0) setCategoryId(String(cats[0].id));
      })
      .catch(() => {});
  }, [router]);

  const selectedCat = categories.find((c) => String(c.id) === categoryId);

  function updateVariant(idx: number, patch: Partial<DraftVariant>) {
    setVariants((prev) =>
      prev.map((v, i) => (i === idx ? { ...v, ...patch } : v)),
    );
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
      for (const v of variants) {
        if (!v.price.trim()) continue;
        let vImg: { url: string; public_id: string } | null = null;
        if (v.imageFile) {
          vImg = await uploadImage(token, v.imageFile);
        }
        uploadedVariants.push({
          sku: v.sku,
          color: v.color,
          leatherColor: v.leatherColor,
          lengthCm: v.lengthCm || null,
          widthCm: v.widthCm || null,
          heightCm: v.heightCm || null,
          price: Number(v.price),
          costPrice: v.costPrice ? Number(v.costPrice) : 0,
          imageUrl: vImg?.url,
          imagePublicId: vImg?.public_id,
          notes: v.notes,
        });
      }

      const res = await fetch(`${API_URL}/api/products`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name,
          categoryId: categoryId ? Number(categoryId) : null,
          basePrice: basePrice || null,
          costPrice: costPrice ? Number(costPrice) : 0,
          imageUrl: mainImg?.url,
          imagePublicId: mainImg?.public_id,
          notes,
          variants: uploadedVariants,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "فشل حفظ المنتج");
      router.push(`/catalog/products/${data.product.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حفظ المنتج");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            إضافة منتج جديد ومتغيراته
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            أضف المنتج وصورته الأساسية ثم أضف المتغيرات بالألوان والمقاسات والجلد والأسعار
          </p>
        </div>
        <Link
          href="/catalog/products"
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
        >
          ← العودة
        </Link>
      </div>

      {error && <AlertBanner type="error" message={error} />}

      <form onSubmit={handleSubmit} className="space-y-6">
        <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            البيانات الأساسية للمنتج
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
                placeholder="مثال: مكتب مدير تنفيذي موديل A1"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                القسم / الفئة (يحدد كود المنتج والمتغيرات تلقائياً) *
              </label>
              <SearchableSelect
                value={categoryId}
                onChange={setCategoryId}
                required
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
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                السعر المبدئي (اختياري)
              </label>
              <input
                type="number"
                step="0.01"
                value={basePrice}
                onChange={(e) => setBasePrice(e.target.value)}
                placeholder="0.00"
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
                placeholder="0.00"
                className="w-full px-3.5 py-2.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-slate-950 text-sm font-bold text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <FileDropzone
                label="صورة المنتج الرئيسية"
                hint="PNG, JPG, WEBP"
                accept="image/*"
                file={imageFile}
                onFileChange={setImageFile}
                compact
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              ملاحظات المنتج
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="مواصفات الخامات، الخشب، الضمان..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>
        </section>

        {/* Variants Builder */}
        <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              متغيرات المنتج (الألوان والمقاسات والأسعار)
            </h2>
            <button
              type="button"
              onClick={() => setVariants((prev) => [...prev, emptyVariant()])}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
            >
              ➕ إضافة متغير آخر
            </button>
          </div>

          <div className="space-y-4">
            {variants.map((v, idx) => (
              <div
                key={idx}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-amber-600 dark:text-amber-400">
                    متغير #{idx + 1}
                  </span>
                  {variants.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setVariants((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-xs font-bold text-red-500 hover:underline"
                    >
                      إزالة
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    value={v.color}
                    onChange={(e) => updateVariant(idx, { color: e.target.value })}
                    placeholder="اللون (مثال: جوزي / أسود)"
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={v.leatherColor}
                    onChange={(e) =>
                      updateVariant(idx, { leatherColor: e.target.value })
                    }
                    placeholder="لون الجلد (مثال: جملي / أسود)"
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    type="number"
                    step="0.01"
                    value={v.price}
                    onChange={(e) => updateVariant(idx, { price: e.target.value })}
                    placeholder="سعر البيع لهذا المتغير (ج.م) *"
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white font-bold"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={v.costPrice}
                    onChange={(e) => updateVariant(idx, { costPrice: e.target.value })}
                    placeholder="سعر التوريد / التكلفة (ج.م)"
                    className="px-3 py-2 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-slate-900 text-xs text-slate-900 dark:text-white font-bold"
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <input
                    type="number"
                    step="0.1"
                    value={v.lengthCm}
                    onChange={(e) =>
                      updateVariant(idx, { lengthCm: e.target.value })
                    }
                    placeholder="الطول (سم)"
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    type="number"
                    step="0.1"
                    value={v.widthCm}
                    onChange={(e) =>
                      updateVariant(idx, { widthCm: e.target.value })
                    }
                    placeholder="العرض (سم)"
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    type="number"
                    step="0.1"
                    value={v.heightCm}
                    onChange={(e) =>
                      updateVariant(idx, { heightCm: e.target.value })
                    }
                    placeholder="الارتفاع (سم)"
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={v.sku}
                    onChange={(e) => updateVariant(idx, { sku: e.target.value })}
                    placeholder="SKU (يُولّد تلقائياً إذا تُرك فارغاً)"
                    className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white font-mono"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                  <input
                    type="text"
                    value={v.notes}
                    onChange={(e) => updateVariant(idx, { notes: e.target.value })}
                    placeholder="ملاحظات المتغير..."
                    className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                  />
                  <FileDropzone
                    hint="صورة المتغير (اختياري)"
                    accept="image/*"
                    file={v.imageFile}
                    onFileChange={(f) => updateVariant(idx, { imageFile: f })}
                    compact
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-sm transition"
        >
          {saving ? "جاري رفع الصور وحفظ المنتج..." : "حفظ المنتج والمتغيرات"}
        </button>
      </form>
    </main>
  );
}
