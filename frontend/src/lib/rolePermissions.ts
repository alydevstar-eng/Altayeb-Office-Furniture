import type { JobRole } from "./api";

export type PermissionKey = keyof Pick<
  JobRole,
  | "canManageEmployees"
  | "canManageSalesOnly"
  | "canManageEvaluations"
  | "canManageInterviews"
  | "canManageCustomers"
  | "canViewAllCustomers"
  | "canTransferCustomers"
  | "canViewCatalog"
  | "canManageProducts"
  | "canManageCategories"
  | "canManageBundles"
  | "canViewInventory"
  | "canManageStock"
  | "canManageWarehouses"
  | "canManageCompany"
  | "canManageShowrooms"
  | "canManageRoles"
  | "canManageMedia"
  | "canViewSystemStatus"
  | "canManageWhatsappSessions"
  | "canViewAllWhatsappChats"
>;

export const PERMISSION_GROUPS: Array<{
  title: string;
  icon: string;
  items: Array<{
    key: PermissionKey;
    label: string;
    description: string;
  }>;
}> = [
  {
    title: "الموارد البشرية والمقابلات",
    icon: "🎯",
    items: [
      {
        key: "canManageEmployees",
        label: "إدارة الموظفين",
        description: "إضافة وتعديل وحذف ملفات الموظفين وعقودهم",
      },
      {
        key: "canManageSalesOnly",
        label: "حصر الإدارة على السيلز فقط",
        description: "تقييد إدارة الموظفين على فريق المبيعات فقط",
      },
      {
        key: "canManageEvaluations",
        label: "تقييمات الأداء (HR)",
        description: "إنشاء وتعديل ومراجعة تقييمات أداء الموظفين",
      },
      {
        key: "canManageInterviews",
        label: "المقابلات وفرص التعيين",
        description: "إدارة المتقدمين وحفظ السير الذاتية CV وملاحظات المقابلات",
      },
    ],
  },
  {
    title: "العملاء والمبيعات (CRM)",
    icon: "🏢",
    items: [
      {
        key: "canManageCustomers",
        label: "تسجيل وإدارة العملاء",
        description: "إضافة عملاء جدد وتحديث حالات التعاقد والمستندات",
      },
      {
        key: "canViewAllCustomers",
        label: "الاطلاع على كل العملاء",
        description: "رؤية عملاء جميع مناديب المبيعات وتحليلاتهم",
      },
      {
        key: "canTransferCustomers",
        label: "نقل العملاء بين الموظفين",
        description: "إعادة تعيين العملاء بين فريق المبيعات",
      },
    ],
  },
  {
    title: "الكتالوج والمنتجات والباكدجات",
    icon: "📦",
    items: [
      {
        key: "canViewCatalog",
        label: "عرض الكتالوج",
        description: "الاطلاع على المنتجات والمتغيرات والباكدجات والأقسام",
      },
      {
        key: "canManageProducts",
        label: "إدارة المنتجات والمتغيرات",
        description: "إضافة وتعديل وحذف المنتجات الرئيسية ومتغيراتها وأسعارها",
      },
      {
        key: "canManageCategories",
        label: "إدارة الأقسام والأكواد",
        description: "إنشاء وتعديل وحذف الأقسام الرئيسية والأكواد",
      },
      {
        key: "canManageBundles",
        label: "إدارة الباكدجات والأطقم",
        description: "إنشاء وتعديل الباكدجات ومتغيراتها ومكوناتها",
      },
    ],
  },
  {
    title: "المخازن والكميات",
    icon: "🏭",
    items: [
      {
        key: "canViewInventory",
        label: "عرض المخازن والأرصدة",
        description: "رؤية أرصدة المخازن وسجل الحركات وتوفر الباكدجات",
      },
      {
        key: "canManageStock",
        label: "التحكم في الكميات (تزويد / صرف / تسوية)",
        description: "تنفيذ حركات الزيادة والصرف والتسوية وتحديد حد العجز",
      },
      {
        key: "canManageWarehouses",
        label: "إدارة المخازن والفروع اللوجستية",
        description: "إنشاء وتعديل وحذف المخازن (حصري للإدارة العليا)",
      },
    ],
  },
  {
    title: "الإدارة العليا والنظام",
    icon: "🏛️",
    items: [
      {
        key: "canManageCompany",
        label: "بيانات الشركة والوثائق الرسمية",
        description: "تعديل السجل التجاري والبطاقة الضريبية ومستندات الشركة",
      },
      {
        key: "canManageShowrooms",
        label: "إدارة المعارض والفروع",
        description: "إضافة وتعديل وحذف المعارض وعقودها",
      },
      {
        key: "canManageRoles",
        label: "إدارة الرتب الوظيفية والصلاحيات",
        description: "التحكم في مسميات الرتب ومصفوفة الصلاحيات",
      },
      {
        key: "canManageMedia",
        label: "إدارة الوسائط (Cloudinary)",
        description: "استعراض ومراقبة وحذف الملفات والصور المرفوعة",
      },
      {
        key: "canViewSystemStatus",
        label: "عرض حالة النظام",
        description: "فحص قاعدة البيانات وإحصائيات التشغيل",
      },
    ],
  },
  {
    title: "واتساب الموظفين والتواصل",
    icon: "💬",
    items: [
      {
        key: "canManageWhatsappSessions",
        label: "التحكم في جلسات واتساب الموظفين",
        description: "ربط وفصل وتشغيل الجلسات واختيار الجلسة في ملف العميل",
      },
      {
        key: "canViewAllWhatsappChats",
        label: "استعراض محادثات ومكالمات الفريق",
        description: "تصفح محادثات ومكالمات الواتساب لجميع الموظفين",
      },
    ],
  },
];

