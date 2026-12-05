"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  clearStoredAuth,
  type Employee,
  getStoredEmployee,
} from "@/lib/api";
import { NotificationBell } from "./NotificationBell";
import { useTheme } from "./ThemeProvider";

/* ------------------------------------------------------------------ */
/* Pinned favorites                                                     */
/* ------------------------------------------------------------------ */
const FAVORITES_KEY = "altayeb_pinned_pages";
const MAX_PINS = 5;

function loadPins(): string[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(FAVORITES_KEY) ?? "[]");
  } catch {
    return [];
  }
}
function savePins(pins: string[]) {
  localStorage.setItem(FAVORITES_KEY, JSON.stringify(pins));
}

/* ------------------------------------------------------------------ */
/* Nav tree                                                             */
/* ------------------------------------------------------------------ */
interface NavChild { href: string; label: string; icon: string }
interface NavNode  { href: string; label: string; icon: string; badge?: string; children?: NavChild[] }

function buildNav(employee: Employee): NavNode[] {
  const { roleKey } = employee;
  const isSales   = roleKey === "sales";
  const isSalesMgr= roleKey === "sales_manager";
  const isProd    = roleKey === "production";
  const isHR      = roleKey === "hr";
  const isGM      = roleKey === "gm";

  const nodes: NavNode[] = [
    { href: "/workspace", label: "مساحة العمل", icon: "🏠" },
    { href: "/meetings", label: "الاجتماعات والتعاون", icon: "🎥" },
    { href: "/hr/payroll/me", label: "مرتبي وكشف حسابي", icon: "🧮" },
  ];

  /* CRM */
  if (isSales || isSalesMgr || isGM) {
    nodes.push({
      href: "/crm", label: "العملاء والمبيعات", icon: "🏢",
      children: [
        { href: "/crm/customers",   label: "سجل العملاء",         icon: "👥" },
        { href: "/crm/quotations",  label: "عروض الأسعار",         icon: "📋" },
        { href: "/crm/invoices",    label: "فواتير المبيعات",       icon: "🧾" },
        { href: "/crm/invoices/mine", label: "فواتيري",            icon: "📄" },
        { href: "/crm/deliveries",  label: "متابعة التسليمات",      icon: "🚚" },
        { href: "/crm/targets",     label: "الأهداف والعمولات",     icon: "🎯" },
        ...(isSalesMgr || isGM ? [
          { href: "/crm/whatsapp",         label: "واتساب الموظفين",   icon: "💬" },
          { href: "/crm/feedbacks",        label: "تقييمات العملاء",  icon: "⭐" },
        ] : []),
      ],
    });
  }

  /* Catalog */
  if (isProd || isSales || isSalesMgr || isGM) {
    nodes.push({
      href: "/catalog", label: "الكتالوج والمنتجات", icon: "📦",
      children: [
        { href: "/catalog/products",   label: "المنتجات والمتغيرات", icon: "🪑" },
        { href: "/catalog/bundles",    label: "الباكدجات والأطقم",   icon: "🎁" },
        { href: "/catalog/portfolio",  label: "سابقة الأعمال",       icon: "📸" },
        ...(isProd || isGM ? [
          { href: "/catalog/categories",   label: "الأقسام والأكواد",       icon: "🗂️" },
          { href: "/catalog/suppliers",    label: "أسعار التوريد والتكلفة", icon: "💵" },
        ] : []),
      ],
    });
  }

  /* Analytics */
  if (isProd || isGM || isSalesMgr) {
    nodes.push({
      href: "/analytics", label: "التحليلات", icon: "📊",
      children: [
        ...(isProd || isGM ? [
          { href: "/analytics/profits",         label: "الأرباح (جنيه / دولار)", icon: "📈" },
        ] : []),
        ...(isSalesMgr || isGM ? [
          { href: "/analytics/sales-analytics", label: "تحليلات المبيعات",        icon: "📊" },
        ] : []),
      ],
    });
  }

  /* Inventory */
  if (isProd || isSales || isSalesMgr || isGM) {
    const invChildren: NavChild[] = (isProd || isGM)
      ? [
          { href: "/inventory/adjust",    label: "التحكم في الكميات",      icon: "⚙️" },
          { href: "/inventory/movements", label: "سجل الحركات والملاحظات", icon: "📋" },
          { href: "/inventory/transfers", label: "التحويل بين المخازن",     icon: "🚚" },
          ...(isProd ? [
            { href: "/crm/deliveries",    label: "متابعة تسليم الفواتير",   icon: "📦" },
          ] : []),
        ]
      : [];
    nodes.push({
      href: "/inventory",
      label: "المخازن والمخزون",
      icon: "🏭",
      ...(invChildren.length > 0 ? { children: invChildren } : {}),
    });
  }

  /* HR */
  if (isHR || isSalesMgr || isGM) {
    nodes.push({
      href: "/hr", label: "الموارد البشرية", icon: "👔",
      children: [
        { href: "/hr/employees",   label: "الموظفين",              icon: "🧑‍💼" },
        ...(isHR || isGM ? [
          { href: "/hr/attendance",         label: "الحضور والغياب",        icon: "🗓️" },
          { href: "/hr/leaves",             label: "طلبات الإجازات",        icon: "🌴" },
          { href: "/hr/payroll",            label: "المركز المالي للموظفين", icon: "💰" },
          { href: "/hr/payroll/adjustments", label: "الجزاءات والخصومات",    icon: "⚖️" },
          { href: "/hr/payroll/payrolls",    label: "مسير الرواتب",          icon: "🧾" },
          { href: "/hr/advances",    label: "السلفيات والسداد",      icon: "💸" },
          { href: "/hr/evaluations", label: "تقييمات الأداء",       icon: "📈" },
          { href: "/hr/interviews",  label: "المقابلات وفرص التعيين", icon: "📋" },
          ...(isGM
            ? [{ href: "/hr/roles", label: "الرتب والنطاقات الوظيفية", icon: "🛡️" }]
            : []),
        ] : []),
      ],
    });
  }

  /* Management */
  if (isGM) {
    nodes.push({
      href: "/management", label: "الإدارة العليا", icon: "🏛️",
      children: [
        { href: "/management/company",       label: "بيانات الشركة",          icon: "🏢" },
        { href: "/management/treasury",      label: "الخزينة والحركات المالية", icon: "🏦" },
        { href: "/management/showrooms",     label: "المعارض",                icon: "🪟" },
        { href: "/management/warehouses",    label: "إدارة المخازن",           icon: "🏭" },
        { href: "/management/media",         label: "إدارة الوسائط",           icon: "🖼️" },
        { href: "/management/system-status", label: "حالة النظام",             icon: "🖥️" },
        { href: "/management/audit-log",     label: "سجل الرقابة والتدقيق",    icon: "🕵️" },
        { href: "/management/backup",        label: "النسخ الاحتياطي",         icon: "💾" },
      ],
    });
  }

  return nodes;
}

