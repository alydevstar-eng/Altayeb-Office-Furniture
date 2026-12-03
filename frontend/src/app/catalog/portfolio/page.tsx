"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { API_URL, clearStoredAuth, getMediaViewUrl, getStoredToken } from "@/lib/api";

interface PortfolioItem {
  id: number;
  title: string;
  description: string | null;
  clientName: string | null;
  location: string | null;
  projectDate: string | null;
  productId: number | null;
  productName: string | null;
  bundleId: number | null;
  bundleName: string | null;
  invoiceId: number | null;
  invoiceNumber: string | null;
  deliveryStatus: string | null;
  mediaItems: Array<{ url: string; mediaType: "image" | "video" }>;
  isFeatured: boolean;
}

export default function PortfolioGalleryPage() {
  const router = useRouter();
  const [items, setItems] = useState<PortfolioItem[]>([]);
  const [search, setSearch] = useState("");
  const [featuredOnly, setFeaturedOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set("q", search.trim());
      if (featuredOnly) qs.set("featured", "true");
      const res = await fetch(`${API_URL}/api/portfolio?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error("تعذر تحميل سابقة الأعمال");
      setItems(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [featuredOnly, router, search]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
            📸 معرض التنفيذ الواقعي للمبيعات والعملاء
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">سابقة الأعمال (Portfolio)</h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
            صور وفيديوهات حقيقية للمنتجات والأطقم بعد التوريد والتركيب، مربوطة مباشرة بصفحات المنتجات والباكدجات والفواتير والتسليم.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href="/catalog"
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/15"
          >
            ← الكتالوج
          </Link>
          <Link
            href="/catalog/portfolio/new"
            className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black shadow-md"
          >
            ➕ إضافة سابقة أعمال
          </Link>
        </div>
      </section>

      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}

      <div className="flex flex-wrap items-center gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="🔍 ابحث باسم المشروع، العميل، الموقع، المنتج أو الباكدج..."
          className="flex-1 min-w-[240px] sm:max-w-md px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm"
        />
        <button
          type="button"
          onClick={() => setFeaturedOnly((v) => !v)}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold border transition ${
            featuredOnly
              ? "bg-amber-500 text-slate-950 border-amber-500"
              : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800"
          }`}
        >
          ⭐ المشاريع المميزة فقط
        </button>
      </div>

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : items.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-12 text-center space-y-3">
          <div className="text-4xl">📸</div>
          <h3 className="text-lg font-black">لا توجد مشاريع في سابقة الأعمال بعد</h3>
          <Link
            href="/catalog/portfolio/new"
            className="inline-block px-5 py-2.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-black"
          >
            ➕ إضافة أول مشروع
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {items.map((pf) => {
            const first = pf.mediaItems?.[0];
            return (
              <div
                key={pf.id}
                className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs flex flex-col justify-between"
              >
                <div>
                  <div className="relative h-52 bg-slate-100 dark:bg-slate-950">
                    {first ? (
                      first.mediaType === "video" ? (
                        <video
                          src={getMediaViewUrl(first.url)}
                          controls
                          className="w-full h-full object-cover bg-black"
                        />
                      ) : (
                        <img
                          src={getMediaViewUrl(first.url)}
                          alt={pf.title}
                          className="w-full h-full object-cover"
                        />
                      )
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-3xl text-slate-400">
                        📸
                      </div>
                    )}
                    {pf.isFeatured && (
                      <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-amber-500 text-slate-950 text-[10px] font-black shadow">
                        ⭐ مميز
                      </span>
                    )}
                    <span className="absolute bottom-3 left-3 px-2.5 py-1 rounded-full bg-black/70 text-white text-[10px] font-bold">
                      {pf.mediaItems.length} ملف
                    </span>
                  </div>

                  <div className="p-5 space-y-2.5">
                    <h2 className="text-base font-black text-slate-900 dark:text-white">
                      {pf.title}
                    </h2>
                    {pf.description && (
                      <p className="text-xs text-slate-500 line-clamp-2">{pf.description}</p>
                    )}

                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      {pf.clientName && (
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold">
                          🏢 {pf.clientName}
                        </span>
                      )}
                      {pf.productName && (
                        <Link
                          href={`/catalog/products/${pf.productId}`}
                          className="px-2 py-0.5 rounded-lg bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 font-bold"
                        >
                          🪑 {pf.productName}
                        </Link>
                      )}
                      {pf.bundleName && (
                        <Link
                          href={`/catalog/bundles/${pf.bundleId}`}
                          className="px-2 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-bold"
                        >
                          🎁 {pf.bundleName}
                        </Link>
                      )}
                      {pf.invoiceNumber && (
                        <Link
                          href={`/crm/invoices/${pf.invoiceId}`}
                          className="px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 font-bold"
                        >
                          🧾 {pf.invoiceNumber}
                        </Link>
                      )}
                    </div>
                  </div>
                </div>

                <div className="px-5 pb-4 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <Link
                    href={`/catalog/portfolio/${pf.id}`}
                    className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold"
                  >
                    عرض التفاصيل ↗
                  </Link>
                  <Link
                    href={`/catalog/portfolio/${pf.id}/edit`}
                    className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-xs font-bold"
                  >
                    ✏️ تعديل
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