export const ALL_PERMISSION_KEYS: PermissionKey[] = PERMISSION_GROUPS.flatMap(
  (g) => g.items.map((i) => i.key),
);

export const ROLE_BADGES: Record<string, { icon: string; badgeClass: string }> = {
  gm: {
    icon: "👑",
    badgeClass:
      "bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800",
  },
  hr: {
    icon: "🎯",
    badgeClass:
      "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800",
  },
  sales_manager: {
    icon: "📊",
    badgeClass:
      "bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800",
  },
  sales: {
    icon: "💼",
    badgeClass:
      "bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800",
  },
  production: {
    icon: "🏭",
    badgeClass:
      "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
  },
  marketing_manager: {
    icon: "📣",
    badgeClass:
      "bg-pink-100 dark:bg-pink-950/60 text-pink-700 dark:text-pink-300 border-pink-200 dark:border-pink-800",
  },
  marketing: {
    icon: "✨",
    badgeClass:
      "bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800",
  },
};

export const EXTENDED_PERMISSION_GROUPS: Array<{
  title: string;
  icon: string;
  items: Array<{ key: string; label: string; description: string }>;
}> = [
  {
    title: "التكاليف والأرباح والتحليلات",
    icon: "📈",
    items: [
      { key: "view_cost_prices", label: "عرض أسعار التكلفة والتوريد", description: "رؤية تكلفة المنتجات والأطقم" },
      { key: "manage_supply_costs", label: "تعديل أسعار التوريد", description: "تحديث أسعار التوريد للمنتجات والأطقم" },
      { key: "view_profits", label: "الاطلاع على تقارير الأرباح", description: "عرض صافي الأرباح بالجنيه والدولار" },
      { key: "view_sales_analytics", label: "تحليلات المبيعات", description: "عرض أداء مندوبي المبيعات" },
    ],
  },
  {
    title: "الخزينة والسلفيات المالية",
    icon: "🏦",
    items: [
      { key: "view_treasury", label: "عرض الخزينة والأرصدة", description: "متابعة أرصدة الخزن وحركاتها" },
      { key: "manage_treasury", label: "إدارة حركات الخزينة", description: "تسجيل الإيداعات والمصروفات والتحويلات" },
      { key: "view_advances", label: "عرض سلفيات الموظفين", description: "الاطلاع على كشوف السلفيات" },
      { key: "manage_advances", label: "صرف وسداد السلفيات", description: "صرف سلفيات جديدة وتسجيل السداد" },
    ],
  },
  {
    title: "الفواتير والتسليمات",
    icon: "🚚",
    items: [
      { key: "create_invoices", label: "إنشاء الفواتير", description: "إصدار فواتير مبيعات جديدة" },
      { key: "edit_invoices", label: "تعديل الفواتير", description: "تعديل بيانات وبنود الفواتير" },
      { key: "view_all_invoices", label: "عرض جميع فواتير الشركة", description: "رؤية فواتير كل المندوبين" },
      { key: "manage_deliveries", label: "إدارة التسليمات والمرفقات", description: "تغيير حالة التسليم ورفع الصور" },
    ],
  },
  {
    title: "الطباعة والتصدير والرقابة",
    icon: "🖨️",
    items: [
      { key: "print_reports", label: "طباعة التقارير الرسمية", description: "طباعة كشف الخزنة والأرباح والمخزون والموظف" },
      { key: "export_data", label: "تصدير البيانات Excel", description: "تصدير الجداول والتقارير" },
      { key: "view_audit_log", label: "الاطلاع على سجل الرقابة", description: "متابعة سجل التدقيق والتعديلات" },
    ],
  },
];

export function countActivePermissions(role: JobRole): number {
  const base = ALL_PERMISSION_KEYS.filter((k) => Boolean(role[k])).length;
  const ext = role.permissions
    ? Object.values(role.permissions).filter(Boolean).length
    : 0;
  return base + ext;
}
