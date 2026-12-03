"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";

interface CategoryStat {
  id: number;
  name: string;
  codePrefix: string;
  productsCount: number;
  bundlesCount: number;
  variantsCount: number;
}

export default function CatalogHubPage() {
  const router = useRouter();
  const [me, setMe] = useState<Employee | null>(null);
  const [categories, setCategories] = useState<CategoryStat[]>([]);
  const [productsCount, setProductsCount] = useState(0);
  const [variantsCount, setVariantsCount] = useState(0);
  const [bundlesCount, setBundlesCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const canEdit = me?.roleKey === "gm" || me?.roleKey === "production";

  useEffect(() => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (user.roleKey === "hr" || user.roleKey === "marketing" || user.roleKey === "marketing_manager") {
      router.replace("/workspace");
      return;
    }
    setMe(user);

    Promise.all([
      fetch(`${API_URL}/api/products`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      fetch(`${API_URL}/api/products/bundles`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      fetch(`${API_URL}/api/products/categories`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
    ])
      .then(async ([pRes, bRes, cRes]) => {
        if (pRes.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return;
        }
        const prods: { variantsCount: number }[] = pRes.ok ? await pRes.json() : [];
        const buns = bRes.ok ? await bRes.json() : [];
        const cats: CategoryStat[] = cRes.ok ? await cRes.json() : [];
        setProductsCount(prods.length);
        setVariantsCount(
          prods.reduce((s, p) => s + (p.variantsCount || 0), 0),
        );
        setBundlesCount(Array.isArray(buns) ? buns.length : 0);
        setCategories(cats);
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : "تعذر تحميل بيانات الكتالوج"),
      )
      .finally(() => setLoading(false));
  }, [router]);

  const cards = [
    {
      href: "/catalog/products",
      title: "كتالوج المنتجات والمتغيرات",
      description: "عرض المنتجات، الألوان، ألوان الجلد، المقاسات (طول×عرض×ارتفاع) والأسعار",
      icon: "🪑",
      badge: `${productsCount} منتج`,
    },
    {
      href: "/catalog/bundles",
      title: "الباكدجات والأطقم المتكاملة",
      description: "أطقم المكاتب والتوليفات الجاهزة بمتغيراتها ومكوناتها وقيمة التوفير",
      icon: "🎁",
      badge: `${bundlesCount} طقم`,
    },
    ...(canEdit
      ? [
          {
            href: "/catalog/categories",
            title: "الأقسام / الفئات والأكواد الرئيسية",
            description: "إدارة الأقسام وتحديد الكود الرئيسي وتحليلات كل قسم",
            icon: "🗂️",
            badge: `${categories.length} قسم`,
          },
          {
            href: "/catalog/products/new",
            title: "إضافة منتج جديد",
            description: "تسجيل منتج جديد ورفع صورته وبناء متغيراته وأسعاره",
            icon: "➕",
            badge: "إضافة",
          },
          {
            href: "/catalog/bundles/new",
            title: "إنشاء باكدج / طقم جديد",
            description: "تكوين طقم جديد بمتغيراته من المنتجات والمتغيرات الموجودة",
            icon: "✨",
            badge: "إضافة",
          },
        ]
      : []),
  ];

  const maxCatItems = Math.max(
    1,
    ...categories.map((c) => c.productsCount + c.bundlesCount),
  );

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-amber-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800">
        <div className="absolute -top-24 -left-24 h-64 w-64 rounded-full bg-amber-500/15 blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
              <span>📦</span>
              <span>
                {canEdit
                  ? "مركز الإنتاج والكتالوج الرئيسي"
                  : "مركز استعراض الكتالوج للمبيعات"}
              </span>
            </span>
            <h1 className="text-2xl sm:text-3xl font-black">
              إدارة الكتالوج: الأقسام، المنتجات، والباكدجات
            </h1>
            <p className="text-xs sm:text-sm text-slate-300">
              المدخل الرئيسي المنظم لاستعراض وإدارة جميع الأقسام والمنتجات ومتغيراتها والأطقم المجمعة مع التحليلات الفورية.
            </p>
          </div>
          {canEdit && (
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Link
                href="/catalog/products/new"
                className="px-4 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-black transition"
              >
                ➕ منتج جديد
              </Link>
              <Link
                href="/catalog/bundles/new"
                className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/15 transition"
              >
                🎁 طقم جديد
              </Link>
            </div>
          )}
        </div>
      </section>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <>
          {/* Analytics KPIs */}
          <section className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
              <div className="text-xs text-slate-400">إجمالي المنتجات</div>
              <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">
                {productsCount}
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
              <div className="text-xs text-slate-400">متغيرات المنتجات</div>
              <div className="text-2xl font-black text-sky-600 dark:text-sky-400 mt-1">
                {variantsCount}
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
              <div className="text-xs text-slate-400">الباكدجات والأطقم</div>
              <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
                {bundlesCount}
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
              <div className="text-xs text-slate-400">الأقسام الرئيسية</div>
              <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                {categories.length}
              </div>
            </div>
          </section>

          {/* Navigation Cards */}
          <section className="space-y-3">
            <h2 className="text-sm font-bold text-slate-700 dark:text-slate-300">
              التنقل السريع داخل الكتالوج
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {cards.map((c) => (
                <Link
                  key={c.href}
                  href={c.href}
                  className="group p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-amber-400 shadow-xs hover:shadow-md transition flex items-start gap-4"
                >
                  <div className="h-12 w-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-2xl shrink-0 group-hover:scale-105 transition-transform">
                    {c.icon}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-bold text-slate-900 dark:text-white group-hover:text-amber-600 dark:group-hover:text-amber-400 transition">
                        {c.title}
                      </h3>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 shrink-0">
                        {c.badge}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {c.description}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </section>

          {/* Category Distribution */}
          {categories.length > 0 && (
            <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  توزيع المنتجات والأطقم حسب الأقسام
                </h2>
                {canEdit && (
                  <Link
                    href="/catalog/categories"
                    className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline"
                  >
                    إدارة الأقسام ←
                  </Link>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {categories.map((cat) => {
                  const total = cat.productsCount + cat.bundlesCount;
                  const pct = Math.round((total / maxCatItems) * 100);
                  return (
                    <Link
                      key={cat.id}
                      href={`/catalog/categories/${cat.id}`}
                      className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-amber-400/60 space-y-2 transition"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-mono font-black text-[11px]">
                            {cat.codePrefix}
                          </span>
                          <span className="font-bold text-slate-900 dark:text-white">
                            {cat.name}
                          </span>
                        </div>
                        <span className="text-slate-500 dark:text-slate-400">
                          {cat.productsCount} منتج • {cat.variantsCount} متغير •{" "}
                          {cat.bundlesCount} طقم
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-l from-amber-500 to-sky-500"
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}
