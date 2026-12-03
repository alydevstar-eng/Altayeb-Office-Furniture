"use client";

import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { ImageLightbox } from "@/components/ImageLightbox";
import { useTheme } from "@/components/ThemeProvider";
import { API_URL, getMediaViewUrl } from "@/lib/api";
import { normalizeWhatsAppPhone } from "@/lib/export";

interface PublicVariant {
  id: number;
  sku: string | null;
  color: string | null;
  leatherColor: string | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  price: number;
  imageUrl: string | null;
  notes: string | null;
}

interface PublicShowroom {
  id: number;
  name: string;
  address: string;
  phone: string | null;
  secondaryPhone: string | null;
  locationUrl: string | null;
}

interface PublicProductPayload {
  product: {
    id: number;
    productCode: string | null;
    name: string;
    category: string | null;
    basePrice: number | null;
    imageUrl: string | null;
    notes: string | null;
    qrScanCount: number;
    availabilityLabel: string;
  };
  variants: PublicVariant[];
  company: {
    companyName: string;
    phone: string | null;
    address: string | null;
  };
  showrooms: PublicShowroom[];
}

function getOrCreateVisitorId(): string {
  if (typeof window === "undefined") return "ssr";
  const key = "altayeb_visitor_id";
  let id = localStorage.getItem(key);
  if (!id) {
    id =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `v-${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem(key, id);
  }
  return id;
}

function PublicProductContent() {
  const params = useParams<{ token: string }>();
  const searchParams = useSearchParams();
  const initialSku = searchParams.get("v");
  const { theme, toggleTheme } = useTheme();

  const [data, setData] = useState<PublicProductPayload | null>(null);
  const [selectedVarId, setSelectedVarId] = useState<number | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const visitorId = getOrCreateVisitorId();
    const qs = initialSku ? `?v=${encodeURIComponent(initialSku)}` : "";
    fetch(`${API_URL}/api/public/catalog/product/${params.token}${qs}`, {
      headers: { "x-visitor-id": visitorId },
    })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.message || "تعذر تحميل بيانات المنتج");
        setData(json);
        if (Array.isArray(json.variants) && json.variants.length > 0) {
          const matched = initialSku
            ? json.variants.find(
                (v: PublicVariant) =>
                  v.sku?.toLowerCase() === initialSku.toLowerCase(),
              )
            : null;
          setSelectedVarId(matched ? matched.id : json.variants[0].id);
        }
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : "المنتج غير متاح"),
      )
      .finally(() => setLoading(false));
  }, [initialSku, params.token]);

  const activeVariant = useMemo(() => {
    if (!data || data.variants.length === 0) return null;
    return data.variants.find((v) => v.id === selectedVarId) || data.variants[0];
  }, [data, selectedVarId]);

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
        <div className="text-center space-y-3">
          <img
            src="/logo.png"
            alt="شركة الطيب للأثاث المكتبي"
            className="h-12 w-12 mx-auto rounded-2xl object-contain bg-white p-1 animate-pulse"
          />
          <div className="text-sm font-bold text-slate-500">
            جاري تحميل تفاصيل المنتج...
          </div>
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 text-center space-y-3 shadow-lg">
          <div className="text-4xl">🪑</div>
          <h1 className="text-lg font-black text-slate-900 dark:text-white">
            {error || "المنتج غير موجود"}
          </h1>
          <p className="text-xs text-slate-500">
            تأكد من مسح رمز QR صحيح من معارض أو كتالوج شركة الطيب للأثاث المكتبي.
          </p>
        </div>
      </main>
    );
  }

  const { product, variants, company, showrooms } = data;
  const activePrice = activeVariant?.price ?? product.basePrice ?? 0;
  const rawImage = activeVariant?.imageUrl || product.imageUrl;
  const activeImageUrl = rawImage ? getMediaViewUrl(rawImage) : null;

  const dims = activeVariant
    ? [activeVariant.lengthCm, activeVariant.widthCm, activeVariant.heightCm]
        .filter((n) => n !== null && n !== undefined)
        .join(" × ")
    : "";

  const waPhone = normalizeWhatsAppPhone(company.phone || showrooms[0]?.phone);
  const waMessage = encodeURIComponent(
    [
      `أهلاً ${company.companyName} 🌿`,
      `أود الاستفسار / طلب المنتج التالي:`,
      `• المنتج: *${product.name}*`,
      activeVariant?.sku || product.productCode
        ? `• الكود: *${activeVariant?.sku || product.productCode}*`
        : "",
      activeVariant?.color ? `• اللون: ${activeVariant.color}` : "",
      activeVariant?.leatherColor ? `• الجلد: ${activeVariant.leatherColor}` : "",
      dims ? `• المقاسات: ${dims} سم` : "",
      `• السعر المعروض: *${Number(activePrice).toLocaleString("en-US")} ج.م*`,
    ]
      .filter(Boolean)
      .join("\n"),
  );
  const waUrl = waPhone
    ? `https://wa.me/${waPhone}?text=${waMessage}`
    : `https://wa.me/?text=${waMessage}`;

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-14 transition-colors">
      {/* Top Brand Bar */}
      <header className="sticky top-0 z-30 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/logo.png"
              alt="شركة الطيب للأثاث المكتبي"
              className="h-10 w-10 rounded-xl object-contain bg-white p-0.5 shrink-0 shadow-xs"
            />
            <div className="truncate">
              <div className="font-black text-sm sm:text-base truncate">
                {company.companyName}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                بطاقة المنتج التفاعلية
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-300">
              👁️ {product.qrScanCount} مسحة
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              className="h-9 w-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-sm"
              title={theme === "dark" ? "الوضع النهاري" : "الوضع الليلي"}
            >
              {theme === "dark" ? "☀️" : "🌙"}
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 pt-6 space-y-8">
        {/* Main Product Card */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-8 shadow-sm">
          {/* Image */}
          <div className="lg:col-span-6 space-y-3">
            <div
              onClick={() => activeImageUrl && setLightboxSrc(activeImageUrl)}
              className={`relative aspect-square rounded-2xl bg-slate-100 dark:bg-slate-800 overflow-hidden flex items-center justify-center border border-slate-200 dark:border-slate-700 ${
                activeImageUrl ? "cursor-zoom-in group" : ""
              }`}
            >
              {activeImageUrl ? (
                <img
                  src={activeImageUrl}
                  alt={product.name}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
              ) : (
                <div className="text-6xl opacity-40">🪑</div>
              )}
              <span className="absolute top-3 right-3 px-3 py-1 rounded-full bg-slate-900/80 text-white text-[11px] font-bold backdrop-blur-xs">
                {product.availabilityLabel}
              </span>
            </div>
          </div>

          {/* Details & Variant Switcher */}
          <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {product.category && (
                  <span className="px-3 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-bold">
                    {product.category}
                  </span>
                )}
                {(activeVariant?.sku || product.productCode) && (
                  <span className="px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 font-mono text-xs font-bold text-slate-600 dark:text-slate-300">
                    {activeVariant?.sku || product.productCode}
                  </span>
                )}
              </div>

              <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white leading-snug">
                {product.name}
              </h1>

              <div className="flex items-baseline gap-2">
                <span className="text-3xl sm:text-4xl font-black text-amber-600 dark:text-amber-400">
                  {Number(activePrice).toLocaleString("en-US")}
                </span>
                <span className="text-sm font-bold text-slate-500">جنيه مصري</span>
              </div>

              {product.notes && (
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-2xl">
                  {product.notes}
                </p>
              )}

              {/* Variants Selector */}
              {variants.length > 0 && (
                <div className="space-y-2.5 pt-2">
                  <div className="text-xs font-black text-slate-700 dark:text-slate-200">
                    الألوان والمقاسات المتاحة ({variants.length}):
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {variants.map((v) => {
                      const isActive = activeVariant?.id === v.id;
                      const vDims = [v.lengthCm, v.widthCm, v.heightCm]
                        .filter((n) => n !== null && n !== undefined)
                        .join("×");
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setSelectedVarId(v.id)}
                          className={`text-right p-3 rounded-2xl border transition space-y-1 ${
                            isActive
                              ? "border-amber-500 bg-amber-50/70 dark:bg-amber-950/30 ring-2 ring-amber-500/30"
                              : "border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black">
                              {v.color || v.sku || `خيار #${v.id}`}
                            </span>
                            <span className="text-xs font-black text-amber-600 dark:text-amber-400">
                              {v.price.toLocaleString("en-US")} ج.م
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-2">
                            {v.leatherColor && <span>الجلد: {v.leatherColor}</span>}
                            {vDims && <span>المقاس: {vDims} سم</span>}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Active Variant Specs */}
              {activeVariant && (
                <div className="grid grid-cols-3 gap-2 pt-2 text-center text-xs">
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70">
                    <div className="text-[10px] text-slate-400">اللون</div>
                    <div className="font-bold mt-0.5">{activeVariant.color || "قياسي"}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70">
                    <div className="text-[10px] text-slate-400">الجلد / الخامة</div>
                    <div className="font-bold mt-0.5">
                      {activeVariant.leatherColor || "قياسي"}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70">
                    <div className="text-[10px] text-slate-400">المقاسات (سم)</div>
                    <div className="font-bold mt-0.5">{dims || "قياسي"}</div>
                  </div>
                </div>
              )}
            </div>

            {/* Dual CTA: WhatsApp OR Visit Showroom */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="py-3.5 px-5 rounded-2xl bg-green-600 hover:bg-green-500 text-white text-sm font-black text-center shadow-md transition flex items-center justify-center gap-2"
              >
                <span>💬</span>
                <span>اطلب / استفسر عبر واتساب</span>
              </a>
              <a
                href="#showrooms"
                className="py-3.5 px-5 rounded-2xl bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-sm font-black text-center shadow-md transition flex items-center justify-center gap-2"
              >
                <span>🏪</span>
                <span>زيارة أقرب معرض</span>
              </a>
            </div>
          </div>
        </section>

        {/* Showrooms Section */}
        {showrooms.length > 0 && (
          <section id="showrooms" className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black">🏪 فروع ومعارض {company.companyName}</h2>
              <span className="text-xs text-slate-500">يسعدنا تشريفكم في أي فرع</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {showrooms.map((sr) => (
                <div
                  key={sr.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2.5 shadow-xs"
                >
                  <div className="font-black text-sm">{sr.name}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    📍 {sr.address}
                  </div>
                  {(sr.phone || sr.secondaryPhone) && (
                    <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      📞 {[sr.phone, sr.secondaryPhone].filter(Boolean).join(" / ")}
                    </div>
                  )}
                  {sr.locationUrl && (
                    <a
                      href={sr.locationUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block px-3 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-xs font-bold hover:underline"
                    >
                      🗺️ الموقع على الخريطة ←
                    </a>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {lightboxSrc && (
        <ImageLightbox src={lightboxSrc} alt={product.name} onClose={() => setLightboxSrc(null)} />
      )}
    </main>
  );
}

export default function PublicProductPage() {
  return (
    <Suspense fallback={null}>
      <PublicProductContent />
    </Suspense>
  );
}
