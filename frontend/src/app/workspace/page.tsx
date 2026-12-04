"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { KpiCard, KpiGrid } from "@/components/KpiCard";
import {
  API_URL,
  clearStoredAuth,
  type Customer,
  type Employee,
  getStoredToken,
} from "@/lib/api";

interface QuickMetric {
  label: string;
  value: number | string;
  accent?: string;
  icon?: string;
  trend?: "up" | "down" | "neutral";
  trendLabel?: string;
}

interface LiveData {
  todayInvoices: number;
  todaySales: number;
  pendingInvoices: number;
  lowStockCount: number;
  recentInvoices: { id: number; invoiceNumber: string; customerName: string; totalAmount: number; status: string }[];
  lowStockItems: { name: string; warehouseName: string; quantity: number }[];
}

interface QuickLinkCard {
  href: string;
  title: string;
  description: string;
  icon: string;
  group: string;
}

export default function WorkspacePage() {
  const router = useRouter();
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [metrics, setMetrics] = useState<QuickMetric[]>([]);
  const [liveData, setLiveData] = useState<LiveData | null>(null);
  const [loading, setLoading] = useState(true);
  const [liveLoading, setLiveLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("");
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);

  const loadWorkspace = useCallback(async () => {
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

      if (!meRes.ok) {
        throw new Error("تعذر التحقق من جلسة الموظف");
      }

      const me: Employee = await meRes.json();
      setEmployee(me);

      const authHeaders = { Authorization: `Bearer ${token}` };

      if (me.roleKey === "gm") {
        const [sysRes, anaRes, prodRes, catRes] = await Promise.all([
          fetch(`${API_URL}/api/system/status`, { headers: authHeaders }),
          fetch(`${API_URL}/api/customers/analytics/summary`, {
            headers: authHeaders,
          }),
          fetch(`${API_URL}/api/products`, { headers: authHeaders }),
          fetch(`${API_URL}/api/products/categories`, { headers: authHeaders }),
        ]);
        const sys = sysRes.ok ? await sysRes.json() : null;
        const ana = anaRes.ok ? await anaRes.json() : null;
        const prods = prodRes.ok ? await prodRes.json() : [];
        const cats = catRes.ok ? await catRes.json() : [];
        setMetrics([
          { label: "إجمالي الموظفين", value: sys?.stats?.employees ?? "—" },
          {
            label: "إجمالي العملاء",
            value: sys?.stats?.customers ?? "—",
            accent: "text-sky-600 dark:text-sky-400",
          },
          {
            label: "المنتجات / الأقسام",
            value: `${prods.length} / ${cats.length}`,
            accent: "text-indigo-600 dark:text-indigo-400",
          },
          {
            label: "عملاء اليوم",
            value: ana?.dailyAdded?.length ?? 0,
            accent: "text-emerald-600 dark:text-emerald-400",
          },
          {
            label: "ملاحظات اليوم",
            value: ana?.dailyNotes?.length ?? 0,
            accent: "text-amber-600 dark:text-amber-400",
          },
        ]);
      } else if (me.roleKey === "hr") {
        const [empRes, hrRes] = await Promise.all([
          fetch(`${API_URL}/api/employees`, { headers: authHeaders }),
          fetch(`${API_URL}/api/customers/analytics/hr-overview`, {
            headers: authHeaders,
          }),
        ]);
        const list: Employee[] = empRes.ok ? await empRes.json() : [];
        const hrData = hrRes.ok ? await hrRes.json() : null;
        setMetrics([
          { label: "إجمالي الموظفين", value: list.length },
          {
            label: "فريق المبيعات",
            value: list.filter(
              (e) => e.roleKey === "sales" || e.roleKey === "sales_manager",
            ).length,
            accent: "text-sky-600 dark:text-sky-400",
          },
          {
            label: "الإنتاج والتسويق",
            value: list.filter(
              (e) =>
                e.roleKey === "production" ||
                e.roleKey === "marketing" ||
                e.roleKey === "marketing_manager",
            ).length,
            accent: "text-emerald-600 dark:text-emerald-400",
          },
          {
            label: "التقييمات المسجلة",
            value: hrData?.recentEvaluations?.length ?? 0,
            accent: "text-amber-600 dark:text-amber-400",
          },
        ]);
      } else if (me.roleKey === "production") {
        const [prodRes, bunRes, catRes] = await Promise.all([
          fetch(`${API_URL}/api/products`, { headers: authHeaders }),
          fetch(`${API_URL}/api/products/bundles`, { headers: authHeaders }),
          fetch(`${API_URL}/api/products/categories`, { headers: authHeaders }),
        ]);
        const prods: { variantsCount: number }[] = prodRes.ok
          ? await prodRes.json()
          : [];
        const buns = bunRes.ok ? await bunRes.json() : [];
        const cats = catRes.ok ? await catRes.json() : [];
        setMetrics([
          { label: "إجمالي المنتجات", value: prods.length },
          {
            label: "إجمالي المتغيرات",
            value: prods.reduce((s, p) => s + (p.variantsCount || 0), 0),
            accent: "text-sky-600 dark:text-sky-400",
          },
          {
            label: "الباكدجات والأطقم",
            value: buns.length,
            accent: "text-indigo-600 dark:text-indigo-400",
          },
          {
            label: "الأقسام الرئيسية",
            value: cats.length,
            accent: "text-amber-600 dark:text-amber-400",
          },
        ]);
      } else if (
        me.roleKey === "marketing" ||
        me.roleKey === "marketing_manager"
      ) {
        const evRes = await fetch(`${API_URL}/api/auth/me/evaluations`, {
          headers: authHeaders,
        });
        const evs: { rating: number }[] = evRes.ok ? await evRes.json() : [];
        const avg =
          evs.length > 0
            ? (evs.reduce((s, e) => s + e.rating, 0) / evs.length).toFixed(1)
            : "—";
        setMetrics([
          { label: "تقييماتي المسجلة", value: evs.length },
          {
            label: "متوسط التقييم",
            value: avg === "—" ? "—" : `${avg} / 5`,
            accent: "text-amber-600 dark:text-amber-400",
          },
        ]);
      } else if (me.roleKey === "sales_manager") {
        const anaRes = await fetch(
          `${API_URL}/api/customers/analytics/summary`,
          { headers: authHeaders },
        );
        const ana = anaRes.ok ? await anaRes.json() : null;
        const total =
          ana?.salesPerformance?.reduce(
            (s: number, r: { totalCustomers: number }) => s + r.totalCustomers,
            0,
          ) ?? 0;
        const contracted =
          ana?.salesPerformance?.reduce(
            (s: number, r: { contractedCount: number }) =>
              s + r.contractedCount,
            0,
          ) ?? 0;
        setMetrics([
          { label: "إجمالي العملاء", value: total },
          {
            label: "تم التعاقد",
            value: contracted,
            accent: "text-emerald-600 dark:text-emerald-400",
          },
          {
            label: "مضافون اليوم",
            value: ana?.dailyAdded?.length ?? 0,
            accent: "text-sky-600 dark:text-sky-400",
          },
          {
            label: "ملاحظات اليوم",
            value: ana?.dailyNotes?.length ?? 0,
            accent: "text-amber-600 dark:text-amber-400",
          },
        ]);
      } else {
        const custRes = await fetch(`${API_URL}/api/customers`, {
          headers: authHeaders,
        });
        const list: Customer[] = custRes.ok ? await custRes.json() : [];
        setMetrics([
          { label: "عملاؤك المسجلون", value: list.length },
          {
            label: "عملاء جدد",
            value: list.filter((c) => c.status === "جديد").length,
            accent: "text-sky-600 dark:text-sky-400",
          },
          {
            label: "قيد المتابعة",
            value: list.filter((c) => c.status === "قيد المتابعة").length,
            accent: "text-amber-600 dark:text-amber-400",
          },
          {
            label: "تم التعاقد",
            value: list.filter((c) => c.status === "تم التعاقد").length,
            accent: "text-emerald-600 dark:text-emerald-400",
          },
        ]);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "تعذر الاتصال بخادم الشركة",
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  // جلب بيانات حية (فواتير اليوم، مخزون منخفض، آخر فواتير)
  const loadLiveData = useCallback(async (role: string) => {
    const token = getStoredToken();
    if (!token) return;
    if (!["gm", "sales_manager", "sales"].includes(role)) return;
    setLiveLoading(true);
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const today = new Date().toISOString().slice(0, 10);

      const [invRes, stockRes] = await Promise.allSettled([
        fetch(`${API_URL}/api/invoices`, { headers }),
        fetch(`${API_URL}/api/inventory/low-stock`, { headers }),
      ]);

      let todayInvoices = 0;
      let todaySales = 0;
      let pendingInvoices = 0;
      let recentInvoices: LiveData["recentInvoices"] = [];

      if (invRes.status === "fulfilled" && invRes.value.ok) {
        const invData: LiveData["recentInvoices"] = await invRes.value.json();
        todayInvoices = invData.filter(
          (i) => i.status !== "cancelled" && String(i).slice(0, 10) === today
        ).length;
        // count today manually from date field
        const todayList = invData.filter(
          (i: { invoiceDate?: string; status: string }) =>
            i.status !== "cancelled" &&
            (i as unknown as { invoiceDate?: string }).invoiceDate?.slice(0, 10) === today
        );
        todayInvoices = todayList.length;
        todaySales = todayList.reduce(
          (s, i) => s + Number((i as unknown as { totalAmount?: number }).totalAmount || 0),
          0
        );
        pendingInvoices = invData.filter(
          (i: { status: string }) =>
            i.status === "confirmed" || i.status === "partially_paid"
        ).length;
        recentInvoices = invData.slice(0, 5);
      }

      let lowStockCount = 0;
      let lowStockItems: LiveData["lowStockItems"] = [];

      if (stockRes.status === "fulfilled" && stockRes.value.ok) {
        const stockData = await stockRes.value.json();
        lowStockItems = Array.isArray(stockData) ? stockData.slice(0, 5) : [];
        lowStockCount = Array.isArray(stockData) ? stockData.length : 0;
      }

      setLiveData({ todayInvoices, todaySales, pendingInvoices, lowStockCount, recentInvoices, lowStockItems });
      setLastRefresh(new Date());
    } catch {
      // silent fail — live data is bonus
    } finally {
      setLiveLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  // بعد تحميل بيانات الموظف، اجلب البيانات الحية وحدّثها كل 60 ثانية
  useEffect(() => {
    if (!employee) return;
    void loadLiveData(employee.roleKey);
    const interval = setInterval(() => void loadLiveData(employee.roleKey), 60_000);
    return () => clearInterval(interval);
  }, [employee, loadLiveData]);

  if (loading && !employee) {
    return (
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-16 text-center text-slate-500 dark:text-slate-400 text-sm">
        جاري تحميل مساحة عملك...
      </main>
    );
  }

  if (!employee) return null;

  const quickLinks: QuickLinkCard[] = [];

  quickLinks.push({
    href: "/hr/payroll/me",
    title: "مرتبي وكشف حسابي",
    description: "عرض راتبك الأساسي والبدلات والجزاءات والسلف وصافي المستحق",
    icon: "🧮",
    group: "الموارد البشرية",
  });

  if (
    employee.roleKey === "gm" ||
    employee.roleKey === "hr" ||
    employee.roleKey === "sales_manager"
  ) {
    quickLinks.push(
      {
        href: "/hr",
        title: "مركز الموارد البشرية",
        description: "البوابة الرئيسية لإدارة الكوادر، توزيع المعارض، والتقييمات",
        icon: "🎯",
        group: "الموارد البشرية",
      },
      {
        href: "/hr/employees",
        title:
          employee.roleKey === "sales_manager"
            ? "فريق المبيعات"
            : "إدارة الموظفين",
        description:
          employee.roleKey === "sales_manager"
            ? "عرض وإدارة موظفي قسم المبيعات فقط"
            : "إدارة الموظفين وتوزيعهم على المعارض والرتب",
        icon: "🧑‍💼",
        group: "الموارد البشرية",
      },
      {
        href: "/hr/employees/new",
        title:
          employee.roleKey === "sales_manager"
            ? "إضافة موظف مبيعات"
            : "إنشاء موظف جديد",
        description: "إضافة موظف جديد مع الصورة والسيرة الذاتية وعقد العمل",
        icon: "➕",
        group: "الموارد البشرية",
      },
    );
  }

  if (employee.roleKey === "hr" || employee.roleKey === "gm") {
    quickLinks.push(
      {
        href: "/hr/payroll",
        title: "المركز المالي للموظفين",
        description: "نظرة شاملة على الرواتب والجزاءات والخصومات والسلف وصافي المستحقات",
        icon: "💰",
        group: "الموارد البشرية",
      },
      {
        href: "/hr/payroll/adjustments",
        title: "الجزاءات والخصومات والمكافآت",
        description: "تسجيل الجزاءات والخصومات والمكافآت الشهرية وتحديد شهر التطبيق",
        icon: "⚖️",
        group: "الموارد البشرية",
      },
      {
        href: "/hr/payroll/payrolls",
        title: "مسير الرواتب الشهري",
        description: "توليد مسير الشهر تلقائيًا واعتماده وصرفه من الخزنة مع خصم السلف",
        icon: "🧾",
        group: "الموارد البشرية",
      },
      {
        href: "/hr/evaluations",
        title: "تقييمات HR ومنحنيات الأداء",
        description: "تقييم جميع الوظائف والرتب وعرض جرافات الأداء والعملاء",
        icon: "📈",
        group: "الموارد البشرية",
      },
      {
        href: "/hr/interviews",
        title: "المقابلات وفرص التعيين",
        description: "إدارة المتقدمين وحفظ السير الذاتية CV وملاحظات وتقييمات المقابلات",
        icon: "📋",
        group: "الموارد البشرية",
      },
    );
  }

  if (
    employee.roleKey === "sales" ||
    employee.roleKey === "sales_manager" ||
    employee.roleKey === "gm"
  ) {
    quickLinks.push(
      {
        href: "/crm",
        title: "مركز العملاء والمبيعات (CRM)",
        description: "البوابة الرئيسية للعملاء، حالات التعاقد، وتحليلات المبيعات",
        icon: "🏢",
        group: "المبيعات والعملاء",
      },
      {
        href: "/crm/customers",
        title: "إدارة العملاء",
        description: "عرض العملاء المسجلين وإضافة الملاحظات والمستندات",
        icon: "👥",
        group: "المبيعات والعملاء",
      },
      {
        href: "/crm/customers/new",
        title: "تسجيل عميل جديد",
        description: "إضافة عميل بأكثر من رقم هاتف وعنوان ومستندات",
        icon: "📝",
        group: "المبيعات والعملاء",
      },
      {
        href: "/crm/invoices",
        title: "فواتير المبيعات والباكدجات",
        description: "إصدار الفواتير بالخصومات والضريبة والتوصيل والمقدم والطباعة",
        icon: "🧾",
        group: "المبيعات والعملاء",
      },
    );
  }

  if (employee.roleKey === "sales_manager" || employee.roleKey === "gm") {
    quickLinks.push(
      {
        href: "/analytics/sales-analytics",
        title: "تحليلات المبيعات",
        description: "مؤشرات أداء الموظفين والملخصات اليومية والبحث المتقدم",
        icon: "📊",
        group: "المبيعات والعملاء",
      },
      {
        href: "/analytics/sales-analytics/evaluations",
        title: "التقييمات اليومية",
        description: "تقييم موظفي المبيعات بالنجوم وإضافة الملاحظات اليومية",
        icon: "⭐",
        group: "المبيعات والعملاء",
      },
      {
        href: "/analytics/sales-analytics/transfer",
        title: "نقل العملاء",
        description: "إعادة تعيين العملاء بين موظفي المبيعات",
        icon: "🔄",
        group: "المبيعات والعملاء",
      },
    );
  }

  if (
    employee.roleKey === "production" ||
    employee.roleKey === "sales" ||
    employee.roleKey === "sales_manager" ||
    employee.roleKey === "gm"
  ) {
    quickLinks.push(
      {
        href: "/catalog",
        title: "مركز الكتالوج والإنتاج",
        description: "المدخل الرئيسي للأقسام والمنتجات والمتغيرات والباكدجات",
        icon: "📦",
        group: "الإنتاج والكتالوج",
      },
      {
        href: "/catalog/products",
        title:
          employee.roleKey === "production" || employee.roleKey === "gm"
            ? "إدارة المنتجات والمتغيرات"
            : "كتالوج المنتجات والمتغيرات",
        description:
          "عرض المنتجات بالألوان وألوان الجلد والمقاسات (طول×عرض×ارتفاع) والأسعار",
        icon: "🪑",
        group: "الإنتاج والكتالوج",
      },
      {
        href: "/catalog/bundles",
        title: "الباكدجات والأطقم",
        description: "أطقم المكاتب والتوليفات الجاهزة بمتغيراتها ومكوناتها",
        icon: "🎁",
        group: "الإنتاج والكتالوج",
      },
      {
        href: "/inventory",
        title: "نظام المخازن المتعدد",
        description: "إدارة المخازن، أرصدة المنتجات والمتغيرات، العجز والزيادة، وتوفر الباكدجات الآلي",
        icon: "🏭",
        group: "الإنتاج والكتالوج",
      },
    );
  }

  if (employee.roleKey === "production" || employee.roleKey === "gm") {
    quickLinks.push(
      {
        href: "/catalog/categories",
        title: "الأقسام والأكواد الرئيسية",
        description: "إدارة أقسام المنتجات والأكواد الرئيسية وتحليلات كل قسم",
        icon: "🗂️",
        group: "الإنتاج والكتالوج",
      },
      {
        href: "/inventory/adjust",
        title: "التحكم في كميات المخازن والباكدجات",
        description: "إدارة كميات المنتجات ومتغيراتها وتوريد الباكدجات الكاملة للمخازن",
        icon: "⚙️",
        group: "الإنتاج والكتالوج",
      },
    );
  }

  if (employee.roleKey === "gm") {
    quickLinks.push(
      {
        href: "/management",
        title: "مركز الإدارة العليا",
        description: "البوابة الرئيسية لبيانات الشركة، المعارض، الرتب، والنظام",
        icon: "🏛️",
        group: "الإدارة العليا",
      },
      {
        href: "/management/company",
        title: "بيانات الشركة والوثائق",
        description: "السجل التجاري والبطاقة الضريبية والمستندات الرسمية",
        icon: "🏛️",
        group: "الإدارة العليا",
      },
      {
        href: "/management/showrooms",
        title: "إدارة المعارض",
        description: "إضافة وتعديل المعارض وعقودها وعناوينها واللوكيشن",
        icon: "🏢",
        group: "الإدارة العليا",
      },
      {
        href: "/management/warehouses",
        title: "إدارة المخازن (GM)",
        description: "إنشاء وتعديل وحذف المخازن وتعيين مسؤوليها",
        icon: "🏭",
        group: "الإدارة العليا",
      },
      {
        href: "/hr/roles",
        title: "الرتب والنطاقات الوظيفية",
        description: "التحكم في مسميات الرتب وصلاحياتها ونطاق الراتب الإرشادي",
        icon: "🛡️",
        group: "الموارد البشرية",
      },
      {
        href: "/management/media",
        title: "إدارة الوسائط",
        description: "مراقبة وحذف الملفات المرفوعة على Cloudinary",
        icon: "🖼️",
        group: "الإدارة العليا",
      },
      {
        href: "/management/system-status",
        title: "حالة النظام",
        description: "فحص اتصال قاعدة البيانات والوسائط وإحصائيات النظام",
        icon: "🖥️",
        group: "الإدارة العليا",
      },
    );
  }

  quickLinks.push({
    href: "/profile",
    title: "الملف الشخصي وتقييماتي",
    description: "عرض بياناتك الوظيفية ومرفقاتك وسجل تقييماتك",
    icon: "👤",
    group: "الحساب الشخصي",
  });

  const groups = Array.from(new Set(quickLinks.map((c) => c.group)));
  const filteredLinks = quickLinks.filter((c) => {
    const matchGroup = !groupFilter || c.group === groupFilter;
    if (!matchGroup) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.title.toLowerCase().includes(q) ||
      c.description.toLowerCase().includes(q) ||
      c.group.toLowerCase().includes(q)
    );
  });

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      {/* Executive Workspace Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-amber-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800">
        <div className="absolute -top-24 -left-24 h-64 w-64 rounded-full bg-amber-500/15 blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                <span>💼</span>
                <span>{employee.role}</span>
              </span>
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-white/10 text-slate-200">
                🏢 {employee.showroomName || employee.department}
              </span>
              {employee.employeeCode && (
                <span className="px-3 py-1 rounded-full text-xs font-mono font-bold bg-slate-800 text-amber-400 border border-slate-700">
                  {employee.employeeCode}
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              أهلاً بك، {employee.fullName}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              مركز القيادة والتنقل السريع والتحليلات الفورية المخصصة لصلاحياتك في نظام الطيب للأثاث المكتبي.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              href="/profile"
              className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition"
            >
              👤 ملفي وتقييماتي
            </Link>
            <button
              onClick={() => void loadWorkspace()}
              className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/15 transition"
            >
              🔄 تحديث البيانات
            </button>
          </div>
        </div>
      </section>

      <AlertBanner
        type="error"
        message={error}
        onDismiss={() => setError(null)}
      />

      {/* ═══════════════════════════════════════════════════════
          🔴 LIVE DASHBOARD — نبضة الشركة اليوم
          ═══════════════════════════════════════════════════════ */}
      {["gm", "sales_manager", "sales"].includes(employee.roleKey) && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
              نبضة الشركة — اليوم
            </h2>
            <div className="flex items-center gap-2">
              {lastRefresh && (
                <span className="text-[11px] text-slate-400">
                  آخر تحديث: {lastRefresh.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })}
                </span>
              )}
              <button
                onClick={() => void loadLiveData(employee.roleKey)}
                disabled={liveLoading}
                className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition disabled:opacity-50"
              >
                {liveLoading ? "⏳" : "🔄"} تحديث
              </button>
            </div>
          </div>

          {/* بطاقات KPI اليومية */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {/* مبيعات اليوم */}
            <div className="relative overflow-hidden p-5 rounded-2xl bg-gradient-to-br from-emerald-50 to-emerald-100/50 dark:from-emerald-950/50 dark:to-emerald-900/20 border border-emerald-200 dark:border-emerald-800">
              <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-1">مبيعات اليوم</div>
              <div className="text-2xl font-black text-emerald-700 dark:text-emerald-300">
                {liveLoading ? "..." : `${Number(liveData?.todaySales || 0).toLocaleString()}`}
              </div>
              <div className="text-[11px] text-emerald-600 dark:text-emerald-500 mt-0.5">ج.م</div>
              <div className="absolute -left-3 -bottom-3 text-6xl opacity-10">💰</div>
            </div>

            {/* فواتير اليوم */}
            <Link href="/crm/invoices" className="relative overflow-hidden p-5 rounded-2xl bg-gradient-to-br from-sky-50 to-sky-100/50 dark:from-sky-950/50 dark:to-sky-900/20 border border-sky-200 dark:border-sky-800 hover:border-sky-400 transition">
              <div className="text-xs font-semibold text-sky-700 dark:text-sky-400 mb-1">فواتير اليوم</div>
              <div className="text-2xl font-black text-sky-700 dark:text-sky-300">
                {liveLoading ? "..." : (liveData?.todayInvoices ?? 0)}
              </div>
              <div className="text-[11px] text-sky-600 dark:text-sky-500 mt-0.5">فاتورة جديدة</div>
              <div className="absolute -left-3 -bottom-3 text-6xl opacity-10">🧾</div>
            </Link>

            {/* فواتير معلقة */}
            <Link href="/crm/invoices" className="relative overflow-hidden p-5 rounded-2xl bg-gradient-to-br from-amber-50 to-amber-100/50 dark:from-amber-950/50 dark:to-amber-900/20 border border-amber-200 dark:border-amber-800 hover:border-amber-400 transition">
              <div className="text-xs font-semibold text-amber-700 dark:text-amber-400 mb-1">فواتير معلقة</div>
              <div className="text-2xl font-black text-amber-700 dark:text-amber-300">
                {liveLoading ? "..." : (liveData?.pendingInvoices ?? 0)}
              </div>
              <div className="text-[11px] text-amber-600 dark:text-amber-500 mt-0.5">تحتاج متابعة</div>
              <div className="absolute -left-3 -bottom-3 text-6xl opacity-10">⏳</div>
            </Link>

            {/* تنبيهات المخزون */}
            <Link href="/inventory" className="relative overflow-hidden p-5 rounded-2xl bg-gradient-to-br from-red-50 to-red-100/50 dark:from-red-950/50 dark:to-red-900/20 border border-red-200 dark:border-red-800 hover:border-red-400 transition">
              <div className="text-xs font-semibold text-red-700 dark:text-red-400 mb-1">تنبيهات المخزون</div>
              <div className="text-2xl font-black text-red-700 dark:text-red-300">
                {liveLoading ? "..." : (liveData?.lowStockCount ?? 0)}
              </div>
              <div className="text-[11px] text-red-600 dark:text-red-500 mt-0.5">منتج منخفض</div>
              <div className="absolute -left-3 -bottom-3 text-6xl opacity-10">⚠️</div>
            </Link>
          </div>

          {/* آخر الفواتير + المخزون المنخفض */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* آخر 5 فواتير */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800">
                <span className="text-sm font-bold text-slate-800 dark:text-white">آخر الفواتير</span>
                <Link href="/crm/invoices" className="text-xs text-amber-600 dark:text-amber-400 hover:underline font-semibold">
                  عرض الكل
                </Link>
              </div>
              {liveLoading ? (
                <div className="p-4 space-y-2">
                  {[1,2,3].map(i => <div key={i} className="h-10 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />)}
                </div>
              ) : !liveData?.recentInvoices?.length ? (
                <div className="p-6 text-center text-sm text-slate-400">لا توجد فواتير بعد</div>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {liveData.recentInvoices.map((inv) => {
                    const statusMap: Record<string, {label: string; cls: string}> = {
                      paid: {label: "مدفوعة", cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"},
                      partially_paid: {label: "جزئي", cls: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"},
                      confirmed: {label: "مؤكدة", cls: "bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300"},
                      draft: {label: "مسودة", cls: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"},
                      delivered: {label: "مُسلّمة", cls: "bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300"},
                      cancelled: {label: "ملغاة", cls: "bg-red-100 text-red-600 dark:bg-red-950 dark:text-red-300"},
                    };
                    const st = statusMap[inv.status] || statusMap.draft;
                    return (
                      <li key={inv.id}>
                        <Link
                          href={`/crm/invoices/${inv.id}`}
                          className="flex items-center justify-between gap-2 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-black text-sky-600 dark:text-sky-400 font-mono">
                              {inv.invoiceNumber}
                            </div>
                            <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                              {inv.customerName}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                              {Number(inv.totalAmount).toLocaleString()}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${st.cls}`}>
                              {st.label}
                            </span>
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* مخزون منخفض */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800">
                <span className="text-sm font-bold text-slate-800 dark:text-white flex items-center gap-1.5">
                  <span>⚠️</span>
                  مخزون منخفض
                </span>
                <Link href="/inventory" className="text-xs text-amber-600 dark:text-amber-400 hover:underline font-semibold">
                  إدارة المخازن
                </Link>
              </div>
              {liveLoading ? (
                <div className="p-4 space-y-2">
                  {[1,2,3].map(i => <div key={i} className="h-10 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />)}
                </div>
              ) : !liveData?.lowStockItems?.length ? (
                <div className="p-6 text-center text-sm text-slate-400">
                  <span className="text-2xl block mb-1">✅</span>
                  المخزون بحالة جيدة
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {liveData.lowStockItems.map((item, idx) => (
                    <li key={idx} className="flex items-center justify-between gap-2 px-4 py-2.5">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                          {item.name}
                        </div>
                        <div className="text-[11px] text-slate-400">{item.warehouseName}</div>
                      </div>
                      <span className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-black ${
                        item.quantity <= 0
                          ? "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
                          : "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                      }`}>
                        {item.quantity} قطعة
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Quick Analytics */}
      {metrics.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-bold text-slate-700 dark:text-slate-300">
            مؤشرات الأداء السريعة
          </h2>
          <KpiGrid>
            {metrics.map((m) => (
              <KpiCard
                key={m.label}
                label={m.label}
                value={m.value}
                icon={m.icon}
                trend={m.trend}
                trendLabel={m.trendLabel}
              />
            ))}
          </KpiGrid>
        </section>
      )}

      {/* Search & Group Filter + Quick Navigation */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="🔍 ابحث عن قسم أو أداة..."
            className="w-full sm:max-w-sm px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm text-slate-900 dark:text-white"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setGroupFilter("")}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                !groupFilter
                  ? "bg-amber-500 text-slate-950"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              }`}
            >
              الكل ({quickLinks.length})
            </button>
            {groups.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGroupFilter(g)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                  groupFilter === g
                    ? "bg-amber-500 text-slate-950"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredLinks.map((card) => (
            <Link
              key={card.href}
              href={card.href}
              className="group bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-amber-400 dark:hover:border-amber-500 shadow-xs hover:shadow-md transition flex items-start gap-4"
            >
              <div className="h-11 w-11 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-xl shrink-0 group-hover:scale-105 transition-transform">
                {card.icon}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-bold text-amber-600 dark:text-amber-400 mb-0.5">
                  {card.group}
                </div>
                <h3 className="font-bold text-slate-900 dark:text-white group-hover:text-amber-600 dark:group-hover:text-amber-400 transition">
                  {card.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {card.description}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
