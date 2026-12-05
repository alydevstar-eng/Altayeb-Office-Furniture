"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";

interface HrSummaryShowroom {
  id: number;
  name: string;
  address: string;
  employeesCount: number;
  roles: { roleKey: string; label: string; count: number }[];
}

export default function HrHubPage() {
  const router = useRouter();
  const [me, setMe] = useState<Employee | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [showrooms, setShowrooms] = useState<HrSummaryShowroom[]>([]);
  const [evalsCount, setEvalsCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (
      user.roleKey !== "gm" &&
      user.roleKey !== "hr" &&
      user.roleKey !== "sales_manager"
    ) {
      router.replace("/workspace");
      return;
    }
    setMe(user);

    const isHrOrGm = user.roleKey === "gm" || user.roleKey === "hr";
    Promise.all([
      fetch(`${API_URL}/api/employees`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      isHrOrGm
        ? fetch(`${API_URL}/api/org/hr-summary`, {
            headers: { Authorization: `Bearer ${token}` },
          })
        : Promise.resolve(null),
      isHrOrGm
        ? fetch(`${API_URL}/api/customers/analytics/hr-overview`, {
            headers: { Authorization: `Bearer ${token}` },
          })
        : Promise.resolve(null),
    ])
      .then(async ([empRes, srRes, hrRes]) => {
        if (empRes.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return;
        }
        const list: Employee[] = empRes.ok ? await empRes.json() : [];
        setEmployees(list);
        if (srRes && srRes.ok) {
          setShowrooms(await srRes.json());
        }
        if (hrRes && hrRes.ok) {
          const hrData = await hrRes.json();
          setEvalsCount(hrData?.recentEvaluations?.length ?? 0);
        }
      })
      .catch((err) =>
        setError(
          err instanceof Error ? err.message : "تعذر تحميل مركز الموارد البشرية",
        ),
      )
      .finally(() => setLoading(false));
  }, [router]);

  const isHrOrGm = me?.roleKey === "gm" || me?.roleKey === "hr";

  const cards = [
    {
      href: "/hr/employees",
      title:
        me?.roleKey === "sales_manager"
          ? "دليل فريق المبيعات"
          : "دليل الموظفين والكوادر",
      description: "استعراض الموظفين، البحث بالكود والرتبة، وتعديل الملفات والمرفقات",
      icon: "🧑‍💼",
      badge: `${employees.length} موظف`,
    },
    {
      href: "/hr/employees/new",
      title:
        me?.roleKey === "sales_manager"
          ? "إضافة موظف مبيعات"
          : "إنشاء موظف جديد",
      description: "تسجيل موظف جديد مع الصورة الشخصية والسيرة الذاتية وعقد العمل",
      icon: "➕",
      badge: "إضافة",
    },
    {
      href: "/hr/payroll/me",
      title: "مرتبي وكشف حسابي",
      description: "عرض راتبك الأساسي والبدلات والجزاءات والسلف وصافي المستحق شهريًا",
      icon: "🧮",
      badge: "شخصي",
    },
    {
      href: "/hr/my-attendance",
      title: "حضوري وإجازاتي",
      description:
        "متابعة سجل الحضور الشهري وطلب الإجازات ومتابعة حالة اعتمادها",
      icon: "🗓️",
      badge: "شخصي",
    },
    ...(isHrOrGm
      ? [
          {
            href: "/hr/attendance",
            title: "الحضور والغياب والإجازات الأسبوعية",
            description:
              "تسجيل حضور وغياب الموظفين وضبط أيام العمل والإجازات الأسبوعية للشركة",
            icon: "🗓️",
            badge: "حضور",
          },
          {
            href: "/hr/leaves",
            title: "طلبات الإجازات والاعتماد",
            description:
              "اعتماد أو رفض طلبات الإجازات المدفوعة وبدون الأجر ومتابعة أرصدتها",
            icon: "🌴",
            badge: "إجازات",
          },
          {
            href: "/hr/payroll",
            title: "المركز المالي للموظفين",
            description:
              "نظرة شاملة على الرواتب والجزاءات والخصومات والسلف وصافي المستحقات",
            icon: "💰",
            badge: "المرتبات",
          },
          {
            href: "/hr/payroll/adjustments",
            title: "الجزاءات والخصومات والمكافآت",
            description:
              "تسجيل الجزاءات والخصومات والمكافآت الشهرية وتحديد شهر التطبيق",
            icon: "⚖️",
            badge: "جزاءات",
          },
          {
            href: "/hr/payroll/payrolls",
            title: "مسير الرواتب الشهري",
            description:
              "توليد مسير الشهر تلقائيًا واعتماده وصرفه من الخزنة مع خصم السلف",
            icon: "🧾",
            badge: "مسير",
          },
          {
            href: "/hr/evaluations",
            title: "تقييمات HR ومنحنيات الأداء",
            description:
              "تقييم جميع الوظائف والرتب وتحليل منحنيات الأداء والعملاء",
            icon: "📈",
            badge: `${evalsCount} تقييم`,
          },
          {
            href: "/hr/evaluations/new",
            title: "إضافة تقييم موظف",
            description: "تقييم مباشر للموظفين والمديرين المصرح بتقييمهم",
            icon: "⭐",
            badge: "تقييم",
          },
          {
            href: "/hr/interviews",
            title: "المقابلات وفرص التعيين",
            description: "متابعة المتقدمين للعمل، حفظ السير الذاتية CV، وتقييمات المقابلات",
            icon: "📋",
            badge: "التوظيف",
          },
          {
            href: "/hr/interviews/new",
            title: "تسجيل مرشح / مقابلة جديدة",
            description: "إضافة متقدم جديد مع رفع ملف الـ CV وموعد وملاحظات المقابلة",
            icon: "📝",
            badge: "مرشح جديد",
          },
        ]
      : []),
    ...(me?.roleKey === "gm"
      ? [
          {
            href: "/hr/roles",
            title: "الرتب والنطاقات الوظيفية",
            description:
              "إدارة الرتب الوظيفية والصلاحيات وتحديد نطاق الراتب الإرشادي لكل رتبة",
            icon: "🛡️",
            badge: "GM",
          },
        ]
      : []),
  ];

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-sky-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2.5 max-w-2xl">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-sky-500/15 text-sky-300 border border-sky-500/30">
            <span>🎯</span>
            <span>مركز الموارد البشرية وشؤون الموظفين</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            إدارة الموظفين، التقييمات، وتوزيع المعارض
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            البوابة الرئيسية لإدارة الكوادر، متابعة توزيع الموظفين على الفروع والرتب، وتقييم الأداء الشهري واليومي.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            href="/hr/employees/new"
            className="px-4 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-black transition"
          >
            ➕ موظف جديد
          </Link>
          {isHrOrGm && (
            <Link
              href="/hr/evaluations/new"
              className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/15 transition"
            >
              ⭐ إضافة تقييم
            </Link>
          )}
        </div>
      </section>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <>
          <section className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-400">إجمالي الموظفين</div>
              <div className="text-2xl font-black text-sky-600 dark:text-sky-400 mt-1">
                {employees.length}
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-400">فريق المبيعات</div>
              <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                {
                  employees.filter(
                    (e) =>
                      e.roleKey === "sales" || e.roleKey === "sales_manager",
                  ).length
                }
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-400">الإنتاج والتسويق</div>
              <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
                {
                  employees.filter(
                    (e) =>
                      e.roleKey === "production" ||
                      e.roleKey === "marketing" ||
                      e.roleKey === "marketing_manager",
                  ).length
                }
              </div>
            </div>
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-400">التقييمات المسجلة</div>
              <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">
                {evalsCount}
              </div>
            </div>
          </section>

          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {cards.map((c) => (
              <Link
                key={c.href}
                href={c.href}
                className="group p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-400 shadow-xs hover:shadow-md transition flex items-start gap-4"
              >
                <div className="h-12 w-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-2xl shrink-0 group-hover:scale-105 transition-transform">
                  {c.icon}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-slate-900 dark:text-white group-hover:text-sky-600 dark:group-hover:text-sky-400 transition">
                      {c.title}
                    </h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 shrink-0">
                      {c.badge}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {c.description}
                  </p>
                </div>
              </Link>
            ))}
          </section>

          {showrooms.length > 0 && (
            <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {showrooms.map((sr) => (
                <div
                  key={sr.id}
                  className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        🏢 {sr.name}
                      </div>
                      <div className="text-xs text-slate-400">{sr.address}</div>
                    </div>
                    <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                      {sr.employeesCount} موظف
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {sr.roles.map((r) => (
                      <span
                        key={r.roleKey}
                        className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold"
                      >
                        {r.label}: {r.count}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          )}
        </>
      )}
    </main>
  );
}
