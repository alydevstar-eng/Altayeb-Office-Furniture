"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { ImageLightbox } from "@/components/ImageLightbox";
import { PrintHeader } from "@/components/PrintHeader";
import {
  EmployeePerformanceCurve,
  type PerformancePoint,
  type PerformanceSummary,
} from "@/components/PerformanceCharts";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  getMediaViewUrl,
  type PayrollRecord,
  type SalaryAdjustment,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";

interface EmpPayrollStatement {
  period: string;
  summary: {
    baseSalary: number;
    allowances: number;
    bonuses: number;
    deductions: number;
    advancesOutstanding: number;
    totalPaidLifetime: number;
    payrollsCount: number;
    currentNet: number;
  };
  adjustments: SalaryAdjustment[];
  payrolls: PayrollRecord[];
  currentPayroll: PayrollRecord | null;
}

const PAYROLL_STATUS: Record<string, { label: string; cls: string }> = {
  draft: {
    label: "مسودة",
    cls: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  },
  paid: {
    label: "مدفوع",
    cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
  cancelled: {
    label: "ملغي",
    cls: "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  },
};

const MONTHS_AR = [
  "يناير",
  "فبراير",
  "مارس",
  "أبريل",
  "مايو",
  "يونيو",
  "يوليو",
  "أغسطس",
  "سبتمبر",
  "أكتوبر",
  "نوفمبر",
  "ديسمبر",
];

function money(value: number | null | undefined): string {
  return Number(value || 0).toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function formatPeriod(period: string): string {
  const [year, month] = period.split("-");
  const label = MONTHS_AR[Number(month) - 1];
  return label ? `${label} ${year}` : period;
}

interface EmpEvaluation {
  id: number;
  evalDate: string;
  rating: number;
  dailyNote: string;
  evaluatorName: string;
}

interface EmpPerformance {
  isGmExempt: boolean;
  summary: PerformanceSummary;
  timeline: PerformancePoint[];
}

function EmployeeViewContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [target, setTarget] = useState<Employee | null>(null);
  const [evaluations, setEvaluations] = useState<EmpEvaluation[]>([]);
  const [performance, setPerformance] = useState<EmpPerformance | null>(null);
  const [empInvoices, setEmpInvoices] = useState<
    {
      id: number;
      invoiceNumber: string;
      customerName: string;
      invoiceDate: string;
      status: string;
      totalAmount: number;
      paidAmount: number;
      remainingAmount: number;
    }[]
  >([]);
  const [empAdvances, setEmpAdvances] = useState<
    {
      id: number;
      advanceNumber: string;
      treasuryName: string | null;
      currency: string;
      amount: number;
      paidAmount: number;
      remainingAmount: number;
      status: string;
      advanceDate: string;
      dueDate: string | null;
      reason: string | null;
    }[]
  >([]);
  const [advSummary, setAdvSummary] = useState({
    count: 0,
    totalDisbursed: 0,
    totalPaid: 0,
    totalRemaining: 0,
  });
  const [empInterview, setEmpInterview] = useState<{
    id: number;
    interviewDate: string | null;
    status: string;
    rating: number | null;
    notes: string | null;
    formTitle: string | null;
    formAnswers: Record<string, unknown> | null;
    sourceType?: "form" | "manual";
    hasInterview?: boolean;
  } | null>(null);
  const [payroll, setPayroll] = useState<EmpPayrollStatement | null>(null);
  const [currentUser, setCurrentUser] = useState<Employee | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    const viewer = getStoredEmployee();
    setCurrentUser(viewer);
    const canViewPayroll =
      viewer?.roleKey === "gm" || viewer?.roleKey === "hr";

    async function load() {
      try {
        const [res, evRes, perfRes, invRes, advRes, intRes, payrollRes] =
          await Promise.all([
          fetch(`${API_URL}/api/employees/${params.id}`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch(`${API_URL}/api/employees/${params.id}/evaluations`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch(`${API_URL}/api/employees/${params.id}/performance`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch(`${API_URL}/api/invoices?employeeId=${params.id}`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch(`${API_URL}/api/treasury/advances?employeeId=${params.id}`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch(`${API_URL}/api/employees/${params.id}/interview`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          canViewPayroll
            ? fetch(`${API_URL}/api/payroll/employees/${params.id}/statement`, {
                headers: { Authorization: `Bearer ${token}` },
              })
            : Promise.resolve(null),
        ]);
        if (res.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return;
        }
        if (res.status === 403) {
          throw new Error("ليس لديك صلاحية معاينة بيانات الموظفين");
        }
        if (!res.ok) {
          throw new Error("تعذر العثور على بيانات الموظف");
        }
        setTarget(await res.json());
        if (evRes.ok) {
          setEvaluations(await evRes.json());
        }
        if (perfRes.ok) {
          setPerformance(await perfRes.json());
        }
        if (invRes.ok) {
          setEmpInvoices(await invRes.json());
        }
        if (advRes.ok) {
          const advData = await advRes.json();
          setEmpAdvances(Array.isArray(advData.items) ? advData.items : []);
          if (advData.summary) {
            setAdvSummary(advData.summary);
          }
        }
        if (intRes.ok) {
          const intData = await intRes.json().catch(() => null);
          if (intData && intData.id) setEmpInterview(intData);
        }
        if (payrollRes && payrollRes.ok) {
          setPayroll(await payrollRes.json().catch(() => null));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "خطأ غير متوقع");
      } finally {
        setLoading(false);
      }
    }

    void load();
  }, [params.id, router]);

  async function handleConfirmDelete() {
    const token = getStoredToken();
    if (!token || !target) return;

    setDeleting(true);
    try {
      const res = await fetch(`${API_URL}/api/employees/${target.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || "فشل حذف الموظف");
      }
      router.push("/workspace");
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حذف الموظف");
      setDeleteOpen(false);
    } finally {
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-16 text-center text-slate-500 dark:text-slate-400 text-sm">
        جاري تحميل ملف الموظف...
      </main>
    );
  }

  if (error || !target) {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-16 space-y-4">
        <AlertBanner type="error" message={error || "الموظف غير موجود"} />
        <Link
          href="/workspace"
          className="inline-block text-sm font-semibold text-amber-600 dark:text-amber-400 hover:underline"
        >
          ← العودة لمساحة العمل
        </Link>
      </main>
    );
  }

  const canViewFinance =
    currentUser?.roleKey === "gm" || currentUser?.roleKey === "hr";
  const pendingAdjustments =
    payroll?.adjustments.filter((a) => a.status === "pending") ?? [];
  const recentPayrolls = payroll?.payrolls.slice(0, 5) ?? [];
  const navItems = [
    { href: "#profile", label: "👤 البيانات الأساسية" },
    ...(canViewFinance ? [{ href: "#finance", label: "💰 المركز المالي" }] : []),
    ...(["sales", "sales_manager", "gm"].includes(target.roleKey)
      ? [{ href: "#invoices", label: "🧾 الفواتير" }]
      : []),
    { href: "#performance", label: "📈 الأداء" },
    { href: "#evaluations", label: "⭐ التقييمات" },
    { href: "#advances", label: "💸 السلف" },
    ...(empInterview ? [{ href: "#interview", label: "🎤 المقابلة" }] : []),
  ];

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <PrintHeader title={`ملف الموظف: ${target.fullName}`} subtitle={`${target.role} • ${target.department}`} />
      <nav className="no-print flex flex-wrap items-center gap-2 text-[11px] font-bold">
        {navItems.map((item) => (
          <a
            key={item.href}
            href={item.href}
            className="px-3 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-amber-100 dark:hover:bg-amber-950/60 transition"
          >
            {item.label}
          </a>
        ))}
      </nav>
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            معاينة بيانات الموظف
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            عرض تفصيلي لملف الموظف ومرفقاته وصلاحياته
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(currentUser?.roleKey === "gm" || currentUser?.roleKey === "hr") && (
            <Link
              href={`/hr/advances?employeeId=${target.id}&new=1`}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition"
            >
              💸 تسجيل سلفة
            </Link>
          )}
          {currentUser?.roleKey === "gm" || currentUser?.roleKey === "hr" ? (
            <Link
              href={`/hr/payroll/employees/${target.id}`}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition"
            >
              💰 كشف الراتب
            </Link>
          ) : null}
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
          >
            🖨️ طباعة ملف الموظف
          </button>
          <Link
            href="/workspace"
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold transition"
          >
            العودة
          </Link>
          <Link
            href={`/hr/employees/${target.id}/edit`}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition"
          >
            تعديل البيانات
          </Link>
          {currentUser?.id !== target.id && (
            <button
              onClick={() => setDeleteOpen(true)}
              className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition"
            >
              حذف الموظف
            </button>
          )}
        </div>
      </div>

      <section id="profile" className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 sm:p-8 space-y-6 scroll-mt-24">
        <div className="flex items-center gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
          {target.avatarUrl ? (
            <button
              type="button"
              onClick={() => setLightboxSrc(target.avatarUrl!)}
              className="group relative h-16 w-16 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0"
              title="اضغط لتكبير الصورة"
            >
              <img
                src={target.avatarUrl}
                alt={target.fullName}
                className="h-full w-full object-cover group-hover:scale-105 transition-transform"
              />
              <span className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white text-[10px] font-bold">
                🔍
              </span>
            </button>
          ) : (
            <div className="h-16 w-16 rounded-2xl bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-black text-2xl flex items-center justify-center shrink-0">
              {target.fullName.charAt(0)}
            </div>
          )}
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              {target.fullName}
            </h2>
            <span className="inline-block mt-1 px-3 py-0.5 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
              {target.role}
            </span>
            {target.employeeCode && (
              <span className="inline-block mr-2 mt-1 px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                {target.employeeCode}
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              اسم المستخدم
            </div>
            <div className="font-mono font-bold text-slate-900 dark:text-white mt-1">
              {target.username}
            </div>
          </div>
          {["sales", "sales_manager", "gm"].includes(target.roleKey) && (
            <div className="p-4 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800">
              <div className="text-xs text-sky-700 dark:text-sky-300 font-bold">
                🧾 الفواتير والمبيعات المحققة
              </div>
              <div className="font-black text-slate-900 dark:text-white mt-1">
                {target.invoicesCount ?? 0} فاتورة •{" "}
                <span className="text-emerald-600 dark:text-emerald-400">
                  {(target.invoicesTotal ?? 0).toLocaleString()} ج.م
                </span>
              </div>
            </div>
          )}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              المعرض
            </div>
            <div className="font-semibold text-slate-900 dark:text-white mt-1">
              {target.showroomName || target.department}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              رقم الهاتف
            </div>
            <div className="font-semibold text-slate-900 dark:text-white mt-1">
              {target.phone || "غير مسجل"}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              البريد الإلكتروني
            </div>
            <div className="font-semibold text-slate-900 dark:text-white mt-1">
              {target.email || "غير مسجل"}
            </div>
          </div>
        </div>

        {target.baseSalary !== undefined && (
          <div className="p-5 rounded-2xl bg-gradient-to-br from-emerald-50 to-sky-50 dark:from-emerald-950/30 dark:to-sky-950/20 border border-emerald-200 dark:border-emerald-900 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                💰 بيانات الراتب والبدلات
              </h3>
              <Link
                href={`/hr/payroll/employees/${target.id}`}
                className="text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:underline"
              >
                عرض كشف الحساب المالي ←
              </Link>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-white/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500 dark:text-slate-400">
                  الراتب الأساسي
                </div>
                <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5">
                  {(target.baseSalary ?? 0).toLocaleString("en-US")} ج.م
                </div>
              </div>
              <div className="p-3 rounded-xl bg-white/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500 dark:text-slate-400">البدلات</div>
                <div className="text-lg font-black text-sky-600 dark:text-sky-400 mt-0.5">
                  {(target.salaryAllowances ?? 0).toLocaleString("en-US")} ج.م
                </div>
              </div>
              <div className="p-3 rounded-xl bg-white/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500 dark:text-slate-400">
                  الإجمالي قبل الخصم
                </div>
                <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {(
                    (target.baseSalary ?? 0) + (target.salaryAllowances ?? 0)
                  ).toLocaleString("en-US")}{" "}
                  ج.م
                </div>
              </div>
              <div className="p-3 rounded-xl bg-white/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                <div className="text-slate-500 dark:text-slate-400">
                  تاريخ التعيين
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white mt-1">
                  {target.hireDate || "غير مسجل"}
                </div>
              </div>
            </div>
            {target.salaryNotes && (
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                ملاحظات: {target.salaryNotes}
              </div>
            )}
          </div>
        )}

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
            الوثائق والمرفقات
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                السيرة الذاتية (CV)
              </span>
              {target.cvUrl ? (
                <a
                  href={getMediaViewUrl(target.cvUrl)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline"
                >
                  عرض / تحميل ↗
                </a>
              ) : (
                <span className="text-xs text-slate-400">غير مرفقة</span>
              )}
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                عقد العمل
              </span>
              {target.contractUrl ? (
                <a
                  href={getMediaViewUrl(target.contractUrl)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline"
                >
                  عرض / تحميل ↗
                </a>
              ) : (
                <span className="text-xs text-slate-400">غير مرفق</span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Employee Financial Center */}
      {canViewFinance && (
        <section
          id="finance"
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 sm:p-8 space-y-5 scroll-mt-24"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                💰 المركز المالي للموظف
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                ملخص الراتب والبدلات والجزاءات والسلف وصافي المستحق
                {payroll ? ` • فترة ${formatPeriod(payroll.period)}` : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/hr/payroll/employees/${target.id}`}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition"
              >
                📄 كشف الحساب الكامل
              </Link>
              <Link
                href="/hr/payroll/adjustments"
                className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition"
              >
                ⚖️ جزاء / خصم / مكافأة
              </Link>
              <Link
                href="/hr/payroll/payrolls"
                className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold transition"
              >
                🧾 مسير الرواتب
              </Link>
            </div>
          </div>

          {!payroll ? (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-500">
              تعذر تحميل بيانات المركز المالي لهذا الموظف. يمكنك فتح كشف الحساب الكامل
              أو المحاولة لاحقًا.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3">
                  <div className="text-[11px] text-slate-500">الراتب الأساسي</div>
                  <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5">
                    {money(payroll.summary.baseSalary)}
                  </div>
                </div>
                <div className="rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900 p-3">
                  <div className="text-[11px] text-sky-700 dark:text-sky-300">البدلات</div>
                  <div className="text-lg font-black text-sky-700 dark:text-sky-300 mt-0.5">
                    {money(payroll.summary.allowances)}
                  </div>
                </div>
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-3">
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-300">
                    مكافآت الشهر
                  </div>
                  <div className="text-lg font-black text-emerald-700 dark:text-emerald-300 mt-0.5">
                    {money(payroll.summary.bonuses)}
                  </div>
                </div>
                <div className="rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 p-3">
                  <div className="text-[11px] text-rose-700 dark:text-rose-300">
                    جزاءات وخصومات
                  </div>
                  <div className="text-lg font-black text-rose-700 dark:text-rose-300 mt-0.5">
                    {money(payroll.summary.deductions)}
                  </div>
                </div>
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 p-3">
                  <div className="text-[11px] text-amber-700 dark:text-amber-300">
                    متبقي السلف
                  </div>
                  <div className="text-lg font-black text-amber-700 dark:text-amber-300 mt-0.5">
                    {money(payroll.summary.advancesOutstanding)}
                  </div>
                </div>
                <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900 p-3">
                  <div className="text-[11px] text-indigo-700 dark:text-indigo-300">
                    صافي المستحق
                  </div>
                  <div className="text-lg font-black text-indigo-700 dark:text-indigo-300 mt-0.5">
                    {money(
                      payroll.currentPayroll
                        ? payroll.currentPayroll.netSalary
                        : payroll.summary.currentNet,
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-black text-slate-900 dark:text-white">
                      🧾 مسير الشهر الحالي
                    </h4>
                    {payroll.currentPayroll && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          PAYROLL_STATUS[payroll.currentPayroll.status]?.cls || ""
                        }`}
                      >
                        {PAYROLL_STATUS[payroll.currentPayroll.status]?.label ||
                          payroll.currentPayroll.status}
                      </span>
                    )}
                  </div>
                  {payroll.currentPayroll ? (
                    <div className="space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">الفترة</span>
                        <span className="font-bold">
                          {formatPeriod(payroll.currentPayroll.period)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">خصم السلف</span>
                        <span className="font-bold text-amber-600">
                          {money(payroll.currentPayroll.advanceDeduction)} ج.م
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">إجمالي الخصومات</span>
                        <span className="font-bold text-rose-600">
                          {money(payroll.currentPayroll.totalDeductions)} ج.م
                        </span>
                      </div>
                      <div className="flex items-center justify-between border-t border-dashed border-slate-200 dark:border-slate-700 pt-1.5">
                        <span className="font-bold text-emerald-700 dark:text-emerald-300">
                          الصافي
                        </span>
                        <span className="font-black text-emerald-700 dark:text-emerald-300">
                          {money(payroll.currentPayroll.netSalary)} ج.م
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      لم يتم إنشاء مسير راتب لهذا الشهر بعد. القيم المعروضة تقديرية
                      بناءً على الراتب والجزاءات المسجلة.
                    </p>
                  )}
                  <div className="text-[11px] text-slate-400">
                    إجمالي المصروف تاريخيًا:{" "}
                    <span className="font-bold text-slate-600 dark:text-slate-300">
                      {money(payroll.summary.totalPaidLifetime)} ج.م
                    </span>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-black text-slate-900 dark:text-white">
                      ⚖️ جزاءات وخصومات معلقة ({pendingAdjustments.length})
                    </h4>
                    <Link
                      href="/hr/payroll/adjustments"
                      className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline"
                    >
                      إدارة ←
                    </Link>
                  </div>
                  {pendingAdjustments.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      لا توجد جزاءات أو مكافآت معلقة لهذا الموظف.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {pendingAdjustments.slice(0, 6).map((adj) => (
                        <div
                          key={adj.id}
                          className="flex items-center justify-between gap-2 text-xs rounded-lg bg-slate-50 dark:bg-slate-950 px-2.5 py-2"
                        >
                          <div className="min-w-0">
                            <div className="font-bold truncate">{adj.title}</div>
                            <div className="text-[10px] text-slate-400">
                              {adj.kindLabel} • {formatPeriod(adj.applyMonth)}
                            </div>
                          </div>
                          <span
                            className={`font-black shrink-0 ${
                              adj.kind === "bonus"
                                ? "text-emerald-600"
                                : "text-rose-600"
                            }`}
                          >
                            {adj.kind === "bonus" ? "+" : "-"}
                            {money(adj.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h4 className="text-xs font-black text-slate-900 dark:text-white">
                    📅 آخر مسيرات الرواتب ({payroll.payrolls.length})
                  </h4>
                  <Link
                    href={`/hr/payroll/employees/${target.id}`}
                    className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    عرض السجل الكامل ←
                  </Link>
                </div>
                {recentPayrolls.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    لا توجد مسيرات رواتب مسجلة لهذا الموظف حتى الآن.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-right">
                      <thead className="text-slate-500">
                        <tr className="border-b border-slate-200 dark:border-slate-800">
                          <th className="py-2 px-2">الفترة</th>
                          <th className="py-2 px-2">الأساسي</th>
                          <th className="py-2 px-2">البدلات</th>
                          <th className="py-2 px-2">الخصومات</th>
                          <th className="py-2 px-2">الصافي</th>
                          <th className="py-2 px-2">الحالة</th>
                        </tr>
                      </thead>
                      <tbody>
                        {recentPayrolls.map((p) => (
                          <tr
                            key={p.id}
                            className="border-b border-slate-100 dark:border-slate-800/60"
                          >
                            <td className="py-2 px-2 font-bold">
                              {formatPeriod(p.period)}
                            </td>
                            <td className="py-2 px-2">{money(p.baseSalary)}</td>
                            <td className="py-2 px-2">{money(p.allowances)}</td>
                            <td className="py-2 px-2 text-rose-600">
                              {money(p.totalDeductions)}
                            </td>
                            <td className="py-2 px-2 font-black text-emerald-600">
                              {money(p.netSalary)}
                            </td>
                            <td className="py-2 px-2">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  PAYROLL_STATUS[p.status]?.cls || ""
                                }`}
                              >
                                {PAYROLL_STATUS[p.status]?.label || p.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {/* Dedicated Employee Invoices Section */}
      {["sales", "sales_manager", "gm"].includes(target.roleKey) && (
        <section id="invoices" className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 sm:p-8 space-y-4 scroll-mt-24">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                🧾 سجل فواتير الموظف بالتفصيل ({empInvoices.length})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                متابعة فواتير الموظف، المبالغ المحصلة، والمتبقي، والانتقال إلى صفحة فواتيره الكاملة
              </p>
            </div>
            <Link
              href={`/hr/employees/${target.id}/invoices`}
              className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-black transition"
            >
              عرض كل فواتير الموظف ←
            </Link>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-400">عدد الفواتير</div>
              <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5">
                {empInvoices.length}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-400">إجمالي المبيعات</div>
              <div className="text-lg font-black text-sky-600 dark:text-sky-400 mt-0.5">
                {empInvoices
                  .filter((i) => i.status !== "cancelled")
                  .reduce((s, i) => s + i.totalAmount, 0)
                  .toLocaleString()}{" "}
                ج.م
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-400">المقدم المحصّل</div>
              <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                {empInvoices
                  .filter((i) => i.status !== "cancelled")
                  .reduce((s, i) => s + i.paidAmount, 0)
                  .toLocaleString()}{" "}
                ج.م
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-400">المتبقي</div>
              <div className="text-lg font-black text-amber-600 dark:text-amber-400 mt-0.5">
                {empInvoices
                  .filter((i) => i.status !== "cancelled")
                  .reduce((s, i) => s + i.remainingAmount, 0)
                  .toLocaleString()}{" "}
                ج.م
              </div>
            </div>
          </div>

          {empInvoices.length === 0 ? (
            <p className="text-xs text-slate-400">
              لا توجد فواتير مسجلة لهذا الموظف حتى الآن.
            </p>
          ) : (
            <div className="space-y-2">
              {empInvoices.slice(0, 5).map((inv) => (
                <div
                  key={inv.id}
                  className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-mono font-black text-sky-600 dark:text-sky-400">
                      {inv.invoiceNumber}
                    </span>
                    <span className="mx-2 font-bold text-slate-900 dark:text-white">
                      {inv.customerName}
                    </span>
                    <span className="text-slate-400">• {inv.invoiceDate}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-black text-emerald-600">
                      {inv.totalAmount.toLocaleString()} ج.م
                    </span>
                    <Link
                      href={`/crm/invoices/${inv.id}`}
                      className="px-3 py-1 rounded-lg bg-slate-900 dark:bg-slate-800 text-white font-bold"
                    >
                      معاينة 👁️
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Performance Curves & Charts */}
      {performance && (
        <section id="performance" className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 sm:p-8 space-y-4 scroll-mt-24">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                منحنى الأداء العام (العملاء والتقييمات)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                تحليل مستوى أداء الموظف بناءً على عدد عملائه ومتوسط تقييماته اليومية
              </p>
            </div>
            {(() => {
              const canEval =
                target.roleKey !== "gm" &&
                currentUser?.id !== target.id &&
                (currentUser?.roleKey === "gm" ||
                  (currentUser?.roleKey === "hr" &&
                    target.roleKey !== "hr") ||
                  (currentUser?.roleKey === "sales_manager" &&
                    target.roleKey === "sales"));
              if (!canEval) return null;
              const href =
                currentUser?.roleKey === "sales_manager"
                  ? `/analytics/sales-analytics/evaluations/new?employeeId=${target.id}`
                  : `/hr/evaluations/new?employeeId=${target.id}`;
              return (
                <Link
                  href={href}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
                >
                  ⭐ إضافة تقييم للموظف
                </Link>
              );
            })()}
          </div>

          {performance.isGmExempt ? (
            <div className="p-5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs sm:text-sm text-amber-800 dark:text-amber-200 font-semibold">
              المدير العام هو الرتبة الوحيدة في النظام التي لا تخضع للتقييمات.
            </div>
          ) : (
            <EmployeePerformanceCurve
              summary={performance.summary}
              timeline={performance.timeline}
            />
          )}
        </section>
      )}

      {/* Employee Evaluations & Daily Notes */}
      <section id="evaluations" className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 sm:p-8 space-y-4 scroll-mt-24">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            التقييمات والملاحظات اليومية ({evaluations.length})
          </h3>
          {evaluations.length > 0 && (
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
              ⭐ المتوسط:{" "}
              {(
                evaluations.reduce((s, e) => s + e.rating, 0) /
                evaluations.length
              ).toFixed(1)}{" "}
              / 5
            </span>
          )}
        </div>
        {evaluations.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            لا توجد تقييمات يومية مسجلة لهذا الموظف حتى الآن.
          </p>
        ) : (
          <div className="space-y-3">
            {evaluations.map((ev) => (
              <div
                key={ev.id}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-amber-500">
                    {"⭐".repeat(ev.rating)} ({ev.rating}/5)
                  </span>
                  <span className="text-slate-400 font-mono">{ev.evalDate}</span>
                </div>
                <p className="text-sm text-slate-800 dark:text-slate-200">
                  {ev.dailyNote}
                </p>
                <div className="text-[11px] text-slate-400">
                  بواسطة: {ev.evaluatorName}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section id="advances" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 scroll-mt-24">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-black text-slate-900 dark:text-white">
            💸 سجل السلفيات والسداد لهذا الموظف
          </h2>
          {(currentUser?.roleKey === "gm" || currentUser?.roleKey === "hr") && (
            <div className="flex flex-wrap items-center gap-2">
              {advSummary.totalRemaining > 0 && (
                <Link
                  href={`/hr/advances?bulkEmployeeId=${target.id}`}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
                >
                  💰 تسديد الكل دفعة واحدة
                </Link>
              )}
              <Link
                href={`/hr/advances?employeeId=${target.id}&new=1`}
                className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition"
              >
                + صرف سلفة جديدة
              </Link>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
            <p className="text-[11px] text-slate-500">عدد السلفيات</p>
            <p className="text-lg font-black text-slate-900 dark:text-white">{advSummary.count}</p>
          </div>
          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 p-3">
            <p className="text-[11px] text-amber-700 dark:text-amber-400">إجمالي المنصرف</p>
            <p className="text-lg font-black text-amber-700 dark:text-amber-300">
              {Number(advSummary.totalDisbursed || 0).toLocaleString()} ج.م
            </p>
          </div>
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 p-3">
            <p className="text-[11px] text-emerald-700 dark:text-emerald-400">إجمالي المسدد</p>
            <p className="text-lg font-black text-emerald-700 dark:text-emerald-300">
              {Number(advSummary.totalPaid || 0).toLocaleString()} ج.م
            </p>
          </div>
          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/30 p-3">
            <p className="text-[11px] text-rose-700 dark:text-rose-400">المتبقي على الموظف</p>
            <p className="text-lg font-black text-rose-700 dark:text-rose-300">
              {Number(advSummary.totalRemaining || 0).toLocaleString()} ج.م
            </p>
          </div>
        </div>

        {empAdvances.length === 0 ? (
          <p className="text-xs text-slate-500">لا توجد سلفيات مسجلة لهذا الموظف.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 px-2">رقم السلفة</th>
                  <th className="py-2 px-2">التاريخ</th>
                  <th className="py-2 px-2">الخزينة</th>
                  <th className="py-2 px-2">المبلغ</th>
                  <th className="py-2 px-2">المسدد</th>
                  <th className="py-2 px-2">المتبقي</th>
                  <th className="py-2 px-2">الحالة</th>
                  <th className="py-2 px-2">السبب</th>
                </tr>
              </thead>
              <tbody>
                {empAdvances.map((adv) => (
                  <tr key={adv.id} className="border-b border-slate-100 dark:border-slate-800/60">
                    <td className="py-2 px-2 font-bold">{adv.advanceNumber}</td>
                    <td className="py-2 px-2">{adv.advanceDate?.slice(0, 10)}</td>
                    <td className="py-2 px-2">{adv.treasuryName || "—"}</td>
                    <td className="py-2 px-2 font-bold">
                      {Number(adv.amount).toLocaleString()} {adv.currency === "USD" ? "$" : "ج.م"}
                    </td>
                    <td className="py-2 px-2 text-emerald-600 dark:text-emerald-400 font-bold">
                      {Number(adv.paidAmount).toLocaleString()}
                    </td>
                    <td className="py-2 px-2 text-rose-600 dark:text-rose-400 font-bold">
                      {Number(adv.remainingAmount).toLocaleString()}
                    </td>
                    <td className="py-2 px-2">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800">
                        {adv.status === "paid"
                          ? "مكتملة السداد"
                          : adv.status === "partially_paid"
                            ? "سداد جزئي"
                            : "نشطة"}
                      </span>
                    </td>
                    <td className="py-2 px-2 text-slate-500">{adv.reason || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {empInterview && (
        <section id="interview" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 scroll-mt-24">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-black text-slate-900 dark:text-white">
              🎤 سجل المقابلة الشخصية (الإنترفيو)
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/hr/employees/${target.id}/interview`}
                className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition"
              >
                📋 صفحة إجابات الفورم والمقابلة ↗
              </Link>
              {(currentUser?.roleKey === "gm" || currentUser?.roleKey === "hr") && (
                <Link
                  href={`/hr/interviews/${empInterview.id}`}
                  className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  ملف المتقدم ↗
                </Link>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 p-3">
              <div className="text-slate-500">مصدر التقديم</div>
              <div className="font-bold text-indigo-700 dark:text-indigo-300 mt-1">
                {empInterview.formTitle
                  ? `📝 فورم: ${empInterview.formTitle}`
                  : "✍️ إضافة يدوية في الموارد البشرية"}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
              <div className="text-slate-500">حالة المقابلة</div>
              <div className="font-bold mt-1">
                {empInterview.hasInterview
                  ? `✅ تمت المقابلة (${empInterview.interviewDate || "بدون تاريخ"})`
                  : "⏳ لم تُسجل مقابلة"}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
              <div className="text-slate-500">تقييم المقابلة</div>
              <div className="font-bold text-amber-500 mt-1">
                {empInterview.rating
                  ? `${"⭐".repeat(empInterview.rating)} (${empInterview.rating}/5)`
                  : "غير مقيم"}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
              <div className="text-slate-500">الحالة</div>
              <div className="font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                {empInterview.status}
              </div>
            </div>
          </div>

          {empInterview.notes && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-1">
              <div className="text-xs font-bold text-slate-400">ملاحظات وأداء المقابلة</div>
              <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-line">
                {empInterview.notes}
              </p>
            </div>
          )}

          {empInterview.formAnswers && Object.keys(empInterview.formAnswers).length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                📋 إجابات استمارة التقديم {empInterview.formTitle ? `(${empInterview.formTitle})` : ""}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {Object.entries(empInterview.formAnswers).map(([k, v]) => (
                  <div
                    key={k}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                  >
                    <div className="text-[11px] text-slate-500">{k}</div>
                    <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                      {v && typeof v === "object" && "url" in v ? (
                        <a
                          href={getMediaViewUrl((v as { url: string }).url)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-amber-600 dark:text-amber-400 hover:underline"
                        >
                          📎 {(v as { name?: string }).name || "عرض الملف المرفق"} ↗
                        </a>
                      ) : Array.isArray(v) ? (
                        v.join("، ")
                      ) : (
                        String(v || "—")
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      <ImageLightbox
        src={lightboxSrc}
        alt={target.fullName}
        onClose={() => setLightboxSrc(null)}
      />

      <ConfirmDeleteModal
        open={deleteOpen}
        title="تأكيد حذف الموظف"
        message={`هل أنت متأكد من حذف الموظف "${target.fullName}" (${target.username})؟ لا يمكن التراجع عن هذا الإجراء.`}
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteOpen(false)}
      />
    </main>
  );
}

export default function EmployeeViewPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-4xl mx-auto px-4 sm:px-6 py-16 text-center text-slate-500 dark:text-slate-400 text-sm">
          جاري التحميل...
        </main>
      }
    >
      <EmployeeViewContent />
    </Suspense>
  );
}
