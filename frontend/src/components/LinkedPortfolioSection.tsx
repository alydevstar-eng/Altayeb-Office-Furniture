"use client";

import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { FileDropzone } from "@/components/FileDropzone";
import { ImageLightbox } from "@/components/ImageLightbox";
import { API_URL, getMediaViewUrl, getStoredToken } from "@/lib/api";

export interface LinkedVariantMedia {
  id: number;
  label: string;
  sku?: string | null;
  price?: number | null;
  imageUrl?: string | null;
}

interface PortfolioItem {
  id: number;
  title: string;
  description: string | null;
  clientName: string | null;
  location: string | null;
  projectDate: string | null;
  invoiceId: number | null;
  invoiceNumber: string | null;
  deliveryStatus: string | null;
  deliveryDate: string | null;
  mediaItems: Array<{
    url: string;
    mediaType: "image" | "video";
    caption?: string | null;
    targetType?: "general" | "product" | "bundle";
    targetId?: number | null;
    targetLabel?: string | null;
  }>;
}

interface UnifiedMediaCard {
  url: string;
  mediaType: "image" | "video";
  sourceKind: "main" | "variant" | "portfolio";
  badge: string;
  badgeCls: string;
  title: string;
  subtitle: string;
  projectId?: number;
  invoiceId?: number | null;
  invoiceNumber?: string | null;
}

