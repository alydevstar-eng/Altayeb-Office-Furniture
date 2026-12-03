"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { DataTable, type Column } from "@/components/DataTable";
import { ImageLightbox } from "@/components/ImageLightbox";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { ViewToggle, type ViewMode } from "@/components/ViewToggle";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  getStoredToken,
} from "@/lib/api";

interface HrSummaryItem {
  id: number;
  name: string;
  address: string;
  employeesCount: number;
  roles: Array<{ roleKey: string; label: string; count: number }>;
}

export default function EmployeesListPage() {
  const router = useRouter();
  const [me, setMe] = useState<Employee | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [hrSummary, setHrSummary] = useState<HrSummaryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("table");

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
      const user: Employee = await meRes.json();
      if (
        user.roleKey !== "gm" &&
        user.roleKey !== "hr" &&
        user.roleKey !== "sales_manager"
      ) {
        router.replace("/workspace");
        return;
      }
      setMe(user);

      const empPromise = fetch(`${API_URL}/api/employees`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const sumPromise =
        user.roleKey === "gm" || user.roleKey === "hr"
          ? fetch(`${API_URL}/api/org/hr-summary`, {
              headers: { Authorization: `Bearer ${token}` },
            })
          : Promise.resolve(null);

      const [empRes, sumRes] = await Promise.all([empPromise, sumPromise]);
      if (!empRes.ok) throw new Error("تعذّر تحميل قائمة الموظفين");
      setEmployees(await empRes.json());
      if (sumRes && sumRes.ok) {
        setHrSummary(await sumRes.json());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ في الاتصال");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleConfirmDelete() {
    const token = getStoredToken();
    if (!token || !deleteTarget) return;

    setDeleting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`${API_URL}/api/employees/${deleteTarget.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "فشل حذف الموظف");
      setSuccessMsg(`تم حذف الموظف "${deleteTarget.fullName}" بنجاح`);
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حذف الموظف");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-sky-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-sky-500/15 text-sky-300 border border-sky-500/30">
            <span>🧑‍💼</span>
            <span>
              {me?.roleKey === "sales_manager"
                ? "إدارة فريق المبيعات"
                : "مركز الموارد البشرية وشؤون الموظفين"}
            </span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            {me?.roleKey === "sales_manager"
              ? "فريق المبيعات (السيلز)"
              : "قسم الموظفين والكوادر"}
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            إدارة حسابات الموظفين، الرتب الوظيفية، توزيع المعارض، ومتابعة ملفات التقييمات.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {(me?.roleKey === "hr" || me?.roleKey === "gm") && (
            <Link
              href="/hr/evaluations"
              className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs sm:text-sm border border-white/15 transition"
            >
              📈 تقييمات HR والأداء
            </Link>
          )}
          <Link
            href="/hr/employees/new"
            className="px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs sm:text-sm shadow-md transition"
          >
            ➕ إنشاء موظف جديد
          </Link>
        </div>
      </section>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />
      <AlertBanner type="success" message={successMsg} onDismiss={() => setSuccessMsg(null)} />

      {/* HR & GM Showroom + Job Role Summary */}
      {hrSummary.length > 0 && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {hrSummary.map((sr) => (
            <div
              key={sr.id}
              className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-bold text-slate-900 dark:text-white">
                    🏢 {sr.name}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    📍 {sr.address}
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                  {sr.employeesCount} موظف
                </span>
              </div>
              <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                {sr.roles.length === 0 ? (
                  <span className="text-xs text-slate-400">لا يوجد موظفون</span>
                ) : (
                  sr.roles.map((r) => (
                    <span
                      key={r.roleKey}
                      className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold"
                    >
                      {r.label}: {r.count}
                    </span>
                  ))
                )}
              </div>
            </div>
          ))}
        </section>
      )}

      <section className="bg-white dark:bg-slate-900 p-4 sm:p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="🔍 ابحث بكود الموظف (S-0001) أو الاسم أو اسم المستخدم أو المعرض..."
            className="w-full sm:max-w-md px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs sm:text-sm"
          />
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              الإجمالي: <strong>{employees.length}</strong>
            </span>
            <ViewToggle value={viewMode} onChange={setViewMode} />
          </div>
        </div>

        {me?.roleKey !== "sales_manager" && (
          <div className="flex flex-wrap items-center gap-2">
            {[
              { key: "", label: "الكل" },
              { key: "sales", label: "المبيعات" },
              { key: "sales_manager", label: "مدير المبيعات" },
              { key: "production", label: "الإنتاج" },
              { key: "marketing", label: "التسويق" },
              { key: "marketing_manager", label: "مدير التسويق" },
              { key: "hr", label: "الموارد البشرية" },
              { key: "gm", label: "المدير العام" },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setRoleFilter(tab.key)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                  roleFilter === tab.key
                    ? "bg-amber-500 text-slate-950"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        {loading ? (
          <LoadingSkeleton rows={4} />
        ) : (
          (() => {
            const q = searchQuery.trim().toLowerCase();
            const filtered = employees.filter((emp) => {
              if (roleFilter && emp.roleKey !== roleFilter) return false;
              if (!q) return true;
              return (
                (emp.employeeCode || "").toLowerCase().includes(q) ||
                emp.fullName.toLowerCase().includes(q) ||
                emp.username.toLowerCase().includes(q) ||
                emp.role.toLowerCase().includes(q) ||
                (emp.showroomName || emp.department).toLowerCase().includes(q)
              );
            });

            const columns: Column<Employee>[] = [
              {
                key: "employeeCode",
                label: "الكود",
                sortable: true,
                render: (emp) => (
                  <span className="font-mono text-xs font-black text-amber-700 dark:text-amber-400">
                    {emp.employeeCode || `#${emp.id}`}
                  </span>
                ),
              },
              {
                key: "fullName",
                label: "الموظف",
                sortable: true,
                render: (emp) => (
                  <div className="flex items-center gap-3">
                    {emp.avatarUrl ? (
                      <button
                        type="button"
                        onClick={() => setLightboxSrc(emp.avatarUrl!)}
                        className="shrink-0"
                        title="اضغط لتكبير الصورة"
                      >
                        <img
                          src={emp.avatarUrl}
                          alt={emp.fullName}
                          className="h-9 w-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 hover:scale-105 transition-transform"
                        />
                      </button>
                    ) : (
                      <div className="h-9 w-9 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center shrink-0">
                        {emp.fullName.charAt(0)}
                      </div>
                    )}
                    <span className="font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {emp.fullName}
                    </span>
                  </div>
                ),
              },
              {
                key: "username",
                label: "اسم المستخدم",
                sortable: true,
                render: (emp) => (
                  <span className="font-mono text-xs text-slate-600 dark:text-slate-300">
                    {emp.username}
                  </span>
                ),
              },
              {
                key: "role",
                label: "الرتبة الوظيفية",
                sortable: true,
                render: (emp) => (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                    {emp.role}
                  </span>
                ),
              },
              {
                key: "showroomName",
                label: "المعرض",
                sortable: true,
                render: (emp) => (
                  <span className="text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {emp.showroomName || emp.department}
                  </span>
                ),
              },
              {
                key: "id",
                label: "الإجراءات",
                render: (emp) => {
                  const canEval =
                    emp.roleKey !== "gm" &&
                    me?.id !== emp.id &&
                    (me?.roleKey === "gm" ||
                      (me?.roleKey === "hr" && emp.roleKey !== "hr") ||
                      (me?.roleKey === "sales_manager" && emp.roleKey === "sales"));
                  const evalHref =
                    me?.roleKey === "sales_manager"
                      ? `/analytics/sales-analytics/evaluations/new?employeeId=${emp.id}`
                      : `/hr/evaluations/new?employeeId=${emp.id}`;
                  return (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {canEval && (
                        <Link
                          href={evalHref}
                          className="text-xs text-emerald-600 dark:text-emerald-400 hover:underline font-bold"
                        >
                          ⭐ تقييم
                        </Link>
                      )}
                      {(me?.roleKey === "gm" || me?.roleKey === "hr") && (
                        <Link
                          href={`/hr/advances?employeeId=${emp.id}&new=1`}
                          className="text-xs text-amber-600 dark:text-amber-400 hover:underline font-bold"
                        >
                          💸 سلفة
                        </Link>
                      )}
                      <Link
                        href={`/hr/employees/${emp.id}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 text-sky-700 dark:text-sky-300 text-xs font-bold transition"
                      >
                        <span>👁️</span><span>معاينة</span>
                      </Link>
                      <Link
                        href={`/hr/employees/${emp.id}/edit`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 text-amber-700 dark:text-amber-300 text-xs font-bold transition"
                      >
                        <span>✏️</span><span>تعديل</span>
                      </Link>
                      {me?.id !== emp.id && (
                        <button
                          onClick={() => setDeleteTarget(emp)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 dark:bg-red-950/40 hover:bg-red-100 text-red-600 dark:text-red-400 text-xs font-bold transition"
                        >
                          <span>🗑️</span><span>حذف</span>
                        </button>
                      )}
                    </div>
                  );
                },
              },
            ];

            return viewMode === "grid" ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {filtered.map((emp) => {
                  const canEval = emp.roleKey !== "gm" && me?.id !== emp.id && (me?.roleKey === "gm" || (me?.roleKey === "hr" && emp.roleKey !== "hr") || (me?.roleKey === "sales_manager" && emp.roleKey === "sales"));
                  const evalHref = me?.roleKey === "sales_manager" ? `/analytics/sales-analytics/evaluations/new?employeeId=${emp.id}` : `/hr/evaluations/new?employeeId=${emp.id}`;
                  return (
                    <div key={emp.id} className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col gap-3 hover:border-sky-400/60 transition">
                      <div className="flex items-center gap-3">
                        {emp.avatarUrl ? (
                          <button type="button" onClick={() => setLightboxSrc(emp.avatarUrl!)} className="shrink-0">
                            <img src={emp.avatarUrl} alt={emp.fullName} className="h-12 w-12 rounded-full object-cover border border-slate-200 dark:border-slate-700" />
                          </button>
                        ) : (
                          <div className="h-12 w-12 rounded-full bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 font-black text-lg flex items-center justify-center shrink-0">{emp.fullName.charAt(0)}</div>
                        )}
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 dark:text-white truncate">{emp.fullName}</p>
                          <p className="text-[11px] text-slate-400 font-mono">@{emp.username}</p>
                        </div>
                      </div>
                      <div className="space-y-1 text-xs">
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">{emp.role}</span>
                        <p className="text-slate-500 dark:text-slate-400 mt-1">📍 {emp.showroomName || emp.department}</p>
                      </div>
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-1">
                        {canEval && <Link href={evalHref} className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 text-[10px] font-bold">⭐ تقييم</Link>}
                        {(me?.roleKey === "gm" || me?.roleKey === "hr") && <Link href={`/hr/advances?employeeId=${emp.id}&new=1`} className="px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 text-[10px] font-bold">💸 سلفة</Link>}
                        <Link href={`/hr/employees/${emp.id}`} className="px-2 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 text-[10px] font-bold">👁️ معاينة</Link>
                        <Link href={`/hr/employees/${emp.id}/edit`} className="px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-[10px] font-bold">✏️ تعديل</Link>
                        {me?.id !== emp.id && <button onClick={() => setDeleteTarget(emp)} className="px-2 py-1 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-[10px] font-bold">🗑️</button>}
                      </div>
                    </div>
                  );
                })}
                {filtered.length === 0 && <p className="col-span-full text-center text-sm text-slate-500 py-8">لا يوجد موظفون مطابقون للبحث</p>}
              </div>
            ) : viewMode === "list" ? (
              <div className="space-y-2">
                {filtered.map((emp) => {
                  const canEval = emp.roleKey !== "gm" && me?.id !== emp.id && (me?.roleKey === "gm" || (me?.roleKey === "hr" && emp.roleKey !== "hr") || (me?.roleKey === "sales_manager" && emp.roleKey === "sales"));
                  const evalHref = me?.roleKey === "sales_manager" ? `/analytics/sales-analytics/evaluations/new?employeeId=${emp.id}` : `/hr/evaluations/new?employeeId=${emp.id}`;
                  return (
                    <div key={emp.id} className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-400/60 transition">
                      <div className="flex items-center gap-3 min-w-0">
                        {emp.avatarUrl ? <img src={emp.avatarUrl} alt={emp.fullName} className="h-9 w-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0" /> : <div className="h-9 w-9 rounded-full bg-amber-100 dark:bg-amber-950/50 text-amber-700 font-black text-sm flex items-center justify-center shrink-0">{emp.fullName.charAt(0)}</div>}
                        <div className="min-w-0">
                          <p className="font-bold text-sm text-slate-900 dark:text-white truncate">{emp.fullName}</p>
                          <p className="text-[11px] text-slate-400">{emp.role} · {emp.showroomName || emp.department}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {canEval && <Link href={evalHref} className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 text-xs font-bold">⭐</Link>}
                        {(me?.roleKey === "gm" || me?.roleKey === "hr") && <Link href={`/hr/advances?employeeId=${emp.id}&new=1`} className="px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 text-xs font-bold" title="تسجيل سلفة">💸</Link>}
                        <Link href={`/hr/employees/${emp.id}`} className="px-2.5 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 text-xs font-bold">معاينة</Link>
                        <Link href={`/hr/employees/${emp.id}/edit`} className="px-2.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-xs font-bold">تعديل</Link>
                        {me?.id !== emp.id && <button onClick={() => setDeleteTarget(emp)} className="px-2 py-1 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-xs font-bold">🗑️</button>}
                      </div>
                    </div>
                  );
                })}
                {filtered.length === 0 && <p className="text-center text-sm text-slate-500 py-8">لا يوجد موظفون مطابقون للبحث</p>}
              </div>
            ) : (
              <DataTable
                data={filtered}
                columns={columns}
                keyField="id"
                defaultPageSize={25}
                emptyMessage="لا يوجد موظفون مطابقون للبحث"
              />
            );
          })()
        )}
      </section>

      <ImageLightbox src={lightboxSrc} onClose={() => setLightboxSrc(null)} />
      <ConfirmDeleteModal
        open={deleteTarget !== null}
        title="تأكيد حذف الموظف"
        message={
          deleteTarget
            ? `هل أنت متأكد من حذف الموظف "${deleteTarget.fullName}" (${deleteTarget.username})؟ لا يمكن التراجع عن هذا الإجراء.`
            : ""
        }
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </main>
  );
}
