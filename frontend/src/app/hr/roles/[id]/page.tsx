"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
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

interface RoleDetailsPayload {
  role: JobRole;
  employees: {
    id: number;
    employeeCode: string | null;
    fullName: string;
    department: string;
    phone: string | null;
    avatarUrl: string | null;
  }[];
}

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

function RoleDetailContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<RoleDetailsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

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

      const res = await fetch(`${API_URL}/api/org/roles/${params.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("تعذر تحميل تفاصيل الرتبة الوظيفية");
      setData(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ في التحميل");
    } finally {
      setLoading(false);
    }
  }, [params.id, router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleDelete() {
    const token = getStoredToken();
    if (!token || !data) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/org/roles/${data.role.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "تعذر حذف الرتبة");
      router.push("/hr/roles");
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر حذف الرتبة");
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
        <LoadingSkeleton rows={4} />
      </main>
    );
  }

  if (!data) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-16 space-y-4">
        <AlertBanner type="error" message={error || "الرتبة غير موجودة"} />
        <Link
          href="/hr/roles"
          className="inline-block text-sm font-bold text-amber-600"
        >
          ← العودة للرتب الوظيفية
        </Link>
      </main>
    );
  }

  const { role, employees } = data;
  const badge = ROLE_BADGES[role.roleKey] || {
    icon: "🛡️",
    badgeClass:
      "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700",
  };
  const activeCount = countActivePermissions(role);

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold border ${badge.badgeClass}`}
            >
              <span>{badge.icon}</span>
              <span className="font-mono">{role.roleKey}</span>
            </span>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white">
              {role.label}
            </h1>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            معاينة شاملة لصلاحيات الرتبة والموظفين المرتبطين بها
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/hr/roles"
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
          >
            ← كل الرتب
          </Link>
          <Link
            href={`/hr/roles/${role.id}/edit`}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition"
          >
            <span>✏️</span>
            <span>تعديل الصلاحيات</span>
          </Link>
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition"
          >
            <span>🗑️</span>
            <span>حذف الرتبة</span>
          </button>
        </div>
      </div>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      {/* Summary KPIs */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">الصلاحيات المفعّلة</div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            {activeCount} / {ALL_PERMISSION_KEYS.length}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">الموظفون على هذه الرتبة</div>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">
            {employees.length}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">💰 نطاق الراتب الإرشادي</div>
          <div className="text-lg font-black text-sky-600 dark:text-sky-400 mt-1">
            {salaryRangeLabel(role)}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">المعرف البرمجي</div>
          <div className="text-lg font-mono font-black text-purple-600 dark:text-purple-400 mt-1">
            {role.roleKey}
          </div>
        </div>
      </section>

      {/* Grouped Permissions */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {PERMISSION_GROUPS.map((group) => (
          <div
            key={group.title}
            className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <span>{group.icon}</span>
              <span>{group.title}</span>
            </h2>
            <div className="space-y-2">
              {group.items.map((perm) => {
                const enabled = Boolean(role[perm.key]);
                return (
                  <div
                    key={perm.key}
                    className={`p-3 rounded-2xl border flex items-center justify-between gap-3 ${
                      enabled
                        ? "bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200/80 dark:border-emerald-800/50"
                        : "bg-slate-50/70 dark:bg-slate-950/40 border-slate-200/70 dark:border-slate-800"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        {perm.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {perm.description}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-black ${
                        enabled
                          ? "bg-emerald-500 text-white"
                          : "bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                      }`}
                    >
                      {enabled ? "✓ مفعّلة" : "⛔ معطّلة"}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </section>

      {/* Assigned Employees */}
      <section className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-4">
        <h2 className="text-base font-black text-slate-900 dark:text-white">
          👥 الموظفون المعينون على هذه الرتبة ({employees.length})
        </h2>
        {employees.length === 0 ? (
          <p className="text-xs text-slate-500">
            لا يوجد موظفون معينون على هذه الرتبة حالياً.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {employees.map((e) => (
              <Link
                key={e.id}
                href={`/hr/employees/${e.id}`}
                className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-amber-400 transition flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                    {e.fullName}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {e.department}
                    {e.employeeCode && ` • ${e.employeeCode}`}
                  </div>
                </div>
                <span className="text-xs font-bold text-amber-600 shrink-0">
                  معاينة 👁️
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <ConfirmDeleteModal
        open={confirmDelete}
        title="تأكيد حذف الرتبة الوظيفية"
        message={`هل أنت متأكد من حذف الرتبة "${role.label}"؟ سيمنع النظام الحذف إذا كانت رتبة أساسية أو مرتبطة بموظفين.`}
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirmDelete(false)}
      />
    </main>
  );
}

export default function RoleDetailPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-6xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <RoleDetailContent />
    </Suspense>
  );
}
