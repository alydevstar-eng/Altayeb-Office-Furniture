"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import {
  API_URL,
  clearStoredAuth,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";

interface CategoryItem {
  id: number;
  name: string;
  codePrefix: string;
  description: string | null;
  productsCount: number;
  bundlesCount: number;
  variantsCount: number;
}

export default function ProductCategoriesPage() {
  const router = useRouter();
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<CategoryItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function loadCategories() {
    const token = getStoredToken();
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/products/categories`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error("تعذر تحميل الأقسام");
      setCategories(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const user = getStoredEmployee();
    if (!user) {
      router.replace("/login");
      return;
    }
    if (user.roleKey !== "gm" && user.roleKey !== "production") {
      router.replace("/catalog/products");
      return;
    }
    void loadCategories();
  }, [router]);

  async function handleConfirmDelete() {
    const token = getStoredToken();
    if (!token || !deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(
        `${API_URL}/api/products/categories/${deleteTarget.id}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || "فشل حذف القسم");
      }
      setDeleteTarget(null);
      await loadCategories();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حذف القسم");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  const filtered = categories.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.codePrefix.toLowerCase().includes(q) ||
      (c.description || "").toLowerCase().includes(q)
    );
  });

  const maxTotal = Math.max(
    1,
    ...categories.map((x) => x.productsCount + x.bundlesCount),
  );

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            إدارة الأقسام / الفئات والأكواد الرئيسية
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            تحليلات الأقسام، الأكواد الرئيسية للمنتجات والباكدجات، وحماية الأقسام المرتبطة بمنتجات أو أطقم من الحذف المباشر
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/catalog/products"
            className="px-4 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
          >
            ← الكتالوج
          </Link>
          <Link
            href="/catalog/categories/new"
            className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs sm:text-sm shadow-sm transition"
          >
            ➕ إضافة قسم جديد
          </Link>
        </div>
      </div>

      {error && (
        <AlertBanner
          type="error"
          message={error}
          onDismiss={() => setError(null)}
        />
      )}

      {/* Analytics Overview */}
      {!loading && categories.length > 0 && (
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-400">إجمالي الأقسام</div>
            <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">
              {categories.length}
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-400">إجمالي المنتجات</div>
            <div className="text-2xl font-black text-sky-600 dark:text-sky-400 mt-1">
              {categories.reduce((s, c) => s + c.productsCount, 0)}
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-400">متغيرات المنتجات</div>
            <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
              {categories.reduce((s, c) => s + c.variantsCount, 0)}
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-400">الباكدجات والأطقم</div>
            <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
              {categories.reduce((s, c) => s + c.bundlesCount, 0)}
            </div>
          </div>
        </section>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="🔍 ابحث باسم القسم أو الكود الرئيسي (DSK, PKG)..."
          className="w-full sm:max-w-md px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm text-slate-900 dark:text-white"
        />
        <span className="text-xs text-slate-500 dark:text-slate-400">
          النتائج: <strong>{filtered.length}</strong>
        </span>
      </div>

      {loading ? (
        <LoadingSkeleton rows={3} />
      ) : filtered.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
          لا توجد أقسام مطابقة للبحث.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((c) => {
            const totalItems = c.productsCount + c.bundlesCount;
            const pct = Math.round((totalItems / maxTotal) * 100);
            const hasDeps = totalItems > 0;
            return (
              <div
                key={c.id}
                className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3 hover:border-amber-400/60 transition"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-lg bg-amber-500 text-slate-950 font-mono font-black text-xs">
                        {c.codePrefix}
                      </span>
                      <Link
                        href={`/catalog/categories/${c.id}`}
                        className="font-extrabold text-base text-slate-900 dark:text-white hover:underline"
                      >
                        {c.name}
                      </Link>
                    </div>
                    {c.description && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {c.description}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <Link
                      href={`/catalog/categories/${c.id}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-bold transition"
                    >
                      <span>👁️</span>
                      <span>معاينة</span>
                    </Link>
                    <Link
                      href={`/catalog/categories/${c.id}/edit`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 text-amber-700 dark:text-amber-300 text-xs font-bold transition"
                    >
                      <span>✏️</span>
                      <span>تعديل</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(c)}
                      title={
                        hasDeps
                          ? "مرتبط بمنتجات أو أطقم — محمي من الحذف المباشر"
                          : "حذف القسم"
                      }
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold transition ${
                        hasDeps
                          ? "bg-slate-100 dark:bg-slate-800 text-slate-400"
                          : "bg-red-50 dark:bg-red-950/40 hover:bg-red-100 text-red-600 dark:text-red-400"
                      }`}
                    >
                      <span>🗑️</span>
                      <span>حذف</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="px-2.5 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 font-bold">
                    {c.productsCount} منتج
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-bold">
                    {c.variantsCount} متغير
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-bold">
                    {c.bundlesCount} طقم
                  </span>
                </div>

                <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-l from-amber-500 to-sky-500"
                    style={{ width: `${Math.max(4, pct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="تأكيد حذف القسم"
        message={
          deleteTarget &&
          (deleteTarget.productsCount > 0 || deleteTarget.bundlesCount > 0)
            ? `تنبيه: القسم "${deleteTarget.name}" مرتبط بـ ${deleteTarget.productsCount} منتج و ${deleteTarget.bundlesCount} طقم. لا يمكن إتمام الحذف قبل نقلها أو حذفها أولاً.`
            : `هل أنت متأكد من حذف القسم "${deleteTarget?.name}" (${deleteTarget?.codePrefix})؟`
        }
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </main>
  );
}
