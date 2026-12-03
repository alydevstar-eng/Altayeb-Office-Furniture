"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** خريطة الأجزاء → اسم بالعربي */
const SEGMENT_MAP: Record<string, string> = {
  workspace:      "مساحة العمل",
  notifications:  "مركز الإشعارات",
  profile:        "الملف الشخصي",
  dashboard:      "لوحة التحكم",
  crm:            "العملاء والمبيعات",
  customers:      "سجل العملاء",
  invoices:       "فواتير المبيعات",
  mine:           "فواتيري",
  quotations:     "عروض الأسعار",
  targets:        "الأهداف والعمولات",
  feedbacks:      "تقييمات العملاء",
  "sales-analytics": "تحليلات المبيعات",
  daily:          "التقارير اليومية",
  evaluations:    "التقييمات",
  notes:          "الملاحظات",
  search:         "البحث المتقدم",
  transfer:       "نقل العملاء",
  catalog:        "الكتالوج",
  products:       "المنتجات",
  bundles:        "الباكدجات",
  categories:     "الأقسام والأكواد",
  inventory:      "المخازن",
  adjust:         "تعديل الكميات",
  movements:      "سجل الحركات",
  transfers:      "التحويل بين المخازن",
  suppliers:      "أسعار التوريد والتكلفة",
  profits:        "الأرباح (جنيه / دولار)",
  analytics:      "التحليلات",
  deliveries:     "متابعة التسليمات",
  treasury:       "الخزينة والحركات المالية",
  advances:       "السلفيات والسداد",
  hr:             "الموارد البشرية",
  employees:      "الموظفين",
  interviews:     "المقابلات",
  management:     "الإدارة العليا",
  company:        "بيانات الشركة",
  showrooms:      "المعارض",
  warehouses:     "إدارة المخازن",
  roles:          "الرتب الوظيفية",
  media:          "إدارة الوسائط",
  "system-status":"حالة النظام",
  "audit-log":    "سجل التدقيق",
  backup:         "النسخ الاحتياطي",
  new:            "إضافة جديد",
  edit:           "تعديل",
};

/** مسارات لا تظهر فيها Breadcrumbs */
const HIDDEN_ON = ["/", "/login", "/workspace"];

/** الصفحات التي تحتوي slug ديناميكي (مثل [id]) */
function isId(segment: string): boolean {
  return /^\d+$/.test(segment);
}

function segmentLabel(segment: string): string {
  if (SEGMENT_MAP[segment]) return SEGMENT_MAP[segment];
  if (isId(segment)) return `#${segment}`;
  // حوّل kebab-case إلى نص مقروء
  return segment.replace(/-/g, " ");
}

export function Breadcrumb() {
  const pathname = usePathname();

  if (!pathname) return null;

  // إخفاء على الصفحات المحددة والصفحات العامة (مثل معاينة الفاتورة أو الكتالوج أو التقديم)
  if (HIDDEN_ON.includes(pathname)) return null;
  if (
    pathname.startsWith("/show/") ||
    pathname.startsWith("/invoice/") ||
    pathname.startsWith("/apply/")
  ) {
    return null;
  }

  const segments = pathname.split("/").filter(Boolean);

  // لا داعي للـ breadcrumb على الصفحات الأولى
  if (segments.length <= 1) return null;

  // بناء مسارات متراكمة
  const crumbs = segments.map((seg, idx) => ({
    label: segmentLabel(seg),
    href: "/" + segments.slice(0, idx + 1).join("/"),
    isLast: idx === segments.length - 1,
  }));

  return (
    <nav
      aria-label="مسار التنقل"
      className="hidden lg:flex items-center gap-1.5 px-6 py-2 bg-white/60 dark:bg-slate-900/60 backdrop-blur-sm border-b border-slate-100 dark:border-slate-800/60 text-xs text-slate-500 dark:text-slate-400 overflow-x-auto"
    >
      {/* الرئيسية دائماً */}
      <Link
        href="/workspace"
        className="shrink-0 hover:text-amber-600 dark:hover:text-amber-400 transition font-medium"
      >
        🏠 الرئيسية
      </Link>

      {crumbs.map((crumb) => (
        <span key={crumb.href} className="flex items-center gap-1.5 shrink-0">
          <span className="text-slate-300 dark:text-slate-700">◂</span>
          {crumb.isLast ? (
            <span className="font-bold text-slate-800 dark:text-slate-100 truncate max-w-[180px]">
              {crumb.label}
            </span>
          ) : (
            <Link
              href={crumb.href}
              className="hover:text-amber-600 dark:hover:text-amber-400 transition truncate max-w-[140px]"
            >
              {crumb.label}
            </Link>
          )}
        </span>
      ))}
    </nav>
  );
}
