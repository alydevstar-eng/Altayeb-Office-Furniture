"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { ViewToggle, type ViewMode } from "@/components/ViewToggle";
import {
  API_URL,
  clearStoredAuth,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";

interface Showroom {
  id: number;
  name: string;
  address: string;
  phone: string | null;
  secondaryPhone: string | null;
  locationUrl: string | null;
  notes: string | null;
  employeesCount: number;
  documentsCount: number;
}

export default function ShowroomsPage() {
  const router = useRouter();
  const [showrooms, setShowrooms] = useState<Showroom[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Showroom | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("grid");

  async function loadShowrooms() {
    const token = getStoredToken();
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/org/showrooms`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error("تعذر تحميل قائمة المعارض");
      setShowrooms(await res.json());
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
    if (user.roleKey !== "gm") {
      router.replace("/workspace");
      return;
    }
    void loadShowrooms();
  }, [router]);

  async function handleConfirmDelete() {
    const token = getStoredToken();
    if (!token || !deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/org/showrooms/${deleteTarget.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "فشل حذف المعرض");
      setDeleteTarget(null);
      await loadShowrooms();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حذف المعرض");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  const filtered = showrooms.filter((s) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      s.address.toLowerCase().includes(q) ||
      (s.phone || "").toLowerCase().includes(q)
    );
  });

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            إدارة المعارض والفروع
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            عرض وتفاصيل المعارض، العناوين، أرقام التواصل، اللوكيشن، وعقود الإيجار/الملكية
          </p>
        </div>
        <Link
          href="/management/showrooms/new"
          className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm shadow-sm transition"
        >
          ➕ إضافة معرض جديد
        </Link>
      </div>

      {error && <AlertBanner type="error" message={error} />}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="🔍 ابحث باسم المعرض أو العنوان أو رقم الهاتف..."
          className="w-full sm:max-w-md px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm text-slate-900 dark:text-white"
        />
        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            إجمالي المعارض: <strong>{showrooms.length}</strong>
          </span>
          <ViewToggle value={viewMode} onChange={setViewMode} />
        </div>
      </div>

      {loading ? (
        <LoadingSkeleton rows={3} />
      ) : filtered.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
          لا توجد معارض مطابقة للبحث.
        </div>
      ) : viewMode === "table" ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
          <table className="w-full text-xs sm:text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3 text-right font-bold">المعرض</th>
                <th className="px-4 py-3 text-right font-bold">العنوان</th>
                <th className="px-4 py-3 text-right font-bold">الهاتف</th>
                <th className="px-4 py-3 text-right font-bold">الموظفون</th>
                <th className="px-4 py-3 text-right font-bold">المستندات</th>
                <th className="px-4 py-3 text-right font-bold">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
                  <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">🏢 {s.name}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">📍 {s.address}</td>
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400 font-mono">{s.phone || "—"}</td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">{s.employeesCount} موظف</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300">{s.documentsCount} عقود</span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <Link href={`/management/showrooms/${s.id}`} className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-bold">معاينة</Link>
                      <Link href={`/management/showrooms/${s.id}/edit`} className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-[11px] font-bold">تعديل</Link>
                      <button onClick={() => setDeleteTarget(s)} className="px-2 py-1 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-[11px] font-bold">حذف</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : viewMode === "list" ? (
        <div className="space-y-2">
          {filtered.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-amber-400/50 transition">
              <div className="min-w-0">
                <p className="font-bold text-sm text-slate-900 dark:text-white">🏢 {s.name}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  📍 {s.address} • 📞 {s.phone || "غير مسجل"} • {s.employeesCount} موظف
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Link href={`/management/showrooms/${s.id}`} className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-bold">معاينة</Link>
                <Link href={`/management/showrooms/${s.id}/edit`} className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-[11px] font-bold">تعديل</Link>
                <button onClick={() => setDeleteTarget(s)} className="px-2 py-1 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-[11px] font-bold">حذف</button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((s) => (
            <div
              key={s.id}
              className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between gap-4 hover:border-amber-400/60 transition"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                      🏢 {s.name}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      📍 {s.address}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                      {s.employeesCount} موظف
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300">
                      {s.documentsCount} عقود/مستندات
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 text-xs text-slate-600 dark:text-slate-300">
                  <span>📞 {s.phone || "غير مسجل"}</span>
                  {s.secondaryPhone && <span>📱 {s.secondaryPhone}</span>}
                  {s.locationUrl && (
                    <a
                      href={s.locationUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-600 dark:text-emerald-400 font-bold hover:underline"
                    >
                      🗺️ فتح اللوكيشن ↗
                    </a>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <Link
                  href={`/management/showrooms/${s.id}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-bold transition shadow-xs"
                >
                  <span>👁️</span>
                  <span>معاينة التفاصيل</span>
                </Link>
                <div className="flex items-center gap-1.5">
                  <Link
                    href={`/management/showrooms/${s.id}/edit`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 text-amber-700 dark:text-amber-300 text-xs font-bold transition"
                  >
                    <span>✏️</span>
                    <span>تعديل</span>
                  </Link>
                  <button
                    onClick={() => setDeleteTarget(s)}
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
        title="تأكيد حذف المعرض"
        message={`هل أنت متأكد من حذف "${deleteTarget?.name}"؟`}
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </main>
  );
}
