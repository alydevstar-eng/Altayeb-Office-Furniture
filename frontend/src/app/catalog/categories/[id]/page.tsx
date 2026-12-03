"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { API_URL, clearStoredAuth, getStoredEmployee, getStoredToken } from "@/lib/api";

interface CategoryDetail {
  category: {
    id: number;
    name: string;
    codePrefix: string;
    description: string | null;
    productsCount: number;
    bundlesCount: number;
    variantsCount: number;
    avgProductPrice: number | null;
    avgBundlePrice: number | null;
  };
  products: {
    id: number;
    productCode: string | null;
    name: string;
    imageUrl: string | null;
    variantsCount: number;
    minPrice: number | null;
    maxPrice: number | null;
    basePrice: number | null;
  }[];
  bundles: {
    id: number;
    bundleCode: string | null;
    name: string;
    imageUrl: string | null;
    variantsCount: number;
    minPrice: number | null;
    maxPrice: number | null;
    bundlePrice: number;
  }[];
}

function CategoryDetailContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<CategoryDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (user.roleKey === "hr") {
      router.replace("/workspace");
      return;
    }

    fetch(`${API_URL}/api/products/categories/${params.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (res.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return null;
        }
        if (!res.ok) throw new Error("تعذر تحميل تحليلات القسم");
        return res.json();
      })
      .then((json) => {
        if (json) setData(json);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "خطأ غير متوقع"))
      .finally(() => setLoading(false));
  }, [params.id, router]);

  if (loading) {
    return (
      <main className="max-w-6xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
        جاري تحميل تحليلات القسم...
      </main>
    );
  }

  if (!data) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-16 space-y-4">
        <AlertBanner type="error" message={error || "القسم غير موجود"} />
        <Link href="/catalog/categories" className="text-sm font-bold text-amber-600">
          ← العودة للأقسام
        </Link>
      </main>
    );
  }

  const { category, products, bundles } = data;

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="px-3 py-1 rounded-xl bg-amber-500 text-slate-950 font-mono font-black text-sm">
              {category.codePrefix}
            </span>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white">
              {category.name}
            </h1>
          </div>
          {category.description && (
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {category.description}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/catalog/categories"
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
          >
            ← إدارة الأقسام
          </Link>
          <Link
            href={`/catalog/categories/${category.id}/edit`}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
          >
            تعديل القسم
          </Link>
          <Link
            href="/catalog/products/new"
            className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold"
          >
            ➕ إضافة منتج
          </Link>
          <Link
            href="/catalog/bundles/new"
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
          >
            ➕ إنشاء طقم
          </Link>
        </div>
      </div>

      {/* Category Analytics KPIs */}
      <section className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">المنتجات</div>
          <div className="text-2xl font-black text-sky-600 dark:text-sky-400 mt-1">
            {category.productsCount}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">متغيرات المنتجات</div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            {category.variantsCount}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">الأطقم والباكدجات</div>
          <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
            {category.bundlesCount}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">متوسط سعر المنتج</div>
          <div className="text-lg font-black text-amber-600 dark:text-amber-400 mt-1">
            {category.avgProductPrice !== null
              ? `${category.avgProductPrice.toLocaleString()} ج.م`
              : "—"}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">متوسط سعر الطقم</div>
          <div className="text-lg font-black text-purple-600 dark:text-purple-400 mt-1">
            {category.avgBundlePrice !== null
              ? `${category.avgBundlePrice.toLocaleString()} ج.م`
              : "—"}
          </div>
        </div>
      </section>

      {/* Products in Category */}
      <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          المنتجات في هذا القسم ({products.length})
        </h2>
        {products.length === 0 ? (
          <p className="text-xs text-slate-400">لا توجد منتجات مسجلة في هذا القسم.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {products.map((p) => (
              <Link
                key={p.id}
                href={`/catalog/products/${p.id}`}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-amber-400/60 flex items-center gap-3 transition"
              >
                <div className="h-14 w-14 rounded-xl bg-slate-200 dark:bg-slate-900 overflow-hidden shrink-0 flex items-center justify-center">
                  {p.imageUrl ? (
                    <img
                      src={p.imageUrl}
                      alt={p.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span>🪑</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-mono text-amber-600 dark:text-amber-400 font-bold">
                    {p.productCode}
                  </div>
                  <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                    {p.name}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {p.variantsCount} متغير •{" "}
                    {p.minPrice !== null
                      ? `${p.minPrice.toLocaleString()} ج.م`
                      : "—"}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Bundles in Category */}
      <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          الأطقم والباكدجات في هذا القسم ({bundles.length})
        </h2>
        {bundles.length === 0 ? (
          <p className="text-xs text-slate-400">لا توجد أطقم مسجلة في هذا القسم.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {bundles.map((b) => (
              <Link
                key={b.id}
                href={`/catalog/bundles/${b.id}`}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-indigo-400/60 flex items-center gap-3 transition"
              >
                <div className="h-14 w-14 rounded-xl bg-slate-200 dark:bg-slate-900 overflow-hidden shrink-0 flex items-center justify-center">
                  {b.imageUrl ? (
                    <img
                      src={b.imageUrl}
                      alt={b.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span>🎁</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-mono text-indigo-600 dark:text-indigo-400 font-bold">
                    {b.bundleCode}
                  </div>
                  <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                    {b.name}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {b.variantsCount} متغير •{" "}
                    {(b.minPrice ?? b.bundlePrice).toLocaleString()} ج.م
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

export default function CategoryDetailPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-5xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <CategoryDetailContent />
    </Suspense>
  );
}
