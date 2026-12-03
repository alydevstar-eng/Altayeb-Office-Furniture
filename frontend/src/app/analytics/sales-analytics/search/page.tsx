"use client";

import Link from "next/link";
import { SearchableSelect } from "@/components/SearchableSelect";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { AnalyticsNav } from "@/components/AnalyticsNav";
import {
  API_URL,
  clearStoredAuth,
  type Customer,
  type Employee,
  getStoredToken,
} from "@/lib/api";

interface SearchEmployeeResult {
  id: number;
  employeeCode?: string | null;
  username: string;
  fullName: string;
  role: string;
  roleKey: string;
  department: string;
  phone: string | null;
  email: string | null;
  customersCount: number;
}

function SearchContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [q, setQ] = useState(searchParams.get("q") || "");
  const [status, setStatus] = useState(searchParams.get("status") || "");
  const [employeeId, setEmployeeId] = useState(
    searchParams.get("employeeId") || ""
  );
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [allReps, setAllReps] = useState<
    Array<{ id: number; fullName: string; username: string; role: string }>
  >([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [employees, setEmployees] = useState<SearchEmployeeResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const runSearch = useCallback(async () => {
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
      if (me.roleKey !== "sales_manager" && me.roleKey !== "gm") {
        router.replace("/workspace");
        return;
      }

      const qs = new URLSearchParams();
      if (q.trim()) qs.set("q", q.trim());
      if (status) qs.set("status", status);
      if (employeeId) qs.set("employeeId", employeeId);
      if (dateFrom) qs.set("dateFrom", dateFrom);
      if (dateTo) qs.set("dateTo", dateTo);

      const [searchRes, repsRes] = await Promise.all([
        fetch(`${API_URL}/api/customers/analytics/search?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        allReps.length === 0
          ? fetch(`${API_URL}/api/customers/sales-reps`, {
              headers: { Authorization: `Bearer ${token}` },
            })
          : Promise.resolve(null),
      ]);

      if (!searchRes.ok) throw new Error("تعذر تنفيذ البحث");
      const data = await searchRes.json();
      setCustomers(data.customers || []);
      setEmployees(data.employees || []);
      if (repsRes && repsRes.ok) {
        setAllReps(await repsRes.json());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ في الاتصال");
    } finally {
      setLoading(false);
    }
  }, [allReps.length, dateFrom, dateTo, employeeId, q, router, status]);

  useEffect(() => {
    void runSearch();
  }, [runSearch]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void runSearch();
  }

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
          البحث المتقدم عن العملاء والموظفين
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          ابحث بدقة بالاسم، الشركة، أي رقم هاتف، العنوان، البريد، الحالة، الموظف المسؤول، أو التاريخ
        </p>
      </div>

      <AnalyticsNav />
      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3"
      >
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="ابحث بالاسم، الهاتف، العنوان، الشركة..."
          className="lg:col-span-2 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm"
        />
        <SearchableSelect
          value={status}
          onChange={setStatus}
          allowClear
          placeholder="كل حالات العملاء"
          searchPlaceholder="🔍 ابحث بالحالة..."
          options={[
            { value: "", label: "كل حالات العملاء" },
            { value: "جديد", label: "جديد" },
            { value: "قيد المتابعة", label: "قيد المتابعة" },
            { value: "تم التعاقد", label: "تم التعاقد" },
            { value: "مؤجل", label: "مؤجل" },
          ]}
        />
        <SearchableSelect
          value={employeeId}
          onChange={setEmployeeId}
          allowClear
          placeholder="كل الموظفين"
          searchPlaceholder="🔍 ابحث باسم الموظف..."
          options={[
            { value: "", label: "كل الموظفين" },
            ...allReps.map((rep) => ({
              value: String(rep.id),
              label: `${rep.fullName} (${rep.role})`,
            })),
          ]}
        />
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          title="من تاريخ"
          className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs"
        />
        <button
          type="submit"
          className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-bold"
        >
          🔍 بحث دقيق
        </button>
      </form>

      {loading ? (
        <div className="bg-white dark:bg-slate-900 p-10 rounded-2xl border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
          جاري البحث...
        </div>
      ) : (
        <div className="space-y-6">
          {/* Matching Customers */}
          <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              نتائج العملاء ({customers.length})
            </h2>
            {customers.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                لا يوجد عملاء مطابقون لمعايير البحث.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-right">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-xs">
                      <th className="py-2 pl-4">الكود</th>
                      <th className="py-2 pl-4">العميل</th>
                      <th className="py-2 pl-4">الشركة</th>
                      <th className="py-2 pl-4">الهاتف الأساسي</th>
                      <th className="py-2 pl-4">الحالة</th>
                      <th className="py-2 pl-4">المسؤول</th>
                      <th className="py-2 text-left">إجراء</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customers.map((c) => (
                      <tr
                        key={c.id}
                        className="border-b border-slate-100 dark:border-slate-800/70"
                      >
                        <td className="py-2.5 pl-4 font-mono text-xs font-bold text-sky-700 dark:text-sky-400">
                          {c.customerCode || `#${c.id}`}
                        </td>
                        <td className="py-2.5 pl-4 font-semibold text-slate-900 dark:text-white">
                          {c.fullName}
                        </td>
                        <td className="py-2.5 pl-4 text-slate-600 dark:text-slate-300">
                          {c.companyName || "—"}
                        </td>
                        <td className="py-2.5 pl-4 font-mono text-xs">{c.phone}</td>
                        <td className="py-2.5 pl-4 text-xs font-bold text-amber-600 dark:text-amber-400">
                          {c.status}
                        </td>
                        <td className="py-2.5 pl-4 text-xs text-slate-600 dark:text-slate-300">
                          {c.assignedSalesName}
                        </td>
                        <td className="py-2.5 text-left">
                          <Link
                            href={`/crm/customers/${c.id}`}
                            className="text-xs text-sky-600 dark:text-sky-400 hover:underline font-bold"
                          >
                            معاينة ←
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Matching Employees (All Employees) */}
          <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              نتائج الموظفين ({employees.length})
            </h2>
            {employees.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                لا يوجد موظفون مطابقون لمعايير البحث.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {employees.map((emp) => (
                  <div
                    key={emp.id}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {emp.fullName}
                      </div>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-bold">
                        {emp.role}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                      {emp.employeeCode ? `${emp.employeeCode} • ` : ""}@
                      {emp.username} • {emp.department}
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                      <span className="text-slate-600 dark:text-slate-300">
                        العملاء المسجلين: <strong>{emp.customersCount}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setEmployeeId(String(emp.id))}
                        className="text-sky-600 dark:text-sky-400 font-bold hover:underline"
                      >
                        تصفية عملائه
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}

export default function SalesAnalyticsSearchPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-6xl mx-auto px-4 sm:px-6 py-16 text-center text-slate-500 text-sm">
          جاري التحميل...
        </main>
      }
    >
      <SearchContent />
    </Suspense>
  );
}
