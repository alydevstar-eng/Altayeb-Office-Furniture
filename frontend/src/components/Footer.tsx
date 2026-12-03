"use client";

import { usePathname } from "next/navigation";

const SYSTEM_PILLARS = [
  "إدارة المبيعات",
  "الكتالوج",
  "المخازن",
  "الموارد البشرية",
  "الصلاحيات الإدارية",
];

export function Footer() {
  const pathname = usePathname();
  const erpPrefixes = [
    "/login",
    "/workspace",
    "/profile",
    "/dashboard",
    "/catalog",
    "/crm",
    "/hr",
    "/inventory",
    "/management",
    "/customers",
  ];
  const isErpRoute =
    pathname === "/" ||
    erpPrefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  if (!isErpRoute) return null;

  return (
    <footer
      dir="rtl"
      className="site-footer relative bg-slate-950/95 backdrop-blur-xl text-slate-400 border-t border-white/10 mt-auto overflow-hidden"
    >
      {/* خط إضاءة علوي متدرج */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-amber-400/50 to-transparent"
      />

      {/* توهج خفيف في الخلفية */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 right-1/4 h-48 w-96 rounded-full bg-amber-500/10 blur-3xl"
      />

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-9 sm:py-11">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* الجانب الأيمن: هوية المنظومة ووصفها */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center gap-3.5">
              <img
                src="/logo.png"
                alt="شركة الطيب للأثاث المكتبي"
                className="h-11 w-11 rounded-2xl object-contain bg-white p-1 shadow-lg shrink-0 transition-transform duration-300 hover:scale-105 hover:-rotate-3"
              />
              <div>
                <h3 className="text-white font-extrabold text-base sm:text-lg leading-tight">
                  شركة الطيب للأثاث المكتبي
                </h3>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-400 mt-0.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" />
                  منظومة التشغيل والعمل الداخلي
                </span>
              </div>
            </div>

            <p className="leading-relaxed text-xs sm:text-sm text-slate-300/90 max-w-2xl">
              البوابة الداخلية المتكاملة لإدارة المبيعات، الكتالوج، المخازن،
              الموارد البشرية، والصلاحيات الإدارية بكفاءة وأمان.
            </p>

            {/* شارات محاور المنظومة */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {SYSTEM_PILLARS.map((pillar) => (
                <span
                  key={pillar}
                  className="px-3 py-1 rounded-full text-[11px] font-semibold bg-white/[0.04] text-slate-300 border border-white/10 hover:border-amber-400/35 hover:text-amber-300 transition-colors duration-200"
                >
                  {pillar}
                </span>
              ))}
            </div>
          </div>

          {/* الجانب الأيسر: بطاقة التطوير والملكية */}
          <div className="lg:col-span-5 flex flex-col lg:items-end justify-between gap-4">
            <div className="group w-full max-w-md rounded-2xl bg-gradient-to-br from-amber-500/15 via-amber-500/[0.05] to-slate-900/90 border border-amber-400/30 hover:border-amber-400/60 p-5 shadow-lg shadow-amber-500/5 transition-all duration-300 hover:-translate-y-0.5">
              <div className="flex items-start gap-3.5">
                <div className="h-10 w-10 rounded-xl bg-amber-500/20 border border-amber-400/35 text-amber-400 flex items-center justify-center shrink-0 transition-transform duration-300 group-hover:scale-105">
                  <svg
                    className="w-5 h-5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={1.9}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M17.25 6.75L22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3l-4.5 16.5"
                    />
                  </svg>
                </div>

                <div className="space-y-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400/90">
                    الهندسة والتطوير
                  </span>
                  <div className="text-sm font-extrabold text-white leading-snug">
                    من تطوير علي صفوت وشركة الطيب للأثاث المكتبي
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    بنية رقمية مصممة خصيصاً لتوحيد إجراءات العمل وتسريع
                    الإنجاز داخل الشركة.
                  </p>
                </div>
              </div>
            </div>

            <p className="text-slate-500 text-xs lg:text-left w-full">
              © {new Date().getFullYear()} شركة الطيب للأثاث المكتبي — جميع
              الحقوق محفوظة.
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}