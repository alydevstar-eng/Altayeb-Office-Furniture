"use client";

import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { ImageLightbox } from "@/components/ImageLightbox";
import { useTheme } from "@/components/ThemeProvider";
import { API_URL, getMediaViewUrl } from "@/lib/api";
import { normalizeWhatsAppPhone } from "@/lib/export";

interface BundleComponent {
  id: number;
  productName: string;
  productCode: string | null;
  variantSku: string | null;
  color: string | null;
  leatherColor: string | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  imageUrl: string | null;
  quantity: number;
}

interface PublicBundleVariant {
  id: number;
  sku: string | null;
  title: string;
  bundlePrice: number;
  componentsTotalPrice: number;
  savings: number;
  imageUrl: string | null;
  notes: string | null;
  items: BundleComponent[];
}

interface PublicBundlePayload {
  bundle: {
    id: number;
    bundleCode: string | null;
    name: string;
    category: string | null;
    bundlePrice: number;
    componentsTotalPrice: number;
    savings: number;
    imageUrl: string | null;
    notes: string | null;
    qrScanCount: number;
  };
  variants: PublicBundleVariant[];
  company: {
    companyName: string;
    phone: string | null;
  };
  showrooms: {
    id: number;
    name: string;
    address: string;
    phone: string | null;
    secondaryPhone: string | null;
    locationUrl: string | null;
  }[];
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

function PublicBundleContent() {
  const params = useParams<{ token: string }>();
  const searchParams = useSearchParams();
  const initialSku = searchParams.get("v");
  const { theme, toggleTheme } = useTheme();

  const [data, setData] = useState<PublicBundlePayload | null>(null);
  const [selectedVarId, setSelectedVarId] = useState<number | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const visitorId = getOrCreateVisitorId();
    const qs = initialSku ? `?v=${encodeURIComponent(initialSku)}` : "";
    fetch(`${API_URL}/api/public/catalog/bundle/${params.token}${qs}`, {
      headers: { "x-visitor-id": visitorId },
    })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.message || "تعذر تحميل بيانات الطقم");
        setData(json);
        if (Array.isArray(json.variants) && json.variants.length > 0) {
          const matched = initialSku
            ? json.variants.find(
                (v: PublicBundleVariant) =>
                  v.sku?.toLowerCase() === initialSku.toLowerCase(),
              )
            : null;
          setSelectedVarId(matched ? matched.id : json.variants[0].id);
        }
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : "الطقم غير متاح"),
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
        <div className="text-sm font-bold text-slate-500">جاري تحميل تفاصيل الطقم...</div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 text-center space-y-3 shadow-lg">
          <div className="text-4xl">🎁</div>
          <h1 className="text-lg font-black">{error || "الطقم غير موجود"}</h1>
        </div>
      </main>
    );
  }

  const { bundle, variants, company, showrooms } = data;
  const activePrice = activeVariant?.bundlePrice ?? bundle.bundlePrice;
  const activeSavings = activeVariant?.savings ?? bundle.savings;
  const rawImage = activeVariant?.imageUrl || bundle.imageUrl;
  const activeImageUrl = rawImage ? getMediaViewUrl(rawImage) : null;

  const waPhone = normalizeWhatsAppPhone(company.phone || showrooms[0]?.phone);
  const waMessage = encodeURIComponent(
    [
      `أهلاً ${company.companyName} 🌿`,
      `أود الاستفسار / طلب الطقم التالي:`,
      `• الطقم: *${bundle.name}*`,
      activeVariant ? `• الفئة المختارة: *${activeVariant.title}*` : "",
      activeVariant?.sku || bundle.bundleCode
        ? `• الكود: *${activeVariant?.sku || bundle.bundleCode}*`
        : "",
      `• سعر الطقم: *${Number(activePrice).toLocaleString("en-US")} ج.م*`,
    ]
      .filter(Boolean)
      .join("\n"),
  );
  const waUrl = waPhone
    ? `https://wa.me/${waPhone}?text=${waMessage}`
    : `https://wa.me/?text=${waMessage}`;

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-14 transition-colors">
      <header className="sticky top-0 z-30 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/logo.png"
              alt="شركة الطيب للأثاث المكتبي"
              className="h-10 w-10 rounded-xl object-contain bg-white p-0.5 shrink-0"
            />
            <div className="truncate">
              <div className="font-black text-sm sm:text-base truncate">
                {company.companyName}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                تفاصيل الطقم الكامل ومكوناته
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-bold">
              👁️ {bundle.qrScanCount} مسحة
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              className="h-9 w-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-sm"
            >
              {theme === "dark" ? "☀️" : "🌙"}
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 pt-6 space-y-8">
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-8 shadow-sm">
          <div className="lg:col-span-6">
            <div
              onClick={() => activeImageUrl && setLightboxSrc(activeImageUrl)}
              className={`aspect-square rounded-2xl bg-slate-100 dark:bg-slate-800 overflow-hidden flex items-center justify-center border border-slate-200 dark:border-slate-700 ${
                activeImageUrl ? "cursor-zoom-in" : ""
              }`}
            >
              {activeImageUrl ? (
                <img
                  src={activeImageUrl}
                  alt={bundle.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="text-6xl opacity-40">🎁</div>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {bundle.category && (
                  <span className="px-3 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-bold">
                    {bundle.category}
                  </span>
                )}
                {(activeVariant?.sku || bundle.bundleCode) && (
                  <span className="px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 font-mono text-xs font-bold">
                    {activeVariant?.sku || bundle.bundleCode}
                  </span>
                )}
              </div>

              <h1 className="text-2xl sm:text-3xl font-black">{bundle.name}</h1>

              <div className="flex flex-wrap items-baseline gap-3">
                <span className="text-3xl sm:text-4xl font-black text-amber-600 dark:text-amber-400">
                  {Number(activePrice).toLocaleString("en-US")} ج.م
                </span>
                {activeSavings > 0 && (
                  <span className="px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                    وفر {activeSavings.toLocaleString("en-US")} ج.م
                  </span>
                )}
              </div>

              {bundle.notes && (
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-2xl">
                  {bundle.notes}
                </p>
              )}

              {variants.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-black">فئات وخيارات الطقم:</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {variants.map((v) => {
                      const active = activeVariant?.id === v.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setSelectedVarId(v.id)}
                          className={`text-right p-3 rounded-2xl border transition ${
                            active
                              ? "border-amber-500 bg-amber-50/70 dark:bg-amber-950/30 ring-2 ring-amber-500/30"
                              : "border-slate-200 dark:border-slate-800"
                          }`}
                        >
                          <div className="font-black text-xs">{v.title}</div>
                          <div className="text-xs font-black text-amber-600 dark:text-amber-400 mt-0.5">
                            {v.bundlePrice.toLocaleString("en-US")} ج.م
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="py-3.5 px-5 rounded-2xl bg-green-600 hover:bg-green-500 text-white text-sm font-black text-center shadow-md transition"
              >
                💬 اطلب / استفسر عبر واتساب
              </a>
              <a
                href="#showrooms"
                className="py-3.5 px-5 rounded-2xl bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-sm font-black text-center shadow-md transition"
              >
                🏪 زيارة أقرب معرض
              </a>
            </div>
          </div>
        </section>

        {/* Bundle Components */}
        {activeVariant && activeVariant.items.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-lg font-black">
              🧩 مكونات الطقم بالتفصيل ({activeVariant.items.length} أصناف)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {activeVariant.items.map((it) => {
                const cDims = [it.lengthCm, it.widthCm, it.heightCm]
                  .filter((n) => n !== null && n !== undefined)
                  .join("×");
                return (
                  <div
                    key={it.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex items-center gap-3 shadow-xs"
                  >
                    <div className="h-16 w-16 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-hidden shrink-0 flex items-center justify-center">
                      {it.imageUrl ? (
                        <img
                          src={getMediaViewUrl(it.imageUrl)}
                          alt={it.productName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span>🪑</span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="font-black text-xs sm:text-sm truncate">
                        {it.quantity}× {it.productName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-1.5">
                        {it.color && <span>اللون: {it.color}</span>}
                        {it.leatherColor && <span>الجلد: {it.leatherColor}</span>}
                        {cDims && <span>{cDims} سم</span>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Showrooms Section */}
        {showrooms.length > 0 && (
          <section id="showrooms" className="space-y-4">
            <h2 className="text-lg font-black">🏪 فروع ومعارض {company.companyName}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {showrooms.map((sr) => (
                <div
                  key={sr.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2 shadow-xs"
                >
                  <div className="font-black text-sm">{sr.name}</div>
                  <div className="text-xs text-slate-500">📍 {sr.address}</div>
                  {(sr.phone || sr.secondaryPhone) && (
                    <div className="text-xs font-bold">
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
        <ImageLightbox src={lightboxSrc} alt={bundle.name} onClose={() => setLightboxSrc(null)} />
      )}
    </main>
  );
}

export default function PublicBundlePage() {
  return (
    <Suspense fallback={null}>
      <PublicBundleContent />
    </Suspense>
  );
}
