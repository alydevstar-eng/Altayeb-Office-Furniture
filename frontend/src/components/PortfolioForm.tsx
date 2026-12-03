"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { API_URL, getMediaViewUrl, getStoredToken } from "@/lib/api";

export interface PortfolioMediaItem {
  url: string;
  publicId?: string | null;
  mediaType: "image" | "video";
  caption?: string | null;
  targetType?: "general" | "product" | "bundle";
  targetId?: number | null;
  targetLabel?: string | null;
}

export interface PortfolioProjectData {
  id?: number;
  title: string;
  description: string | null;
  clientName: string | null;
  location: string | null;
  projectDate: string | null;
  productId: number | null;
  bundleId: number | null;
  invoiceId: number | null;
  mediaItems: PortfolioMediaItem[];
  isFeatured: boolean;
  isPublished: boolean;
}

interface OptionItem {
  id: number;
  label: string;
}

export function PortfolioForm({
  initial,
  defaultProductId,
  defaultBundleId,
  defaultInvoiceId,
}: {
  initial?: PortfolioProjectData;
  defaultProductId?: string | null;
  defaultBundleId?: string | null;
  defaultInvoiceId?: string | null;
}) {
  const router = useRouter();
  const isEdit = Boolean(initial?.id);

  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [clientName, setClientName] = useState(initial?.clientName ?? "");
  const [location, setLocation] = useState(initial?.location ?? "");
  const [projectDate, setProjectDate] = useState(initial?.projectDate ?? "");
  const [productId, setProductId] = useState(
    initial?.productId ? String(initial.productId) : defaultProductId || "",
  );
  const [bundleId, setBundleId] = useState(
    initial?.bundleId ? String(initial.bundleId) : defaultBundleId || "",
  );
  const [invoiceId, setInvoiceId] = useState(
    initial?.invoiceId ? String(initial.invoiceId) : defaultInvoiceId || "",
  );
  const [mediaItems, setMediaItems] = useState<PortfolioMediaItem[]>(
    initial?.mediaItems ?? [],
  );
  const [isFeatured, setIsFeatured] = useState(initial?.isFeatured ?? false);
  const [isPublished, setIsPublished] = useState(initial?.isPublished ?? true);

  const [products, setProducts] = useState<OptionItem[]>([]);
  const [bundles, setBundles] = useState<OptionItem[]>([]);
  const [invoices, setInvoices] = useState<OptionItem[]>([]);
  const [invoicePreview, setInvoicePreview] = useState<{
    invoiceNumber: string;
    customerName: string;
    deliveryStatus?: string | null;
    deliveryDate?: string | null;
    items: Array<{
      itemType: "product" | "bundle";
      productId?: number | null;
      bundleId?: number | null;
      itemTitle: string;
      quantity: number;
    }>;
  } | null>(null);
  const [extUrl, setExtUrl] = useState("");
  const [extType, setExtType] = useState<"auto" | "image" | "video">("auto");
  const [addingExt, setAddingExt] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleInvoiceSelect(nextId: string) {
    setInvoiceId(nextId);
    if (!nextId) {
      setInvoicePreview(null);
      return;
    }
    const token = getStoredToken();
    if (!token) return;
    try {
      const res = await fetch(`${API_URL}/api/invoices/${nextId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const d = await res.json();
      const inv = d.invoice;
      const invItems = Array.isArray(d.items) ? d.items : [];
      if (inv) {
        if (inv.customerName) setClientName(inv.customerName);
        if (inv.customerAddress) setLocation(inv.customerAddress);
        if (inv.deliveryDate || inv.invoiceDate) {
          setProjectDate((inv.deliveryDate || inv.invoiceDate || "").slice(0, 10));
        }
        if (!title.trim()) {
          setTitle(`توريد وتركيب — ${inv.customerName || ""} (${inv.invoiceNumber})`);
        }
        setInvoicePreview({
          invoiceNumber: inv.invoiceNumber,
          customerName: inv.customerName,
          deliveryStatus: inv.deliveryStatus,
          deliveryDate: inv.deliveryDate,
          items: invItems,
        });
        const firstProd = invItems.find((it: { itemType: string; productId?: number }) => it.itemType === "product" && it.productId);
        const firstBundle = invItems.find((it: { itemType: string; bundleId?: number }) => it.itemType === "bundle" && it.bundleId);
        if (firstProd?.productId) setProductId(String(firstProd.productId));
        if (firstBundle?.bundleId) setBundleId(String(firstBundle.bundleId));
      }
    } catch {
      // ignore
    }
  }

  async function handleAddExternalMedia() {
    const clean = extUrl.trim();
    if (!clean) return;
    const token = getStoredToken();
    if (!token) return;
    setAddingExt(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/media/external`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          url: clean,
          resourceType: extType === "auto" ? undefined : extType,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || "تعذر إضافة الرابط الخارجي");
      setMediaItems((prev) => [
        ...prev,
        {
          url: d.url,
          publicId: d.public_id,
          mediaType: d.resource_type === "video" ? "video" : "image",
          caption: "",
        },
      ]);
      setExtUrl("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ في الرابط");
    } finally {
      setAddingExt(false);
    }
  }

  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;
    Promise.all([
      fetch(`${API_URL}/api/products`, { headers: { Authorization: `Bearer ${token}` } }),
      fetch(`${API_URL}/api/products/bundles`, { headers: { Authorization: `Bearer ${token}` } }),
      fetch(`${API_URL}/api/invoices`, { headers: { Authorization: `Bearer ${token}` } }),
    ])
      .then(async ([pRes, bRes, iRes]) => {
        if (pRes.ok) {
          const list = await pRes.json();
          setProducts(
            Array.isArray(list)
              ? list.map((p: { id: number; name: string; productCode?: string }) => ({
                  id: p.id,
                  label: p.productCode ? `${p.name} (${p.productCode})` : p.name,
                }))
              : [],
          );
        }
        if (bRes.ok) {
          const list = await bRes.json();
          setBundles(
            Array.isArray(list)
              ? list.map((b: { id: number; name: string; bundleCode?: string }) => ({
                  id: b.id,
                  label: b.bundleCode ? `${b.name} (${b.bundleCode})` : b.name,
                }))
              : [],
          );
        }
        if (iRes.ok) {
          const list = await iRes.json();
          setInvoices(
            Array.isArray(list)
              ? list.map((inv: { id: number; invoiceNumber: string; customerName?: string }) => ({
                  id: inv.id,
                  label: `${inv.invoiceNumber}${inv.customerName ? ` — ${inv.customerName}` : ""}`,
                }))
              : [],
          );
        }
      })
      .catch(() => undefined);
  }, []);

  async function handleFilesUpload(files: FileList | null) {
    if (!files || files.length === 0) return;
    const token = getStoredToken();
    if (!token) return;
    setUploading(true);
    setError(null);
    try {
      const uploaded: PortfolioMediaItem[] = [];
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch(`${API_URL}/api/media/upload`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: fd,
        });
        if (!res.ok) throw new Error(`فشل رفع الملف: ${file.name}`);
        const d = await res.json();
        uploaded.push({
          url: d.url,
          publicId: d.public_id || null,
          mediaType: file.type.startsWith("video/") ? "video" : "image",
          caption: "",
        });
      }
      setMediaItems((prev) => [...prev, ...uploaded]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ أثناء رفع الملفات");
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    setSaving(true);
    setError(null);
    try {
      const url = isEdit
        ? `${API_URL}/api/portfolio/${initial!.id}`
        : `${API_URL}/api/portfolio`;
      const res = await fetch(url, {
        method: isEdit ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title,
          description: description || null,
          clientName: clientName || null,
          location: location || null,
          projectDate: projectDate || null,
          productId: productId ? Number(productId) : null,
          bundleId: bundleId ? Number(bundleId) : null,
          invoiceId: invoiceId ? Number(invoiceId) : null,
          mediaItems,
          isFeatured,
          isPublished,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || "تعذر حفظ سابقة الأعمال");
      router.push(`/catalog/portfolio/${d.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}

      {/* Step 1: Invoice & Product/Bundle Linking FIRST */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-amber-400/50 dark:border-amber-600/40 p-6 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-black text-slate-900 dark:text-white">
            🧾 الخطوة 1: اختر الفاتورة (للتعبئة التلقائية للعميل والمنتجات والتسليم)
          </h2>
          <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
            أو اختر المنتج / الباكدج مباشرة
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-3">
            <label className="block text-xs font-bold mb-1">الفاتورة المرتبطة (تملأ بيانات العميل والموقع والتاريخ والمنتجات تلقائياً)</label>
            <select
              value={invoiceId}
              onChange={(e) => void handleInvoiceSelect(e.target.value)}
              className="w-full rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50/40 dark:bg-slate-950 px-3 py-2.5 text-xs font-bold"
            >
              <option value="">-- اختر الفاتورة للتعبئة التلقائية (أو اتركه فارغاً) --</option>
              {invoices.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold mb-1">المنتج الرئيسي المرتبط (اختياري)</label>
            <select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="">-- بدون منتج محدد --</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-bold mb-1">الباكدج / الطقم الرئيسي المرتبط (اختياري)</label>
            <select
              value={bundleId}
              onChange={(e) => setBundleId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="">-- بدون باكدج محدد --</option>
              {bundles.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {invoicePreview && (
          <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 p-4 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-amber-900 dark:text-amber-300">
              <span>
                ✅ تم ربط فاتورة {invoicePreview.invoiceNumber} — العميل: {invoicePreview.customerName}
              </span>
              {invoicePreview.deliveryStatus && (
                <span>🚚 حالة التسليم: {invoicePreview.deliveryStatus}</span>
              )}
            </div>
            {invoicePreview.items.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-slate-500">بنود الفاتورة (اضغط للربط):</span>
                {invoicePreview.items.map((it, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      if (it.itemType === "product" && it.productId) {
                        setProductId(String(it.productId));
                      } else if (it.itemType === "bundle" && it.bundleId) {
                        setBundleId(String(it.bundleId));
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-[11px] font-bold hover:bg-amber-100"
                  >
                    {it.itemType === "bundle" ? "🎁" : "🪑"} {it.itemTitle} (×{it.quantity})
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-xs">
        <h2 className="text-sm font-black text-slate-900 dark:text-white">
          📸 الخطوة 2: بيانات المشروع / التوريد على أرض الواقع
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-bold mb-1">عنوان العمل / المشروع *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثال: تجهيز مقر شركة النور الهندسية — مكتب مدير وطقم استقبال"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">اسم العميل / الجهة</label>
            <input
              type="text"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="مثال: شركة النور للاستثمار"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">الموقع / المدينة</label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="مثال: التجمع الخامس — القاهرة الجديدة"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">تاريخ التنفيذ / التسليم</label>
            <input
              type="date"
              value={projectDate}
              onChange={(e) => setProjectDate(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs font-mono"
            />
          </div>
          <div className="flex items-end gap-4 pb-2">
            <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={isFeatured}
                onChange={(e) => setIsFeatured(e.target.checked)}
              />
              <span>⭐ مشروع مميز</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={isPublished}
                onChange={(e) => setIsPublished(e.target.checked)}
              />
              <span>منشور لفريق المبيعات</span>
            </label>
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold mb-1">وصف وتفاصيل التنفيذ</label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="تفاصيل الخامات، الألوان، والتركيب في موقع العميل..."
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
          />
        </div>
      </section>

      {/* Media Upload (Images + Videos) */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-black text-slate-900 dark:text-white">
            🎬 الصور والفيديوهات الواقعية ({mediaItems.length})
          </h2>
          <label className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer">
            <input
              type="file"
              multiple
              accept="image/*,video/*"
              className="hidden"
              onChange={(e) => void handleFilesUpload(e.target.files)}
            />
            {uploading ? "جاري الرفع..." : "➕ رفع صور أو فيديوهات"}
          </label>
        </div>

        {/* Add External Media URL */}
        <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <input
            type="url"
            value={extUrl}
            onChange={(e) => setExtUrl(e.target.value)}
            placeholder="🔗 أو الصق رابط صورة / فيديو خارجي (https://...) وسيُحفظ أيضاً في مكتبة الوسائط"
            className="flex-1 min-w-[220px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
          />
          <select
            value={extType}
            onChange={(e) => setExtType(e.target.value as "auto" | "image" | "video")}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-bold"
          >
            <option value="auto">تلقائي</option>
            <option value="image">صورة</option>
            <option value="video">فيديو</option>
          </select>
          <button
            type="button"
            disabled={addingExt || !extUrl.trim()}
            onClick={() => void handleAddExternalMedia()}
            className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-black disabled:opacity-50"
          >
            {addingExt ? "جاري الإضافة..." : "إضافة الرابط"}
          </button>
        </div>

        {mediaItems.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-500">
            ارفع صوراً وفيديوهات للمنتج أو الطقم بعد التركيب لدى العميل لتظهر في سابقة الأعمال وصفحة المنتج.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {mediaItems.map((m, idx) => (
              <div
                key={`${m.url}-${idx}`}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 overflow-hidden space-y-2 p-2.5"
              >
                {m.mediaType === "video" ? (
                  <video
                    src={getMediaViewUrl(m.url)}
                    controls
                    className="w-full h-44 object-cover rounded-xl bg-black"
                  />
                ) : (
                  <img
                    src={getMediaViewUrl(m.url)}
                    alt={m.caption || title}
                    className="w-full h-44 object-cover rounded-xl"
                  />
                )}
                <div className="space-y-1.5">
                  <select
                    value={
                      m.targetType === "product" && m.targetId
                        ? `product:${m.targetId}`
                        : m.targetType === "bundle" && m.targetId
                          ? `bundle:${m.targetId}`
                          : "general"
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      let nextType: "general" | "product" | "bundle" = "general";
                      let nextId: number | null = null;
                      let nextLabel: string | null = "صورة / فيديو عام للموقع";
                      if (val.startsWith("product:")) {
                        nextType = "product";
                        nextId = Number(val.split(":")[1]);
                        nextLabel =
                          products.find((p) => p.id === nextId)?.label || "منتج";
                      } else if (val.startsWith("bundle:")) {
                        nextType = "bundle";
                        nextId = Number(val.split(":")[1]);
                        nextLabel =
                          bundles.find((b) => b.id === nextId)?.label || "باكدج";
                      }
                      setMediaItems((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? {
                                ...item,
                                targetType: nextType,
                                targetId: nextId,
                                targetLabel: nextLabel,
                              }
                            : item,
                        ),
                      );
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-[11px] font-bold"
                  >
                    <option value="general">🏢 صورة / فيديو عام للموقع</option>
                    {products.map((p) => (
                      <option key={`p-${p.id}`} value={`product:${p.id}`}>
                        🪑 منتج: {p.label}
                      </option>
                    ))}
                    {bundles.map((b) => (
                      <option key={`b-${b.id}`} value={`bundle:${b.id}`}>
                        🎁 باكدج: {b.label}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={m.caption || ""}
                      onChange={(e) =>
                        setMediaItems((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, caption: e.target.value } : item,
                          ),
                        )
                      }
                      placeholder="وصف قصير (اختياري)"
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setMediaItems((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 text-xs font-bold"
                    >
                      🗑️
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="flex justify-end gap-3">
        <Link
          href="/catalog/portfolio"
          className="px-5 py-3 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs sm:text-sm font-bold"
        >
          إلغاء
        </Link>
        <button
          type="submit"
          disabled={saving || uploading}
          className="px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-black shadow-md disabled:opacity-60"
        >
          {saving ? "جاري الحفظ..." : isEdit ? "💾 حفظ التعديلات" : "✅ نشر في سابقة الأعمال"}
        </button>
      </div>
    </form>
  );
}
