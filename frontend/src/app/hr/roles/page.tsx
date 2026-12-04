"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { PrintHeader } from "@/components/PrintHeader";
import { ViewToggle, type ViewMode } from "@/components/ViewToggle";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  getStoredToken,
  type JobRole,
} from "@/lib/api";
import {
  ALL_PERMISSION_KEYS,
  countActivePermissions,
  PERMISSION_GROUPS,
  ROLE_BADGES,
} from "@/lib/rolePermissions";

function salaryRangeLabel(role: JobRole): string {
  const min = role.guideSalaryMin;
  const max = role.guideSalaryMax;
  const fmt = (value: number) =>
    Number(value || 0).toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (min == null && max == null) return "غير محدد";
  if (min != null && max != null) return `${fmt(min)} - ${fmt(max)} ج.م`;
  if (min != null) return `من ${fmt(min)} ج.م`;
  return `حتى ${fmt(max ?? 0)} ج.م`;
}

export default function RolesManagementPage() {
  const router = useRouter();
  const [roles, setRoles] = useState<JobRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<JobRole | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("grid");

  const load = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const meRes = await fetch(`${API_URL}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (meRes.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      const me: Employee = await meRes.json();
      if (me.roleKey !== "gm") {
        router.replace("/workspace");
        return;
      }

      const res = await fetch(`${API_URL}/api/org/roles`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("تعذر تحميل الرتب الوظيفية");
      setRoles(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ في الاتصال");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredRoles = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return roles;
    return roles.filter(
      (r) =>
        r.label.toLowerCase().includes(q) ||
        r.roleKey.toLowerCase().includes(q),
    );
  }, [roles, search]);

  const totalEmployees = roles.reduce(
    (sum, r) => sum + Number(r.employeesCount || 0),
    0,
  );

  async function handleConfirmDelete() {
    const token = getStoredToken();
    if (!token || !deleteTarget) return;
    setDeleting(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`${API_URL}/api/org/roles/${deleteTarget.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "تعذر حذف الرتبة");
      setSuccess(`تم حذف الرتبة "${deleteTarget.label}" بنجاح`);
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر حذف الرتبة");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <PrintHeader title="مصفوفة الرتب الوظيفية والصلاحيات" />
      <section className="no-print relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-purple-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-purple-500/15 text-purple-300 border border-purple-500/30">
            <span>🛡️</span>
            <span>صلاحيات المدير العام فقط (GM)</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            مصفوفة الرتب الوظيفية والصلاحيات التفصيلية
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            إضافة وحذف الرتب المخصصة، ومعاينة وتعديل صلاحيات كل رتبة عبر مصفوفة الصلاحيات الكاملة.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
          <Link
            href="/hr/roles/new"
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-black transition"
          >
            ➕ إضافة رتبة جديدة
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold transition"
          >
            🖨️ طباعة
          </button>
          <Link
            href="/hr"
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/15 transition"
          >
            ← مركز الموارد البشرية
          </Link>
        </div>
      </section>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />
      <AlertBanner
        type="success"
        message={success}
        onDismiss={() => setSuccess(null)}
      />

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <>
          <section className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
              <div className="text-xs text-slate-400">إجمالي الرتب الوظيفية</div>
              <div className="text-2xl font-black text-purple-600 dark:text-purple-400 mt-1">
                {roles.length}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
              <div className="text-xs text-slate-400">إجمالي الموظفين المعينين</div>
              <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">
                {totalEmployees}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
              <div className="text-xs text-slate-400">الصلاحيات التفصيلية</div>
              <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                {ALL_PERMISSION_KEYS.length} صلاحية
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
              <div className="text-xs text-slate-400">رتب بنطاق راتب إرشادي</div>
              <div className="text-2xl font-black text-sky-600 dark:text-sky-400 mt-1">
                {
                  roles.filter(
                    (r) => r.guideSalaryMin != null || r.guideSalaryMax != null,
                  ).length
                }
              </div>
            </div>
          </section>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث باسم الرتبة أو الكود (roleKey)..."
              className="w-full sm:max-w-md px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
            />
            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-500">
                عرض <strong>{filteredRoles.length}</strong> من {roles.length} رتبة
              </span>
              <ViewToggle value={viewMode} onChange={setViewMode} />
            </div>
          </div>

          {viewMode === "table" ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
              <table className="w-full text-xs sm:text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-3 text-right font-bold">الرتبة</th>
                    <th className="px-4 py-3 text-right font-bold">الكود</th>
                    <th className="px-4 py-3 text-right font-bold">الموظفون</th>
                    <th className="px-4 py-3 text-right font-bold">نطاق الراتب الإرشادي</th>
                    <th className="px-4 py-3 text-right font-bold">الصلاحيات المفعّلة</th>
                    <th className="px-4 py-3 text-right font-bold">الإجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredRoles.map((r) => {
                    const badge = ROLE_BADGES[r.roleKey] || { icon: "🛡️", badgeClass: "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700" };
                    const activeCount = countActivePermissions(r);
                    return (
                      <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
                        <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">{badge.icon} {r.label}</td>
                        <td className="px-4 py-3"><span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold border ${badge.badgeClass}`}>{r.roleKey}</span></td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">👥 {r.employeesCount}</td>
                        <td className="px-4 py-3 font-bold text-sky-600 dark:text-sky-400 whitespace-nowrap">
                          {salaryRangeLabel(r)}
                        </td>
                        <td className="px-4 py-3"><span className="font-bold text-emerald-600 dark:text-emerald-400">{activeCount}</span> / {ALL_PERMISSION_KEYS.length}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <Link href={`/hr/roles/${r.id}`} className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-bold">معاينة</Link>
                            <Link href={`/hr/roles/${r.id}/edit`} className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-[11px] font-bold">تعديل</Link>
                            <button type="button" onClick={() => setDeleteTarget(r)} className="px-2 py-1 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-[11px] font-bold">حذف</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : viewMode === "list" ? (
            <div className="space-y-2">
              {filteredRoles.map((r) => {
                const badge = ROLE_BADGES[r.roleKey] || { icon: "🛡️", badgeClass: "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700" };
                const activeCount = countActivePermissions(r);
                return (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-purple-400/50 transition">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className={`px-2 py-0.5 rounded-lg text-xs font-bold border ${badge.badgeClass}`}>{badge.icon} {r.roleKey}</span>
                      <div>
                        <p className="font-bold text-sm text-slate-900 dark:text-white">{r.label}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">👥 {r.employeesCount} موظف • صلاحيات: {activeCount}/{ALL_PERMISSION_KEYS.length}</p>
                        <p className="text-xs font-bold text-sky-600 dark:text-sky-400">💰 نطاق الراتب: {salaryRangeLabel(r)}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Link href={`/hr/roles/${r.id}`} className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-bold">معاينة</Link>
                      <Link href={`/hr/roles/${r.id}/edit`} className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-[11px] font-bold">تعديل</Link>
                      <button type="button" onClick={() => setDeleteTarget(r)} className="px-2 py-1 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-[11px] font-bold">حذف</button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredRoles.map((r) => {
              const badge = ROLE_BADGES[r.roleKey] || {
                icon: "🛡️",
                badgeClass:
                  "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700",
              };
              const activeCount = countActivePermissions(r);

              return (
                <div
                  key={r.id}
                  className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between gap-5 hover:border-purple-400/70 transition"
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold border ${badge.badgeClass}`}
                      >
                        <span>{badge.icon}</span>
                        <span className="font-mono">{r.roleKey}</span>
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold">
                        👥 {r.employeesCount} موظف
                      </span>
                    </div>

                    <div>
                      <h2 className="text-lg font-black text-slate-900 dark:text-white">
                        {r.label}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        الصلاحيات المفعّلة:{" "}
                        <strong className="text-emerald-600 dark:text-emerald-400">
                          {activeCount} / {ALL_PERMISSION_KEYS.length}
                        </strong>
                      </p>
                      <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-[11px] font-bold text-sky-700 dark:text-sky-300">
                        <span>💰</span>
                        <span>الراتب الإرشادي: {salaryRangeLabel(r)}</span>
                      </div>
                    </div>

                    {/* Group coverage summary */}
                    <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                      {PERMISSION_GROUPS.map((g) => {
                        const enabledInGroup = g.items.filter((i) =>
                          Boolean(r[i.key]),
                        ).length;
                        return (
                          <div
                            key={g.title}
                            className="flex items-center justify-between text-xs"
                          >
                            <span className="text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                              <span>{g.icon}</span>
                              <span className="truncate">{g.title}</span>
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                enabledInGroup > 0
                                  ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                                  : "bg-slate-100 dark:bg-slate-800 text-slate-400"
                              }`}
                            >
                              {enabledInGroup}/{g.items.length}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/hr/roles/${r.id}`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-bold transition shadow-xs"
                      >
                        <span>👁️</span>
                        <span>معاينة</span>
                      </Link>
                      <Link
                        href={`/hr/roles/${r.id}/edit`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition shadow-xs"
                      >
                        <span>✏️</span>
                        <span>تعديل</span>
                      </Link>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(r)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-950/70 text-red-600 dark:text-red-400 text-xs font-bold transition"
                    >
                      <span>🗑️</span>
                      <span>حذف</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          )}
        </>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="تأكيد حذف الرتبة الوظيفية"
        message={`هل أنت متأكد من حذف الرتبة "${deleteTarget?.label}"؟ سيمنع النظام الحذف إذا كانت رتبة أساسية أو مرتبطة بموظفين.`}
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </main>
  );
}
