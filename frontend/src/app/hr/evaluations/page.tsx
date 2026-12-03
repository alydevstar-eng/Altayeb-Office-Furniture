"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { ViewToggle, type ViewMode } from "@/components/ViewToggle";
import {
  HrTeamPerformanceChart,
  type HrEmployeeMetric,
  type TrendPoint,
} from "@/components/PerformanceCharts";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";

interface HrEmployeeRow extends HrEmployeeMetric {
  showroomName: string | null;
  avatarUrl: string | null;
  notesCount: number;
  canEvaluate: boolean;
  restrictionReason: string | null;
}

interface RoleAverage {
  roleKey: string;
  role: string;
  employeeCount: number;
  totalCustomers: number;
  avgRating: number | null;
}

interface EvaluationItem {
  id: number;
  employeeId: number;
  employeeCode: string | null;
  employeeName: string;
  employeeRole: string;
  employeeRoleKey: string;
  evaluatorName: string;
  evalDate: string;
  rating: number;
  dailyNote: string;
  canModify: boolean;
}

interface HrOverviewResponse {
  employees: HrEmployeeRow[];
  roleAverages: RoleAverage[];
  recentEvaluations: EvaluationItem[];
  trendSeries: TrendPoint[];
}

export default function HrEvaluationsPage() {
  const router = useRouter();
  const [me, setMe] = useState<Employee | null>(null);
  const [data, setData] = useState<HrOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [viewMode, setViewMode] = useState<ViewMode>("table");

  useEffect(() => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (user.roleKey !== "hr" && user.roleKey !== "gm") {
      router.replace("/workspace");
      return;
    }
    setMe(user);

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams();
        if (roleFilter) qs.set("roleKey", roleFilter);
        const res = await fetch(
          `${API_URL}/api/customers/analytics/hr-overview?${qs.toString()}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (res.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return;
        }
        if (!res.ok) throw new Error("تعذر تحميل مركز تقييمات الموارد البشرية");
        setData(await res.json());
      } catch (err) {
        setError(err instanceof Error ? err.message : "خطأ غير متوقع");
      } finally {
        setLoading(false);
      }
    }

    void load();
  }, [router, roleFilter]);

  const filteredEmployees = (data?.employees ?? []).filter((emp) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      emp.fullName.toLowerCase().includes(q) ||
      (emp.employeeCode || "").toLowerCase().includes(q) ||
      emp.role.toLowerCase().includes(q) ||
      (emp.showroomName || "").toLowerCase().includes(q)
    );
  });

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      {/* Executive Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800">
        <div className="absolute -top-20 -left-20 h-60 w-60 rounded-full bg-emerald-500/15 blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              <span>📈</span>
              <span>مركز تقييمات الموارد البشرية والأداء الشامل</span>
            </span>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              تقييم جميع الوظائف والرتب وتحليل منحنيات الأداء
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              {me?.roleKey === "gm"
                ? "بصفتك المدير العام، يمكنك تقييم جميع الموظفين والرتب (بما فيهم مدير الموارد البشرية ومديري الأقسام). المدير العام هو الرتبة الوحيدة في النظام التي لا تخضع للتقييم."
                : "يمكن لمدير الموارد البشرية تقييم جميع الموظفين وبقية المديرين والرتب، باستثناء نفسه والمدير العام (يتم تقييم مدير الموارد البشرية من المدير العام فقط)."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              href="/hr/evaluations/new"
              className="px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs sm:text-sm shadow-md transition"
            >
              ➕ إضافة تقييم موظف
            </Link>
            <Link
              href="/hr/employees"
              className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs sm:text-sm border border-white/15 transition"
            >
              دليل الموظفين
            </Link>
          </div>
        </div>
      </section>

      {error && <AlertBanner type="error" message={error} />}

      {loading || !data ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <>
          {/* Role Averages */}
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {data.roleAverages.map((ra) => (
              <div
                key={ra.roleKey}
                className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between"
              >
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold">
                    {ra.role} ({ra.employeeCount} موظف)
                  </div>
                  <div className="text-lg font-black text-slate-900 dark:text-white mt-1">
                    {ra.avgRating !== null ? `⭐ ${ra.avgRating} / 5` : "بدون تقييم"}
                  </div>
                </div>
                <div className="text-left">
                  <div className="text-[11px] text-slate-400">العملاء</div>
                  <div className="text-base font-extrabold text-sky-600 dark:text-sky-400">
                    {ra.totalCustomers}
                  </div>
                </div>
              </div>
            ))}
          </section>

          {/* Performance Curves & Comparison Charts */}
          <HrTeamPerformanceChart
            employees={filteredEmployees}
            trendSeries={data.trendSeries}
          />

          {/* Filters + Employees Directory */}
          <section className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { key: "", label: "الكل" },
                  { key: "sales", label: "المبيعات" },
                  { key: "sales_manager", label: "مدير المبيعات" },
                  { key: "production", label: "الإنتاج" },
                  { key: "marketing", label: "التسويق" },
                  { key: "marketing_manager", label: "مدير التسويق" },
                  { key: "hr", label: "الموارد البشرية" },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setRoleFilter(tab.key)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition ${
                      roleFilter === tab.key
                        ? "bg-amber-500 text-slate-950"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="🔍 بحث بالاسم أو الكود أو المعرض..."
                  className="w-full sm:w-72 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                />
                <ViewToggle value={viewMode} onChange={setViewMode} />
              </div>
            </div>

            {viewMode === "grid" ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredEmployees.map((emp) => (
                  <div
                    key={emp.id}
                    className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3 flex flex-col justify-between"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="font-mono text-xs font-bold text-amber-600 dark:text-amber-400">
                            {emp.employeeCode || `#${emp.id}`}
                          </span>
                          <Link
                            href={`/hr/employees/${emp.id}`}
                            className="block font-extrabold text-sm text-slate-900 dark:text-white hover:underline mt-0.5"
                          >
                            {emp.fullName}
                          </Link>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {emp.role} {emp.showroomName ? `• ${emp.showroomName}` : ""}
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-xs font-black bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 shrink-0">
                          {emp.performanceScore}%
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-200/70 dark:border-slate-800">
                        <span className="text-sky-600 dark:text-sky-400 font-bold">
                          العملاء: {emp.customerCount}
                        </span>
                        <span className="text-amber-600 dark:text-amber-400 font-bold">
                          {emp.avgRating !== null
                            ? `⭐ ${emp.avgRating} (${emp.evalCount})`
                            : "بدون تقييم"}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                      {emp.canEvaluate ? (
                        <Link
                          href={`/hr/evaluations/new?employeeId=${emp.id}`}
                          className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
                        >
                          ⭐ تقييم
                        </Link>
                      ) : (
                        <span
                          title={emp.restrictionReason || ""}
                          className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-400 text-[11px] font-semibold"
                        >
                          تقييم المدير العام فقط
                        </span>
                      )}
                      <Link
                        href={`/hr/employees/${emp.id}`}
                        className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold"
                      >
                        المنحنى والملف
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            ) : viewMode === "list" ? (
              <div className="space-y-2">
                {filteredEmployees.map((emp) => (
                  <div
                    key={emp.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono text-xs font-bold text-amber-600 dark:text-amber-400 shrink-0">
                        {emp.employeeCode || `#${emp.id}`}
                      </span>
                      <div className="min-w-0">
                        <Link
                          href={`/hr/employees/${emp.id}`}
                          className="font-bold text-sm text-slate-900 dark:text-white hover:underline block truncate"
                        >
                          {emp.fullName}
                        </Link>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {emp.role} • {emp.showroomName || "—"} • العملاء: {emp.customerCount} •{" "}
                          {emp.avgRating !== null ? `⭐ ${emp.avgRating}` : "بدون تقييم"}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <span className="px-2 py-0.5 rounded-full text-xs font-black bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                        {emp.performanceScore}%
                      </span>
                      {emp.canEvaluate ? (
                        <Link
                          href={`/hr/evaluations/new?employeeId=${emp.id}`}
                          className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
                        >
                          ⭐ تقييم
                        </Link>
                      ) : (
                        <span
                          title={emp.restrictionReason || ""}
                          className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-400 text-[11px] font-semibold"
                        >
                          المدير العام فقط
                        </span>
                      )}
                      <Link
                        href={`/hr/employees/${emp.id}`}
                        className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold"
                      >
                        الملف
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pl-4">الكود</th>
                    <th className="py-2.5 pl-4">الموظف</th>
                    <th className="py-2.5 pl-4">الرتبة</th>
                    <th className="py-2.5 pl-4">المعرض</th>
                    <th className="py-2.5 pl-4">العملاء</th>
                    <th className="py-2.5 pl-4">متوسط التقييم</th>
                    <th className="py-2.5 pl-4">مؤشر الأداء</th>
                    <th className="py-2.5 text-left">الإجراء</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredEmployees.map((emp) => (
                    <tr
                      key={emp.id}
                      className="border-b border-slate-100 dark:border-slate-800/70 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-3 pl-4 font-mono text-xs font-bold text-amber-600 dark:text-amber-400">
                        {emp.employeeCode || `#${emp.id}`}
                      </td>
                      <td className="py-3 pl-4 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        <Link
                          href={`/hr/employees/${emp.id}`}
                          className="hover:underline"
                        >
                          {emp.fullName}
                        </Link>
                      </td>
                      <td className="py-3 pl-4 whitespace-nowrap">
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                          {emp.role}
                        </span>
                      </td>
                      <td className="py-3 pl-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {emp.showroomName || "—"}
                      </td>
                      <td className="py-3 pl-4 font-bold text-sky-600 dark:text-sky-400">
                        {emp.customerCount}
                      </td>
                      <td className="py-3 pl-4 font-bold text-amber-600 dark:text-amber-400 whitespace-nowrap">
                        {emp.avgRating !== null
                          ? `⭐ ${emp.avgRating} (${emp.evalCount})`
                          : "—"}
                      </td>
                      <td className="py-3 pl-4 font-black text-emerald-600 dark:text-emerald-400">
                        {emp.performanceScore}%
                      </td>
                      <td className="py-3 text-left whitespace-nowrap space-x-2 space-x-reverse">
                        {emp.canEvaluate ? (
                          <Link
                            href={`/hr/evaluations/new?employeeId=${emp.id}`}
                            className="inline-block px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
                          >
                            ⭐ تقييم
                          </Link>
                        ) : (
                          <span
                            title={emp.restrictionReason || ""}
                            className="inline-block px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-400 text-[11px] font-semibold"
                          >
                            تقييم المدير العام فقط
                          </span>
                        )}
                        <Link
                          href={`/hr/employees/${emp.id}`}
                          className="inline-block px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition"
                        >
                          المنحنى والملف
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            )}
          </section>

          {/* Recent Evaluations */}
          <section className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              أحدث التقييمات المسجلة ({data.recentEvaluations.length})
            </h2>
            {data.recentEvaluations.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                لا توجد تقييمات مسجلة حتى الآن.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {data.recentEvaluations.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-sm text-slate-900 dark:text-white">
                          {ev.employeeName}
                        </span>
                        <span className="mr-2 text-[11px] px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {ev.employeeRole}
                        </span>
                      </div>
                      <span className="text-xs font-bold text-amber-500">
                        {"⭐".repeat(ev.rating)} ({ev.rating}/5)
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300 line-clamp-2">
                      {ev.dailyNote}
                    </p>
                    <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                      <span>
                        بواسطة: {ev.evaluatorName} •{" "}
                        <span className="font-mono">{ev.evalDate}</span>
                      </span>
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/analytics/sales-analytics/evaluations/${ev.id}`}
                          className="text-sky-600 dark:text-sky-400 font-bold hover:underline"
                        >
                          معاينة
                        </Link>
                        {ev.canModify && (
                          <Link
                            href={`/analytics/sales-analytics/evaluations/${ev.id}/edit`}
                            className="text-amber-600 dark:text-amber-400 font-bold hover:underline"
                          >
                            تعديل
                          </Link>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
