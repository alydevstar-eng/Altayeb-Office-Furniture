"use client";

import Link from "next/link";
import { SearchableSelect } from "@/components/SearchableSelect";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { BulkImportModal } from "@/components/BulkImportModal";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { DataTable, type Column } from "@/components/DataTable";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { toast } from "@/components/Toast";
import { ViewToggle, type ViewMode } from "@/components/ViewToggle";
import {
  API_URL,
  clearStoredAuth,
  type Customer,
  type Employee,
  getStoredToken,
} from "@/lib/api";
import { exportToExcelCsv } from "@/lib/export";

interface SalesRep {
  id: number;
  fullName: string;
  username: string;
  role: string;
}

export default function CustomersPage() {
  const router = useRouter();
  const [me, setMe] = useState<Employee | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [salesReps, setSalesReps] = useState<SalesRep[]>([]);
  const [filterSalesId, setFilterSalesId] = useState<string>("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [transferTarget, setTransferTarget] = useState<Customer | null>(null);
  const [targetSalesId, setTargetSalesId] = useState<string>("");
  const [transferring, setTransferring] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [showImport, setShowImport] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("table");

  const loadData = useCallback(async () => {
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
      if (!["sales", "sales_manager", "gm"].includes(user.roleKey)) {
        router.replace("/workspace");
        return;
      }
      setMe(user);

      const query = filterSalesId ? `?salesId=${filterSalesId}` : "";
      const custPromise = fetch(`${API_URL}/api/customers${query}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const repsPromise =
        user.roleKey === "sales_manager" || user.roleKey === "gm"
          ? fetch(`${API_URL}/api/customers/sales-reps`, {
              headers: { Authorization: `Bearer ${token}` },
            })
          : Promise.resolve(null);

      const [custRes, repsRes] = await Promise.all([custPromise, repsPromise]);
      if (!custRes.ok) throw new Error("تعذر تحميل قائمة العملاء");
      setCustomers(await custRes.json());
      if (repsRes && repsRes.ok) {
        setSalesReps(await repsRes.json());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ في الاتصال");
    } finally {
      setLoading(false);
    }
  }, [filterSalesId, router]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleConfirmDelete() {
    const token = getStoredToken();
    if (!token || !deleteTarget) return;

    setDeleting(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`${API_URL}/api/customers/${deleteTarget.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "فشل حذف العميل");
      setSuccess(`تم حذف العميل "${deleteTarget.fullName}" بنجاح`);
      toast(`تم حذف العميل "${deleteTarget.fullName}" بنجاح`, "success");
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حذف العميل");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  async function handleTransfer() {
    const token = getStoredToken();
    if (!token || !transferTarget || !targetSalesId) return;

    setTransferring(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(
        `${API_URL}/api/customers/${transferTarget.id}/transfer`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ targetSalesId: Number(targetSalesId) }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "فشل نقل العميل");
      setSuccess(`تم نقل العميل "${transferTarget.fullName}" إلى ${data.assignedSalesName}`);
      toast(`تم نقل العميل "${transferTarget.fullName}" إلى ${data.assignedSalesName}`, "success");
      setTransferTarget(null);
      setTargetSalesId("");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل نقل العميل");
    } finally {
      setTransferring(false);
    }
  }

  const isManagerOrGm = me?.roleKey === "sales_manager" || me?.roleKey === "gm";

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            <span>👥</span>
            <span>مركز إدارة العملاء والمتابعة</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            سجل العملاء وخطوط المتابعة
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            {isManagerOrGm
              ? "عرض جميع عملاء المبيعات ومتابعة الحالات والملاحظات مع إمكانية النقل بين الموظفين"
              : "العملاء المسجلين باسمك — لا يُسمح بتسجيل العميل لدى أكثر من موظف"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isManagerOrGm && (
            <>
              <Link
                href="/analytics/sales-analytics"
                className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/15 transition"
              >
                📊 تحليلات المبيعات
              </Link>
              <Link
                href="/analytics/sales-analytics/transfer"
                className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/15 transition"
              >
                🔄 نقل العملاء
              </Link>
            </>
          )}
          <button
            type="button"
            disabled={customers.length === 0}
            onClick={() =>
              exportToExcelCsv(
                `customers-${new Date().toISOString().slice(0, 10)}`,
                [
                  "كود العميل",
                  "الاسم",
                  "الشركة",
                  "الهاتف",
                  "البريد الإلكتروني",
                  "العنوان",
                  "الحالة",
                  "مسؤول المبيعات",
                ],
                customers.map((c) => [
                  c.customerCode || "",
                  c.fullName,
                  c.companyName || "",
                  c.phone,
                  c.email || "",
                  c.address || "",
                  c.status,
                  c.assignedSalesName,
                ]),
              )
            }
            className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/15 transition disabled:opacity-40"
          >
            📥 تصدير العملاء (Excel)
          </button>
          <button
            type="button"
            onClick={() => setShowImport(true)}
            className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/15 transition"
          >
            📤 استيراد Excel
          </button>
          <Link
            href="/crm/customers/new"
            className="px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-black shadow-md transition"
          >
            ➕ إضافة عميل جديد
          </Link>
        </div>
      </section>

      {/* Customer Status KPIs */}
      {!loading && (
        <section className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { key: "", label: "إجمالي العملاء", count: customers.length, color: "text-slate-900 dark:text-white" },
            { key: "جديد", label: "جديد", count: customers.filter((c) => c.status === "جديد").length, color: "text-sky-600 dark:text-sky-400" },
            { key: "قيد المتابعة", label: "قيد المتابعة", count: customers.filter((c) => c.status === "قيد المتابعة").length, color: "text-amber-600 dark:text-amber-400" },
            { key: "تم التعاقد", label: "تم التعاقد", count: customers.filter((c) => c.status === "تم التعاقد").length, color: "text-emerald-600 dark:text-emerald-400" },
            { key: "مؤجل", label: "مؤجل", count: customers.filter((c) => c.status === "مؤجل").length, color: "text-slate-500 dark:text-slate-400" },
          ].map((st) => (
            <button
              key={st.key || "all"}
              type="button"
              onClick={() => setStatusFilter(st.key)}
              className={`p-4 rounded-2xl border text-right transition ${
                statusFilter === st.key
                  ? "bg-amber-50 dark:bg-amber-950/30 border-amber-400 shadow-sm"
                  : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-amber-300"
              }`}
            >
              <div className="text-xs text-slate-400">{st.label}</div>
              <div className={`text-2xl font-black mt-1 ${st.color}`}>{st.count}</div>
            </button>
          ))}
        </section>
      )}

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />
      <AlertBanner type="success" message={success} onDismiss={() => setSuccess(null)} />

      {isManagerOrGm && salesReps.length > 0 && (
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3">
          <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
            تصفية حسب موظف المبيعات:
          </span>
          <SearchableSelect
            value={filterSalesId}
            onChange={setFilterSalesId}
            allowClear
            placeholder="جميع موظفي المبيعات"
            searchPlaceholder="🔍 ابحث باسم الموظف..."
            className="min-w-[220px]"
            options={[
              { value: "", label: "جميع موظفي المبيعات" },
              ...salesReps.map((rep) => ({
                value: String(rep.id),
                label: rep.fullName,
                sublabel: `@${rep.username}`,
              })),
            ]}
          />
        </div>
      )}

      <section className="bg-white dark:bg-slate-900 p-4 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="🔍 ابحث بكود العميل (C-0001) أو الاسم أو الهاتف أو الشركة..."
            className="w-full sm:max-w-md px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs sm:text-sm"
          />
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              الإجمالي: <strong>{customers.length}</strong>
            </span>
            <ViewToggle value={viewMode} onChange={setViewMode} />
          </div>
        </div>

        {loading ? (
          <LoadingSkeleton rows={4} />
        ) : (
          (() => {
            const q = searchQuery.trim().toLowerCase();
            const filtered = customers.filter((c) => {
              if (statusFilter && c.status !== statusFilter) return false;
              if (!q) return true;
              return (
                (c.customerCode || "").toLowerCase().includes(q) ||
                c.fullName.toLowerCase().includes(q) ||
                c.phone.includes(q) ||
                (c.companyName || "").toLowerCase().includes(q) ||
                c.status.toLowerCase().includes(q) ||
                c.assignedSalesName.toLowerCase().includes(q)
              );
            });

            const STATUS_CLS: Record<string, string> = {
              "جديد":          "bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300",
              "قيد المتابعة":  "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
              "تم التعاقد":    "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
              "مؤجل":          "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
              "ملغي":          "bg-red-100 text-red-600 dark:bg-red-950 dark:text-red-300",
            };

            const columns: Column<Customer>[] = [
              {
                key: "customerCode",
                label: "الكود",
                className: "font-mono text-xs font-black text-sky-700 dark:text-sky-400",
                render: (row) => row.customerCode || `#${row.id}`,
              },
              {
                key: "fullName",
                label: "اسم العميل",
                className: "font-semibold text-slate-900 dark:text-white",
              },
              {
                key: "companyName",
                label: "الشركة",
                className: "text-slate-600 dark:text-slate-300",
                render: (row) => String(row.companyName || "—"),
              },
              {
                key: "phone",
                label: "الهاتف",
                className: "font-mono text-xs text-slate-700 dark:text-slate-300",
              },
              {
                key: "status",
                label: "الحالة",
                render: (row) => {
                  const s = row.status;
                  return (
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${STATUS_CLS[s] ?? "bg-slate-100 text-slate-600"}`}>
                      {s}
                    </span>
                  );
                },
              },
              {
                key: "assignedSalesName",
                label: "مسؤول المبيعات",
                className: "text-xs text-slate-600 dark:text-slate-300",
              },
              {
                key: "id",
                label: "الإجراءات",
                sortable: false,
                headerClassName: "text-left",
                className: "text-left",
                render: (row) => (
                  <div className="inline-flex items-center gap-1.5">
                    <Link
                      href={`/crm/customers/${row.id}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 text-sky-700 dark:text-sky-300 text-xs font-bold transition"
                    >
                      <span>👁️</span><span>معاينة</span>
                    </Link>
                    <Link
                      href={`/crm/invoices/new?customerId=${row.id}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 text-xs font-bold transition"
                    >
                      <span>🧾</span><span>فاتورة</span>
                    </Link>
                    <Link
                      href={`/crm/customers/${row.id}/edit`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 text-amber-700 dark:text-amber-300 text-xs font-bold transition"
                    >
                      <span>✏️</span><span>تعديل</span>
                    </Link>
                    {isManagerOrGm && (
                      <button
                        onClick={() => { setTransferTarget(row); setTargetSalesId(String(row.assignedSalesId)); }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-50 dark:bg-purple-950/50 hover:bg-purple-100 text-purple-700 dark:text-purple-300 text-xs font-bold transition"
                      >
                        <span>🔄</span><span>نقل</span>
                      </button>
                    )}
                    <button
                      onClick={() => setDeleteTarget(row)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 dark:bg-red-950/40 hover:bg-red-100 text-red-600 dark:text-red-400 text-xs font-bold transition"
                    >
                      <span>🗑️</span><span>حذف</span>
                    </button>
                  </div>
                ),
              },
            ];

            if (viewMode === "grid") {
              return filtered.length === 0 ? (
                <div className="p-10 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
                  لا يوجد عملاء مطابقون للبحث
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filtered.map((row) => (
                    <div
                      key={row.id}
                      className="p-5 rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between gap-4 hover:border-sky-400/60 transition"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="font-mono text-xs font-black text-sky-700 dark:text-sky-400">
                              {row.customerCode || `#${row.id}`}
                            </span>
                            <h3 className="font-extrabold text-base text-slate-900 dark:text-white mt-0.5">
                              {row.fullName}
                            </h3>
                            {row.companyName && (
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                🏢 {row.companyName}
                              </p>
                            )}
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                              STATUS_CLS[row.status] ?? "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {row.status}
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                          <div className="font-mono">📞 {row.phone}</div>
                          <div className="text-slate-500 dark:text-slate-400">
                            👤 {row.assignedSalesName}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                        <Link
                          href={`/crm/customers/${row.id}`}
                          className="px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 text-xs font-bold"
                        >
                          👁️ معاينة
                        </Link>
                        <Link
                          href={`/crm/invoices/new?customerId=${row.id}`}
                          className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs font-bold"
                        >
                          🧾 فاتورة
                        </Link>
                        <Link
                          href={`/crm/customers/${row.id}/edit`}
                          className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-xs font-bold"
                        >
                          ✏️ تعديل
                        </Link>
                        {isManagerOrGm && (
                          <button
                            onClick={() => {
                              setTransferTarget(row);
                              setTargetSalesId(String(row.assignedSalesId));
                            }}
                            className="px-2.5 py-1 rounded-lg bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 text-xs font-bold"
                          >
                            🔄 نقل
                          </button>
                        )}
                        <button
                          onClick={() => setDeleteTarget(row)}
                          className="px-2 py-1 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-xs font-bold"
                        >
                          🗑️ حذف
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              );
            }

            if (viewMode === "list") {
              return filtered.length === 0 ? (
                <div className="p-10 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
                  لا يوجد عملاء مطابقون للبحث
                </div>
              ) : (
                <div className="space-y-2">
                  {filtered.map((row) => (
                    <div
                      key={row.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-sky-400/50 transition"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-mono text-xs font-black text-sky-700 dark:text-sky-400 shrink-0">
                          {row.customerCode || `#${row.id}`}
                        </span>
                        <div className="min-w-0">
                          <p className="font-bold text-sm text-slate-900 dark:text-white truncate">
                            {row.fullName}
                            {row.companyName && (
                              <span className="text-xs font-normal text-slate-500 dark:text-slate-400 mr-2">
                                ({row.companyName})
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            📞 {row.phone} • 👤 {row.assignedSalesName}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            STATUS_CLS[row.status] ?? "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {row.status}
                        </span>
                        <Link
                          href={`/crm/customers/${row.id}`}
                          className="px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 text-[11px] font-bold"
                        >
                          معاينة
                        </Link>
                        <Link
                          href={`/crm/invoices/new?customerId=${row.id}`}
                          className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold"
                        >
                          فاتورة
                        </Link>
                        <Link
                          href={`/crm/customers/${row.id}/edit`}
                          className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-[11px] font-bold"
                        >
                          تعديل
                        </Link>
                        {isManagerOrGm && (
                          <button
                            onClick={() => {
                              setTransferTarget(row);
                              setTargetSalesId(String(row.assignedSalesId));
                            }}
                            className="px-2.5 py-1 rounded-lg bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 text-[11px] font-bold"
                          >
                            نقل
                          </button>
                        )}
                        <button
                          onClick={() => setDeleteTarget(row)}
                          className="px-2 py-1 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-[11px] font-bold"
                        >
                          حذف
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              );
            }

            return (
              <DataTable<Customer>
                columns={columns}
                data={filtered}
                keyField="id"
                defaultPageSize={25}
                emptyMessage="لا يوجد عملاء مطابقون للبحث"
                loading={false}
              />
            );
          })()
        )}
      </section>

      {/* Transfer Modal */}
      {transferTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              نقل العميل: {transferTarget.fullName}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              المسؤول الحالي: {transferTarget.assignedSalesName}
            </p>
            <select
              value={targetSalesId}
              onChange={(e) => setTargetSalesId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm"
            >
              {salesReps.map((rep) => (
                <option key={rep.id} value={rep.id}>
                  {rep.fullName} (@{rep.username})
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setTransferTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                onClick={() => void handleTransfer()}
                disabled={transferring}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {transferring ? "جاري النقل..." : "تأكيد النقل"}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDeleteModal
        open={deleteTarget !== null}
        title="تأكيد حذف العميل"
        message={
          deleteTarget
            ? `هل أنت متأكد من حذف العميل "${deleteTarget.fullName}" (${deleteTarget.phone}) وجميع ملاحظاته؟`
            : ""
        }
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      <BulkImportModal
        type="customers"
        open={showImport}
        onClose={() => setShowImport(false)}
        onSuccess={() => void loadData()}
      />
    </main>
  );
}
