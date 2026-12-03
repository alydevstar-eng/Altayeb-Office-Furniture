"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import {
  API_URL,
  clearStoredAuth,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";

export default function ManagementHubPage() {
  const router = useRouter();
  const [stats, setStats] = useState<{
    employees: number;
    customers: number;
    media: number;
    showrooms: number;
    roles: number;
    companyDocs: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (user.roleKey !== "gm") {
      router.replace("/workspace");
      return;
    }

    Promise.all([
      fetch(`${API_URL}/api/system/status`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      fetch(`${API_URL}/api/org/showrooms`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      fetch(`${API_URL}/api/org/roles`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      fetch(`${API_URL}/api/org/company`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
    ])
      .then(async ([sysRes, srRes, roleRes, compRes]) => {
        if (sysRes.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return;
        }
        const sys = sysRes.ok ? await sysRes.json() : null;
        const srs = srRes.ok ? await srRes.json() : [];
        const rls = roleRes.ok ? await roleRes.json() : [];
        const comp = compRes.ok ? await compRes.json() : null;
        setStats({
          employees: sys?.stats?.employees ?? 0,
          customers: sys?.stats?.customers ?? 0,
          media: sys?.stats?.media ?? 0,
          showrooms: Array.isArray(srs) ? srs.length : 0,
          roles: Array.isArray(rls) ? rls.length : 0,
          companyDocs: comp?.documents?.length ?? 0,
        });
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : "تعذر تحميل بيانات الإدارة"),
      )
      .finally(() => setLoading(false));
  }, [router]);

  const cards = [
    {
      href: "/management/company",
      title: "بيانات الشركة والوثائق الرسمية",
      description: "السجل التجاري، البطاقة الضريبية، ورفع المستندات الرسمية للشركة",
      icon: "🏛️",
      badge: `${stats?.companyDocs ?? 0} مستند`,
    },
    {
      href: "/management/showrooms",
      title: "إدارة المعارض والفروع",
      description: "تفاصيل المعارض، العناوين، اللوكيشن، الأرقام، وعقود المعارض",
      icon: "🏢",
      badge: `${stats?.showrooms ?? 0} معرض`,
    },
    {
      href: "/management/warehouses",
      title: "إدارة المخازن والفروع اللوجستية",
      description: "إضافة وتعديل وحذف المخازن وتعيين مسؤوليها (حصري للمدير العام)",
      icon: "🏭",
      badge: "المخازن",
    },
    {
      href: "/management/roles",
      title: "الرتب الوظيفية والصلاحيات",
      description: "التحكم في مسميات الرتب الوظيفية وصلاحيات كل رتبة",
      icon: "🛡️",
      badge: `${stats?.roles ?? 0} رتبة`,
    },
    {
      href: "/management/media",
      title: "إدارة الوسائط والملفات",
      description: "استعراض ومراقبة وحذف الصور والمستندات المرفوعة على Cloudinary",
      icon: "🖼️",
      badge: `${stats?.media ?? 0} ملف`,
    },
    {
      href: "/management/system-status",
      title: "حالة النظام والخادم",
      description: "فحص اتصال قاعدة البيانات والخدمات وإحصائيات التشغيل",
      icon: "🖥️",
      badge: "مباشر",
    },
  ];

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-purple-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800">
        <div className="absolute -top-24 -left-24 h-64 w-64 rounded-full bg-purple-500/15 blur-3xl pointer-events-none" />
        <div className="relative z-10 space-y-2.5 max-w-2xl">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-purple-500/15 text-purple-300 border border-purple-500/30">
            <span>🏛️</span>
            <span>حصري للمدير العام / التنفيذي</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            مركز الإدارة العليا والتنظيم
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            إدارة الكيان القانوني للشركة، المعارض وعقودها، الرتب الوظيفية، الوسائط، ومراقبة حالة النظام.
          </p>
        </div>
      </section>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <>
          <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: "الموظفين", val: stats?.employees ?? 0, color: "text-amber-600 dark:text-amber-400" },
              { label: "العملاء", val: stats?.customers ?? 0, color: "text-sky-600 dark:text-sky-400" },
              { label: "المعارض", val: stats?.showrooms ?? 0, color: "text-emerald-600 dark:text-emerald-400" },
              { label: "الرتب", val: stats?.roles ?? 0, color: "text-purple-600 dark:text-purple-400" },
              { label: "وثائق الشركة", val: stats?.companyDocs ?? 0, color: "text-indigo-600 dark:text-indigo-400" },
              { label: "ملفات الوسائط", val: stats?.media ?? 0, color: "text-slate-900 dark:text-white" },
            ].map((k) => (
              <div
                key={k.label}
                className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs"
              >
                <div className="text-xs text-slate-400">{k.label}</div>
                <div className={`text-2xl font-black mt-1 ${k.color}`}>{k.val}</div>
              </div>
            ))}
          </section>

          <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {cards.map((c) => (
              <Link
                key={c.href}
                href={c.href}
                className="group p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-purple-400 shadow-xs hover:shadow-md transition flex items-start gap-4"
              >
                <div className="h-12 w-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-2xl shrink-0 group-hover:scale-105 transition-transform">
                  {c.icon}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-slate-900 dark:text-white group-hover:text-purple-600 dark:group-hover:text-purple-400 transition">
                      {c.title}
                    </h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 shrink-0">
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
