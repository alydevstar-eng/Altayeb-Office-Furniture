"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import {
  API_URL,
  clearStoredAuth,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";

interface WarehouseItem {
  id: number;
  code: string | null;
  name: string;
  address: string | null;
  phone: string | null;
  managerName: string | null;
  notes: string | null;
  isActive?: boolean;
  itemsCount: number;
  totalUnits: number;
  shortageCount: number;
}

export default function ManagementWarehousesPage() {
  const router = useRouter();
  const [warehouses, setWarehouses] = useState<WarehouseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<WarehouseItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function loadWarehouses() {
    const token = getStoredToken();
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/inventory/overview`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error("تعذر تحميل قائمة المخازن");
      const data = await res.json();
      setWarehouses(data.warehouses || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر تحميل المخازن");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (user.roleKey !== "gm") {
      router.replace("/workspace");
      return;
    }
    void loadWarehouses();
  }, [router]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return warehouses;
    return warehouses.filter((w) =>
      [w.name, w.code, w.address, w.managerName, w.phone]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q)),
    );
  }, [warehouses, search]);

  const totalUnits = warehouses.reduce((s, w) => s + Number(w.totalUnits || 0), 0);
  const totalShortages = warehouses.reduce(
    (s, w) => s + Number(w.shortageCount || 0),
    0,
  );

  async function handleConfirmDelete() {
    const token = getStoredToken();
    if (!token || !deleteTarget) return;
    setDeleting(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(
        `${API_URL}/api/inventory/warehouses/${deleteTarget.id}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "فشل حذف المخزن");
      setSuccess(`تم حذف المخزن "${deleteTarget.name}" بنجاح`);
      setDeleteTarget(null);
      await loadWarehouses();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حذف المخزن");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-purple-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-purple-500/15 text-purple-300 border border-purple-500/30">
            <span>🏛️</span>
            <span>الإدارة العليا — حصري للمدير العام (GM)</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            إدارة المخازن والفروع اللوجستية
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            إنشاء وتعديل وحذف المخازن وتعيين مسؤوليها؛ بينما يتولى قسم الإنتاج التحكم في كميات المخزون عبر قسم المخازن.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            href="/inventory"
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/15 transition"
          >
            📦 عرض أرصدة المخزون
          </Link>
          <Link
            href="/management/warehouses/new"
            className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-black shadow-md transition"
          >
            ➕ إضافة مخزن جديد
          </Link>
        </div>
      </section>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />
      <AlertBanner type="success" message={success} onDismiss={() => setSuccess(null)} />

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="text-xs text-slate-400">إجمالي المخازن</div>
          <div className="text-2xl font-black text-purple-600 dark:text-purple-400 mt-1">
            {warehouses.length}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="text-xs text-slate-400">إجمالي القطع بكل المخازن</div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            {totalUnits.toLocaleString()}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="text-xs text-slate-400">أصناف في حالة عجز</div>
          <div className="text-2xl font-black text-red-600 dark:text-red-400 mt-1">
            {totalShortages}
          </div>
        </div>
      </section>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ابحث باسم المخزن أو الكود أو العنوان أو المسؤول..."
          className="w-full sm:max-w-md px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
        />
        <Link
          href="/management"
          className="text-xs font-bold text-slate-500 hover:text-amber-600"
        >
          ← العودة لمركز الإدارة العليا
        </Link>
      </div>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : filtered.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
          لا توجد مخازن مطابقة.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((w) => (
            <div
              key={w.id}
              className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between gap-4 hover:border-purple-400/70 transition"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                      {w.name}
                    </h2>
                    {w.code && (
                      <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                        {w.code}
                      </span>
                    )}
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                    {w.totalUnits} قطعة
                  </span>
                </div>

                {w.address && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    📍 {w.address}
                  </p>
                )}
                {w.managerName && (
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    👤 المسؤول: <strong>{w.managerName}</strong>
                  </p>
                )}
                {w.phone && (
                  <p className="text-xs text-slate-500 dark:text-slate-400" dir="ltr">
                    📞 {w.phone}
                  </p>
                )}
                {w.notes && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                    📝 {w.notes}
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <Link
                  href={`/inventory/warehouses/${w.id}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold hover:bg-slate-800 transition shadow-xs"
                >
                  <span>👁️</span>
                  <span>معاينة الأرصدة</span>
                </Link>
                <div className="flex items-center gap-1.5">
                  <Link
                    href={`/management/warehouses/${w.id}/edit`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 text-amber-700 dark:text-amber-300 text-xs font-bold transition"
                  >
                    <span>✏️</span>
                    <span>تعديل</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(w)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-red-50 dark:bg-red-950/40 hover:bg-red-100 text-red-600 dark:text-red-400 text-xs font-bold transition"
                  >
                    <span>🗑️</span>
                    <span>حذف</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="تأكيد حذف المخزن"
        message={`هل أنت متأكد من حذف المخزن "${deleteTarget?.name}"؟ لن يتم الحذف إذا كان يحتوي على كميات مخزنة.`}
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </main>
  );
}
