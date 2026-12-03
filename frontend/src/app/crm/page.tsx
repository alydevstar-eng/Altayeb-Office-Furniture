"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import {
  API_URL,
  clearStoredAuth,
  type Customer,
  type Employee,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";

export default function CrmHubPage() {
  const router = useRouter();
  const [me, setMe] = useState<Employee | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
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
      user.roleKey !== "sales" &&
      user.roleKey !== "sales_manager" &&
      user.roleKey !== "gm"
    ) {
      router.replace("/workspace");
      return;
    }
    setMe(user);

    fetch(`${API_URL}/api/customers`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (res.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return;
        }
        if (!res.ok) throw new Error("تعذر تحميل بيانات العملاء");
        setCustomers(await res.json());
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : "تعذر تحميل البيانات"),
      )
      .finally(() => setLoading(false));
  }, [router]);

  const isManagerOrGm = me?.roleKey === "sales_manager" || me?.roleKey === "gm";

  const cards = [
    {
      href: "/crm/customers",
      title: "سجل العملاء الكامل",
      description: "استعراض العملاء، البحث بالكود والاسم والهاتف، وإضافة الملاحظات",
      icon: "👥",
      badge: `${customers.length} عميل`,
    },
    {
      href: "/crm/customers/new",
      title: "تسجيل عميل جديد",
      description: "إضافة عميل بأكثر من رقم هاتف وعنوان ومستندات مع كود تلقائي",
      icon: "➕",
      badge: "إضافة",
    },
    ...(isManagerOrGm
      ? [
          {
            href: "/analytics/sales-analytics",
            title: "تحليلات المبيعات والملخصات",
            description: "مؤشرات أداء موظفي المبيعات، نسب التعاقد، والبحث المتقدم",
            icon: "📊",
            badge: "تحليلات",
          },
          {
            href: "/analytics/sales-analytics/notes",
            title: "فهرسة الملاحظات والمتابعة",
            description: "البحث في ملاحظات العملاء حسب العميل أو الموظف أو التاريخ",
            icon: "📝",
            badge: "متابعة",
          },
          {
            href: "/analytics/sales-analytics/transfer",
            title: "نقل العملاء بين الموظفين",
            description: "إعادة تعيين ملكية العملاء بين مندوبي المبيعات",
            icon: "🔄",
            badge: "إدارة",
          },
          {
            href: "/analytics/sales-analytics/daily",
            title: "الملخص اليومي للمبيعات",
            description: "العملاء والملاحظات المسجلة حسب التاريخ",
            icon: "📅",
            badge: "يومي",
          },
        ]
      : []),
    {
      href: "/crm/invoices",
      title: "فواتير المبيعات والباكدجات",
      description: "إصدار الفواتير، الخصومات، الضريبة، التوصيل، المقدم والباقي، والطباعة",
      icon: "🧾",
      badge: "الفواتير",
    },
    {
      href: "/crm/invoices/new",
      title: "إصدار فاتورة جديدة",
      description: "إنشاء فاتورة مبيعات شاملة للمنتجات والباكدجات",
      icon: "➕",
      badge: "جديد",
    },
  ];

  const statusList = [
    { label: "جديد", count: customers.filter((c) => c.status === "جديد").length, color: "bg-sky-500" },
    { label: "قيد المتابعة", count: customers.filter((c) => c.status === "قيد المتابعة").length, color: "bg-amber-500" },
    { label: "تم التعاقد", count: customers.filter((c) => c.status === "تم التعاقد").length, color: "bg-emerald-500" },
    { label: "مؤجل", count: customers.filter((c) => c.status === "مؤجل").length, color: "bg-slate-400" },
  ];

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2.5 max-w-2xl">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            <span>🏢</span>
            <span>مركز إدارة العملاء والمبيعات (CRM)</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            متابعة العملاء، الملاحظات، وتحويل الصفقات
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            المدخل الرئيسي المنظم لإدارة العملاء، متابعة حالات التعاقد، وتحليلات فريق المبيعات.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            href="/crm/customers/new"
            className="px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-black transition"
          >
            ➕ تسجيل عميل جديد
          </Link>
          <Link
            href="/crm/customers"
            className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/15 transition"
          >
            👥 سجل العملاء
          </Link>
        </div>
      </section>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <>
          <section className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-400">إجمالي العملاء</div>
              <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
                {customers.length}
              </div>
            </div>
            {statusList.map((st) => (
              <div
                key={st.label}
                className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2"
              >
                <div className="text-xs text-slate-400">{st.label}</div>
                <div className="text-2xl font-black text-slate-900 dark:text-white">
                  {st.count}
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${st.color}`}
                    style={{
                      width: `${customers.length ? Math.max(4, Math.round((st.count / customers.length) * 100)) : 0}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </section>

          <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {cards.map((c) => (
              <Link
                key={c.href}
                href={c.href}
                className="group p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-400 shadow-xs hover:shadow-md transition flex items-start gap-4"
              >
                <div className="h-12 w-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-2xl shrink-0 group-hover:scale-105 transition-transform">
                  {c.icon}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition">
                      {c.title}
                    </h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 shrink-0">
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
        </>
      )}
    </main>
  );
}