export function LinkedPortfolioSection({
  productId,
  bundleId,
  entityName,
  mainImageUrl,
  variants = [],
  onMediaUpdated,
}: {
  productId?: number;
  bundleId?: number;
  entityName?: string;
  mainImageUrl?: string | null;
  variants?: LinkedVariantMedia[];
  onMediaUpdated?: () => void;
}) {
  const [items, setItems] = useState<PortfolioItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"gallery" | "projects">("gallery");
  const [mediaFilter, setMediaFilter] = useState<
    "all" | "catalog" | "portfolio_img" | "video"
  >("all");
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [videoModal, setVideoModal] = useState<{ url: string; title: string } | null>(
    null,
  );
  const [overrideMainImg, setOverrideMainImg] = useState<string | null>(null);

  // Quick Add Media Modal
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [qFile, setQFile] = useState<File | null>(null);
  const [qExtUrl, setQExtUrl] = useState("");
  const [qCaption, setQCaption] = useState("");
  const [qTarget, setQTarget] = useState<"portfolio" | "main" | "variant">("portfolio");
  const [qVariantId, setQVariantId] = useState("");
  const [qSaving, setQSaving] = useState(false);
  const [qErr, setQErr] = useState<string | null>(null);

  const loadPortfolio = useCallback(async () => {
    const token = getStoredToken();
    if (!token) return;
    const qs = new URLSearchParams();
    if (productId) qs.set("productId", String(productId));
    if (bundleId) qs.set("bundleId", String(bundleId));
    try {
      const r = await fetch(`${API_URL}/api/portfolio?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (r.ok) {
        const d = await r.json();
        setItems(Array.isArray(d) ? d : []);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [productId, bundleId]);

  useEffect(() => {
    void loadPortfolio();
  }, [loadPortfolio]);

  async function handleQuickMediaSubmit(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    if (!qFile && !qExtUrl.trim()) {
      setQErr("يرجى رفع ملف أو لصق رابط خارجي");
      return;
    }
    setQSaving(true);
    setQErr(null);
    try {
      let url = "";
      let publicId = "";
      let mediaType: "image" | "video" = "image";

      if (qFile) {
        const fd = new FormData();
        fd.append("file", qFile);
        const upRes = await fetch(`${API_URL}/api/media/upload`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: fd,
        });
        if (!upRes.ok) throw new Error("فشل رفع الملف");
        const up = await upRes.json();
        url = up.url;
        publicId = up.public_id || "";
        mediaType = qFile.type.startsWith("video/") ? "video" : "image";
      } else {
        const extRes = await fetch(`${API_URL}/api/media/external`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ url: qExtUrl.trim() }),
        });
        const ext = await extRes.json().catch(() => ({}));
        if (!extRes.ok) throw new Error(ext.message || "الرابط غير صالح");
        url = ext.url;
        publicId = ext.public_id || "";
        mediaType = ext.resource_type === "video" ? "video" : "image";
      }

      if (qTarget === "main") {
        if (productId) {
          await fetch(`${API_URL}/api/products/${productId}`, {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ imageUrl: url, imagePublicId: publicId }),
          });
        } else if (bundleId) {
          await fetch(`${API_URL}/api/products/bundles/${bundleId}`, {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ imageUrl: url, imagePublicId: publicId }),
          });
        }
        setOverrideMainImg(url);
      } else if (qTarget === "variant" && qVariantId && productId) {
        await fetch(`${API_URL}/api/products/${productId}/variants/${qVariantId}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ imageUrl: url, imagePublicId: publicId }),
        });
      } else {
        await fetch(`${API_URL}/api/portfolio`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            title: qCaption.trim() || `معرض ${entityName || (productId ? "المنتج" : "الطقم")}`,
            productId: productId || null,
            bundleId: bundleId || null,
            mediaItems: [
              {
                url,
                publicId: publicId || null,
                mediaType,
                caption: qCaption.trim() || null,
                targetType: productId ? "product" : bundleId ? "bundle" : "general",
                targetId: productId || bundleId || null,
              },
            ],
          }),
        });
      }

      setShowQuickAdd(false);
      setQFile(null);
      setQExtUrl("");
      setQCaption("");
      await loadPortfolio();
      onMediaUpdated?.();
    } catch (err) {
      setQErr(err instanceof Error ? err.message : "حدث خطأ أثناء الحفظ");
    } finally {
      setQSaving(false);
    }
  }

  const addHref = productId
    ? `/catalog/portfolio/new?productId=${productId}`
    : bundleId
      ? `/catalog/portfolio/new?bundleId=${bundleId}`
      : "/catalog/portfolio/new";

  const unifiedMedia: UnifiedMediaCard[] = [];
  const effectiveMain = overrideMainImg || mainImageUrl;

  if (effectiveMain) {
    unifiedMedia.push({
      url: effectiveMain,
      mediaType: "image",
      sourceKind: "main",
      badge: "🏷️ الصورة الرئيسية",
      badgeCls: "bg-amber-500 text-slate-950",
      title: entityName || (productId ? "صورة المنتج الرئيسية" : "صورة الطقم الرئيسية"),
      subtitle: "صورة الكتالوج الأساسية",
    });
  }

  for (const v of variants) {
    if (!v.imageUrl) continue;
    unifiedMedia.push({
      url: v.imageUrl,
      mediaType: "image",
      sourceKind: "variant",
      badge: "🎨 متغير",
      badgeCls: "bg-sky-600 text-white",
      title: v.label,
      subtitle: [v.sku, v.price ? `${Number(v.price).toLocaleString()} ج.م` : null]
        .filter(Boolean)
        .join(" • "),
    });
  }

  for (const pf of items) {
    for (const m of pf.mediaItems || []) {
      unifiedMedia.push({
        url: m.url,
        mediaType: m.mediaType,
        sourceKind: "portfolio",
        badge: m.mediaType === "video" ? "🎬 فيديو واقعي" : "📸 أرض الواقع",
        badgeCls:
          m.mediaType === "video"
            ? "bg-purple-600 text-white"
            : "bg-emerald-600 text-white",
        title: m.caption || pf.title,
        subtitle: pf.clientName || pf.location || "سابقة أعمال",
        projectId: pf.id,
        invoiceId: pf.invoiceId,
        invoiceNumber: pf.invoiceNumber,
      });
    }
  }

  const filteredMedia = unifiedMedia.filter((m) => {
    if (mediaFilter === "catalog") {
      return m.sourceKind === "main" || m.sourceKind === "variant";
    }
    if (mediaFilter === "portfolio_img") {
      return m.sourceKind === "portfolio" && m.mediaType === "image";
    }
    if (mediaFilter === "video") {
      return m.mediaType === "video";
    }
    return true;
  });

  const catalogCount = unifiedMedia.filter(
    (m) => m.sourceKind === "main" || m.sourceKind === "variant",
  ).length;
  const portfolioImgCount = unifiedMedia.filter(
    (m) => m.sourceKind === "portfolio" && m.mediaType === "image",
  ).length;
  const videoCount = unifiedMedia.filter((m) => m.mediaType === "video").length;

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 space-y-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
            📸 مكتبة الصور والفيديوهات وسابقة الأعمال
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            تجمع الصورة الرئيسية وصور المتغيرات وصور وفيديوهات التنفيذ الواقعي لدى العملاء.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("gallery")}
            className={`px-3.5 py-2 rounded-xl text-xs font-black transition ${
              activeTab === "gallery"
                ? "bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
            }`}
          >
            🖼️ مكتبة الوسائط ({unifiedMedia.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("projects")}
            className={`px-3.5 py-2 rounded-xl text-xs font-black transition ${
              activeTab === "projects"
                ? "bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
            }`}
          >
            🏢 سابقة الأعمال ({items.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setQErr(null);
              setShowQuickAdd(true);
            }}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-xs"
          >
            ➕ إضافة صورة / فيديو سريع
          </button>
          <Link
            href={addHref}
            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
          >
            + مشروع سابقة أعمال
          </Link>
        </div>
      </div>

      {activeTab === "gallery" ? (
        unifiedMedia.length === 0 && !loading ? (
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
            <div className="text-3xl">🖼️</div>
            <p className="text-xs text-slate-500">
              لا توجد صور أو فيديوهات مضافة بعد.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {[
                { key: "all" as const, label: `الكل (${unifiedMedia.length})` },
                { key: "catalog" as const, label: `🏷️ الرئيسية والمتغيرات (${catalogCount})` },
                { key: "portfolio_img" as const, label: `📸 صور أرض الواقع (${portfolioImgCount})` },
                { key: "video" as const, label: `🎬 فيديوهات (${videoCount})` },
              ].map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setMediaFilter(f.key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                    mediaFilter === f.key
                      ? "bg-indigo-600 text-white shadow-xs"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {filteredMedia.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                لا توجد وسائط مطابقة لهذا التصنيف.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {filteredMedia.map((m, idx) => (
                  <div
                    key={`${m.url}-${idx}`}
                    className="group rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 overflow-hidden flex flex-col justify-between shadow-2xs"
                  >
                    <div className="relative">
                      {m.mediaType === "video" ? (
                        <button
                          type="button"
                          onClick={() =>
                            setVideoModal({
                              url: getMediaViewUrl(m.url),
                              title: m.title,
                            })
                          }
                          className="relative h-44 w-full bg-black flex items-center justify-center overflow-hidden"
                        >
                          <video
                            src={getMediaViewUrl(m.url)}
                            className="w-full h-full object-cover opacity-80 group-hover:opacity-100 transition"
                          />
                          <span className="absolute inset-0 flex items-center justify-center">
                            <span className="h-11 w-11 rounded-full bg-white/90 text-slate-900 flex items-center justify-center text-lg shadow-lg">
                              ▶
                            </span>
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setLightboxSrc(getMediaViewUrl(m.url))}
                          className="relative h-44 w-full overflow-hidden block"
                        >
                          <img
                            src={getMediaViewUrl(m.url)}
                            alt={m.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                          />
                        </button>
                      )}
                      <span
                        className={`absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full text-[10px] font-black shadow ${m.badgeCls}`}
                      >
                        {m.badge}
                      </span>
                    </div>

                    <div className="p-3 space-y-1 text-[11px]">
                      <div className="font-black text-slate-800 dark:text-slate-100 truncate">
                        {m.title}
                      </div>
                      <div className="flex items-center justify-between gap-1 text-slate-500">
                        <span className="truncate">{m.subtitle || "—"}</span>
                        {m.projectId && (
                          <Link
                            href={`/catalog/portfolio/${m.projectId}`}
                            className="text-indigo-600 dark:text-indigo-400 font-bold shrink-0 hover:underline"
                          >
                            المشروع ↗
                          </Link>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      ) : loading ? (
        <p className="text-xs text-slate-400">جاري تحميل سابقة الأعمال...</p>
      ) : items.length === 0 ? (
        <div className="rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
          <div className="text-3xl">🏢</div>
          <p className="text-xs text-slate-500">
            لا توجد مشاريع سابقة أعمال مرتبطة بهذا {productId ? "المنتج" : "الطقم"} حتى الآن.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((pf) => {
            const first = pf.mediaItems?.[0];
            return (
              <div
                key={pf.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 overflow-hidden flex flex-col justify-between"
              >
                {first &&
                  (first.mediaType === "video" ? (
                    <video
                      src={getMediaViewUrl(first.url)}
                      controls
                      className="w-full h-44 object-cover bg-black"
                    />
                  ) : (
                    <img
                      src={getMediaViewUrl(first.url)}
                      alt={pf.title}
                      className="w-full h-44 object-cover cursor-pointer"
                      onClick={() => setLightboxSrc(getMediaViewUrl(first.url))}
                    />
                  ))}
                <div className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-black text-slate-900 dark:text-white">
                      {pf.title}
                    </h3>
                    <span className="text-[11px] font-bold text-slate-500 shrink-0">
                      {pf.mediaItems.length} ملف
                    </span>
                  </div>
                  {pf.description && (
                    <p className="text-xs text-slate-500 line-clamp-2">{pf.description}</p>
                  )}
                  <div className="text-xs text-slate-500 space-y-0.5">
                    {pf.clientName && <div>🏢 العميل: {pf.clientName}</div>}
                    {pf.location && <div>📍 الموقع: {pf.location}</div>}
                    {pf.deliveryStatus && (
                      <div>
                        🚚 التسليم: {pf.deliveryStatus}
                        {pf.deliveryDate ? ` (${pf.deliveryDate})` : ""}
                      </div>
                    )}
                  </div>
                  <div className="pt-2 flex flex-wrap items-center gap-2">
                    <Link
                      href={`/catalog/portfolio/${pf.id}`}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-bold"
                    >
                      عرض المشروع ↗
                    </Link>
                    {pf.invoiceId && (
                      <Link
                        href={`/crm/invoices/${pf.invoiceId}`}
                        className="px-3 py-1.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-bold"
                      >
                        🧾 فاتورة {pf.invoiceNumber}
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Quick Add Media Modal */}
      {showQuickAdd && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleQuickMediaSubmit}
            className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-base font-black">➕ إضافة صورة أو فيديو سريع</h3>
              <button
                type="button"
                onClick={() => setShowQuickAdd(false)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold"
              >
                ✕
              </button>
            </div>

            {qErr && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 text-xs font-bold">
                ⚠️ {qErr}
              </div>
            )}

            <FileDropzone
              label="الملف أو الرابط الخارجي"
              hint="صور أو فيديوهات"
              accept="image/*,video/*"
              file={qFile}
              onFileChange={setQFile}
              externalUrl={qExtUrl}
              onExternalUrlChange={setQExtUrl}
            />

            <div>
              <label className="block text-xs font-bold mb-1.5">
                هذا الملف خاص بـ إيه؟
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setQTarget("portfolio")}
                  className={`p-2.5 rounded-xl border text-xs font-bold transition ${
                    qTarget === "portfolio"
                      ? "bg-emerald-600 text-white border-emerald-600"
                      : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                  }`}
                >
                  📸 سابقة الأعمال
                </button>
                <button
                  type="button"
                  onClick={() => setQTarget("main")}
                  className={`p-2.5 rounded-xl border text-xs font-bold transition ${
                    qTarget === "main"
                      ? "bg-amber-500 text-slate-950 border-amber-500"
                      : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                  }`}
                >
                  🏷️ الصورة الرئيسية
                </button>
                {productId && variants.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setQTarget("variant")}
                    className={`p-2.5 rounded-xl border text-xs font-bold transition ${
                      qTarget === "variant"
                        ? "bg-sky-600 text-white border-sky-600"
                        : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                    }`}
                  >
                    🎨 متغير محدد
                  </button>
                )}
              </div>
            </div>

            {qTarget === "variant" && productId && variants.length > 0 && (
              <div>
                <label className="block text-xs font-bold mb-1">اختر المتغير *</label>
                <select
                  required
                  value={qVariantId}
                  onChange={(e) => setQVariantId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-bold"
                >
                  <option value="">-- اختر المتغير --</option>
                  {variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} {v.sku ? `(${v.sku})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold mb-1">وصف قصير (اختياري)</label>
              <input
                type="text"
                value={qCaption}
                onChange={(e) => setQCaption(e.target.value)}
                placeholder="مثال: تصوير من معرض الشركة / لدى العميل..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowQuickAdd(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={qSaving}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black disabled:opacity-60"
              >
                {qSaving ? "جاري الحفظ..." : "💾 حفظ وإضافة للمكتبة"}
              </button>
            </div>
          </form>
        </div>
      )}

      <ImageLightbox
        src={lightboxSrc}
        alt="معاينة الصورة"
        onClose={() => setLightboxSrc(null)}
      />

      {videoModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setVideoModal(null)}
        >
          <div
            className="w-full max-w-3xl rounded-3xl bg-slate-950 border border-slate-800 overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3 border-b border-slate-800 text-white">
              <span className="text-sm font-black">{videoModal.title}</span>
              <button
                type="button"
                onClick={() => setVideoModal(null)}
                className="px-3 py-1 rounded-lg bg-slate-800 text-xs font-bold"
              >
                إغلاق ✕
              </button>
            </div>
            <video src={videoModal.url} controls autoPlay className="w-full max-h-[75vh] bg-black" />
          </div>
        </div>
      )}
    </section>
  );
}