/* ------------------------------------------------------------------ */
/* ERP route guard                                                      */
/* ------------------------------------------------------------------ */
const ERP_PREFIXES = [
  "/workspace", "/notifications", "/profile", "/dashboard", "/meetings",
  "/analytics", "/catalog", "/crm", "/hr", "/inventory", "/management", "/customers",
];

/* ------------------------------------------------------------------ */
/* Sidebar component                                                    */
/* ------------------------------------------------------------------ */
export function Sidebar() {
  const pathname = usePathname();
  const router   = useRouter();
  const { theme, toggleTheme } = useTheme();

  const [employee,   setEmployee]   = useState<Employee | null>(null);
  const [collapsed,  setCollapsed]  = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pins,       setPins]       = useState<string[]>([]);
  const [openMenus,  setOpenMenus]  = useState<Record<string, boolean>>({});

  /* sync employee */
  useEffect(() => {
    const sync = () => setEmployee(getStoredEmployee());
    sync();
    window.addEventListener("altayeb-auth-change", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("altayeb-auth-change", sync);
      window.removeEventListener("storage", sync);
    };
  }, [pathname]);

  /* load pins */
  useEffect(() => { setPins(loadPins()); }, []);

  /* handle logout from Topbar profile pill */
  useEffect(() => {
    function onLogout() {
      clearStoredAuth();
      setEmployee(null);
      setMobileOpen(false);
      router.push("/login");
    }
    window.addEventListener("altayeb-logout", onLogout);
    return () => window.removeEventListener("altayeb-logout", onLogout);
  }, [router]);

  function handleLogout() {
    clearStoredAuth();
    setEmployee(null);
    setMobileOpen(false);
    router.push("/login");
  }

  function togglePin(href: string) {
    setPins((prev) => {
      const next = prev.includes(href)
        ? prev.filter((p) => p !== href)
        : prev.length >= MAX_PINS ? prev : [...prev, href];
      savePins(next);
      return next;
    });
  }

  function toggleMenu(href: string) {
    setOpenMenus((prev) => ({ ...prev, [href]: !prev[href] }));
  }

  /* route guard */
  const isErpRoute =
    pathname === "/" ||
    pathname === "/login" ||
    ERP_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  if (!isErpRoute) return null;

  /* nav data */
  const navNodes: NavNode[] = employee
    ? buildNav(employee)
    : [
        { href: "/",      label: "الرئيسية",      icon: "🏠" },
        { href: "/login", label: "دخول الموظفين", icon: "🔑" },
      ];

  /* all leaf links (for pinned lookup) */
  const allLinks: NavChild[] = [];
  navNodes.forEach((n) => {
    allLinks.push({ href: n.href, label: n.label, icon: n.icon });
    n.children?.forEach((c) => allLinks.push(c));
  });

  return (
    <>
      {/* ══════════════════════════════════════════════════
          MOBILE TOP BAR (lg:hidden)
      ══════════════════════════════════════════════════ */}
      <div className="lg:hidden sticky top-0 z-40 h-14 px-3 sm:px-5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <Link href={employee ? "/workspace" : "/"} className="flex items-center gap-2.5 min-w-0">
          <img
            src="/logo.png"
            alt="شركة الطيب للأثاث المكتبي"
            className="h-8 w-8 shrink-0 rounded-lg object-contain bg-white p-0.5 shadow-xs"
          />
          <span className="font-bold text-sm text-slate-900 dark:text-white truncate">
            الطيب للأثاث المكتبي
          </span>
        </Link>
        <div className="flex items-center gap-2 shrink-0">
          {employee && (
            <NotificationBell variant="topbar" onNavigate={() => setMobileOpen(false)} />
          )}
          <button
            onClick={toggleTheme}
            className="h-9 w-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center text-sm"
          >
            {theme === "dark" ? "☀️" : "🌙"}
          </button>
          <button
            onClick={() => setMobileOpen((v) => !v)}
            className="px-3 py-2 rounded-xl bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-bold flex items-center gap-1.5"
          >
            <span>{mobileOpen ? "✕" : "☰"}</span>
            <span className="hidden sm:inline">{mobileOpen ? "إغلاق" : "القائمة"}</span>
          </button>
        </div>
      </div>

      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="lg:hidden fixed inset-0 z-40 bg-black/55 backdrop-blur-xs"
        />
      )}

      {/* ══════════════════════════════════════════════════
          SIDEBAR (desktop sticky + mobile drawer)
      ══════════════════════════════════════════════════ */}
      <aside
        className={`
          fixed lg:sticky top-0 right-0 z-50
          h-dvh lg:h-screen shrink-0
          bg-slate-900 dark:bg-slate-950 text-white
          border-l border-slate-800
          flex flex-col
          transition-all duration-300
          ${collapsed ? "lg:w-20" : "lg:w-64"}
          ${mobileOpen ? "translate-x-0 w-[85vw] max-w-72 shadow-2xl" : "translate-x-full lg:translate-x-0"}
        `}
      >
        {/* Collapse toggle (desktop) */}
        <button
          onClick={() => setCollapsed((v) => !v)}
          title={collapsed ? "توسيع القائمة" : "طي القائمة"}
          className="hidden lg:flex absolute -left-3.5 top-5 z-50 h-7 w-7 items-center justify-center rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow-md border-2 border-slate-50 dark:border-slate-950 transition"
        >
          {collapsed ? "«" : "»"}
        </button>

        {/* ── Brand header ── */}
        <div className="h-16 px-4 border-b border-slate-800/80 flex items-center shrink-0">
          <Link
            href={employee ? "/workspace" : "/"}
            onClick={() => setMobileOpen(false)}
            className={`flex items-center gap-3 overflow-hidden w-full ${collapsed ? "justify-center" : ""}`}
          >
            <img
              src="/logo.png"
              alt="شركة الطيب للأثاث المكتبي"
              className="h-9 w-9 shrink-0 rounded-xl object-contain bg-white p-0.5 shadow-sm"
            />
            {!collapsed && (
              <div className="truncate">
                <div className="font-bold text-sm leading-tight text-white">الطيب للأثاث المكتبي</div>
                <div className="text-[11px] text-slate-400">Altayeb Enterprise</div>
              </div>
            )}
          </Link>
        </div>

        {/* ── Nav links (scrollable) ── */}
        <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-transparent">
          <nav className="p-3 space-y-1">

            {/* ⭐ Pinned favourites */}
            {!collapsed && pins.length > 0 && employee && (() => {
              const pinnedItems = pins
                .map((h) => allLinks.find((l) => l.href === h))
                .filter(Boolean) as NavChild[];
              if (pinnedItems.length === 0) return null;
              return (
                <div className="mb-3">
                  <div className="px-2 mb-1.5 text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5">
                    <span>⭐</span><span>المفضلة</span>
                  </div>
                  <div className="space-y-0.5">
                    {pinnedItems.map((item) => {
                      const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
                      return (
                        <div key={item.href} className="flex items-center gap-1">
                          <Link
                            href={item.href}
                            onClick={() => setMobileOpen(false)}
                            className={`flex-1 flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                              isActive
                                ? "bg-amber-500 text-slate-950 font-bold"
                                : "text-slate-300 hover:bg-slate-800 hover:text-white"
                            }`}
                          >
                            <span className="shrink-0">{item.icon}</span>
                            <span className="truncate">{item.label}</span>
                          </Link>
                          <button
                            type="button"
                            onClick={() => togglePin(item.href)}
                            title="إزالة من المفضلة"
                            className="h-6 w-6 rounded-lg text-amber-400 hover:text-red-400 hover:bg-slate-800 flex items-center justify-center text-[11px] transition shrink-0"
                          >
                            ★
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-3 border-t border-slate-800" />
                </div>
              );
            })()}

            {/* Nav nodes */}
            {navNodes.map((node) => {
              const isExact      = pathname === node.href;
              const isSection    = node.href !== "/" && pathname.startsWith(node.href);
              const hasChildren  = Boolean(node.children?.length);
              const isExpanded   = openMenus[node.href] !== undefined ? openMenus[node.href] : isSection;

              return (
                <div key={node.href} className="space-y-0.5">
                  {/* Parent row */}
                  <div className="flex items-center gap-1">
                    <Link
                      href={node.href}
                      onClick={() => setMobileOpen(false)}
                      title={collapsed ? node.label : undefined}
                      className={`
                        flex-1 flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition
                        ${isExact
                          ? "bg-amber-500 text-slate-950 font-bold shadow-sm"
                          : isSection && hasChildren
                            ? "bg-slate-800/80 text-amber-400 font-semibold"
                            : "text-slate-300 hover:bg-slate-800 hover:text-white"
                        }
                        ${collapsed ? "justify-center px-2" : ""}
                      `}
                    >
                      <span className="text-base shrink-0">{node.icon}</span>
                      {!collapsed && <span className="truncate flex-1">{node.label}</span>}
                      {!collapsed && node.badge && (
                        <span className="ml-auto px-1.5 py-0.5 rounded-full bg-red-500 text-white text-[10px] font-bold leading-none">
                          {node.badge}
                        </span>
                      )}
                    </Link>
                    {!collapsed && hasChildren && (
                      <button
                        type="button"
                        onClick={() => toggleMenu(node.href)}
                        className="h-8 w-7 rounded-lg text-slate-500 hover:text-white hover:bg-slate-800 flex items-center justify-center text-xs transition shrink-0"
                      >
                        <span className={`transition-transform duration-200 inline-block ${isExpanded ? "rotate-90" : ""}`}>
                          ▸
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Children */}
                  {!collapsed && hasChildren && isExpanded && (
                    <div className="mr-4 pr-3 border-r border-slate-800/80 space-y-0.5 py-0.5">
                      {node.children!.map((child) => {
                        const childActive = pathname === child.href || pathname.startsWith(child.href + "/");
                        const isPinned    = pins.includes(child.href);
                        return (
                          <div key={child.href} className="group flex items-center gap-1">
                            <Link
                              href={child.href}
                              onClick={() => setMobileOpen(false)}
                              className={`
                                flex-1 flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition
                                ${childActive
                                  ? "bg-amber-500/90 text-slate-950 font-bold shadow-xs"
                                  : "text-slate-400 hover:bg-slate-800/70 hover:text-white"
                                }
                              `}
                            >
                              <span className="text-sm shrink-0">{child.icon}</span>
                              <span className="truncate">{child.label}</span>
                            </Link>
                            <button
                              type="button"
                              onClick={() => togglePin(child.href)}
                              title={isPinned ? "إزالة من المفضلة" : "إضافة للمفضلة"}
                              className={`
                                h-6 w-6 rounded-lg flex items-center justify-center text-[11px] transition shrink-0
                                opacity-0 group-hover:opacity-100
                                ${isPinned
                                  ? "text-amber-400 hover:text-red-400 hover:bg-slate-800 !opacity-100"
                                  : "text-slate-500 hover:text-amber-400 hover:bg-slate-800"
                                }
                              `}
                            >
                              {isPinned ? "★" : "☆"}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        </div>

        {/* ── Bottom: Profile card (mobile only — desktop uses Topbar) ── */}
        {employee && (
          <div className={`shrink-0 border-t border-slate-800/80 p-3 ${collapsed ? "flex flex-col items-center gap-2" : "space-y-2"}`}>

            {/* Mobile: show notification bell + theme here (desktop has Topbar) */}
            <div className="lg:hidden flex items-center gap-2 w-full">
              <NotificationBell variant="topbar" onNavigate={() => setMobileOpen(false)} />
              <button
                onClick={toggleTheme}
                className="flex-1 flex items-center justify-between px-3 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700/60 text-slate-200 text-xs font-semibold transition"
              >
                <div className="flex items-center gap-2">
                  <span>{theme === "dark" ? "🌙" : "☀️"}</span>
                  <span>{theme === "dark" ? "الوضع الليلي" : "الوضع النهاري"}</span>
                </div>
                <span className={`w-9 h-5 rounded-full p-0.5 flex items-center transition-colors ${theme === "dark" ? "bg-amber-500 justify-start" : "bg-slate-600 justify-end"}`}>
                  <span className="h-4 w-4 rounded-full bg-white shadow-xs" />
                </span>
              </button>
            </div>

            {/* Profile link */}
            <Link
              href="/profile"
              onClick={() => setMobileOpen(false)}
              title={collapsed ? `${employee.fullName} — الملف الشخصي` : undefined}
              className={`flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-800/60 hover:bg-slate-800 border border-slate-700/70 transition w-full ${collapsed ? "justify-center p-2" : ""}`}
            >
              {employee.avatarUrl ? (
                <img
                  src={employee.avatarUrl}
                  alt={employee.fullName}
                  className="h-9 w-9 rounded-full object-cover border-2 border-amber-400/70 shrink-0"
                />
              ) : (
                <div className="h-9 w-9 rounded-full bg-amber-500 text-slate-950 font-black text-sm flex items-center justify-center shrink-0">
                  {employee.fullName.charAt(0)}
                </div>
              )}
              {!collapsed && (
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-amber-300 truncate">{employee.fullName}</div>
                  <div className="text-[11px] text-slate-400 truncate mt-0.5">
                    {employee.role}{employee.employeeCode ? ` • ${employee.employeeCode}` : ""}
                  </div>
                </div>
              )}
            </Link>

            {/* Logout */}
            <button
              onClick={handleLogout}
              title={collapsed ? "تسجيل الخروج" : undefined}
              className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-red-600/10 hover:bg-red-600 text-red-400 hover:text-white text-xs font-semibold transition border border-red-500/20 ${collapsed ? "justify-center px-2" : ""}`}
            >
              <span>🚪</span>
              {!collapsed && <span>تسجيل الخروج</span>}
            </button>
          </div>
        )}
      </aside>
    </>
  );
}
