"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { type Employee, getStoredEmployee } from "@/lib/api";
import { NotificationBell } from "@/components/NotificationBell";
import { useTheme } from "@/components/ThemeProvider";

/* ------------------------------------------------------------------ */
/* Breadcrumb segment map                                               */
/* ------------------------------------------------------------------ */
const SEG: Record<string, string> = {
  workspace: "مساحة العمل",
  notifications: "مركز الإشعارات",
  profile: "الملف الشخصي",
  dashboard: "لوحة التحكم",
  crm: "العملاء والمبيعات",
  customers: "سجل العملاء",
  invoices: "فواتير المبيعات",
  mine: "فواتيري",
  quotations: "عروض الأسعار",
  targets: "الأهداف والعمولات",
  feedbacks: "تقييمات العملاء",
  "sales-analytics": "تحليلات المبيعات",
  daily: "التقارير اليومية",
  evaluations: "التقييمات",
  notes: "الملاحظات",
  search: "البحث المتقدم",
  transfer: "نقل العملاء",
  catalog: "الكتالوج",
  products: "المنتجات",
  bundles: "الباكدجات",
  categories: "الأقسام والأكواد",
  inventory: "المخازن",
  adjust: "تعديل الكميات",
  movements: "سجل الحركات",
  transfers: "التحويل بين المخازن",
  suppliers: "أسعار التوريد والتكلفة",
  profits: "الأرباح (جنيه / دولار)",
  analytics: "التحليلات",
  deliveries: "متابعة التسليمات",
  treasury: "الخزينة والحركات المالية",
  advances: "السلفيات والسداد",
  hr: "الموارد البشرية",
  employees: "الموظفين",
  interviews: "المقابلات",
  management: "الإدارة العليا",
  company: "بيانات الشركة",
  showrooms: "المعارض",
  warehouses: "إدارة المخازن",
  roles: "الرتب الوظيفية",
  media: "إدارة الوسائط",
  "system-status": "حالة النظام",
  "audit-log": "سجل التدقيق",
  backup: "النسخ الاحتياطي",
  new: "إضافة جديد",
  edit: "تعديل",
};

function segLabel(s: string) {
  if (SEG[s]) return SEG[s];
  if (/^\d+$/.test(s)) return `#${s}`;
  return s.replace(/-/g, " ");
}

/* ------------------------------------------------------------------ */
/* Quick actions — Ctrl+Shift shortcuts (safe, no Chrome conflict)   */
/* ------------------------------------------------------------------ */
const QUICK_ACTIONS = [
  {
    label: "فاتورة مبيعات جديدة",
    icon: "🧾",
    href: "/crm/invoices/new",
    shortcut: "Ctrl+Shift+F",
  },
  {
    label: "عرض أسعار جديد",
    icon: "📋",
    href: "/crm/quotations/new",
    shortcut: "Ctrl+Shift+Q",
  },
  {
    label: "عميل جديد",
    icon: "👤",
    href: "/crm/customers/new",
    shortcut: "Ctrl+Shift+E",
  },
];

/* ------------------------------------------------------------------ */
/* Live Clock                                                           */
/* ------------------------------------------------------------------ */
function LiveClock() {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  if (!now) return null;

  return (
    <div className="hidden xl:flex flex-col items-end leading-none select-none gap-0.5">
      <span className="text-sm font-bold tabular-nums text-slate-700 dark:text-slate-200">
        {now.toLocaleTimeString("ar-EG", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        })}
      </span>
      <span className="text-[10px] text-slate-400">
        {now.toLocaleDateString("ar-EG", {
          weekday: "short",
          day: "numeric",
          month: "short",
        })}
      </span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Quick-actions dropdown                                               */
/* ------------------------------------------------------------------ */
function QuickActions() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onOut(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node))
        setOpen(false);
    }
    document.addEventListener("mousedown", onOut);
    return () => document.removeEventListener("mousedown", onOut);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 active:scale-95 text-white text-xs font-bold transition shadow-sm shadow-amber-500/30"
      >
        <span className="text-sm font-black leading-none">+</span>
        <span className="hidden sm:inline">جديد</span>
      </button>

      {open && (
        <div
          className="absolute left-0 top-full mt-2 w-64 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden z-50"
          dir="rtl"
        >
          <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800">
            <span className="text-[11px] font-black text-slate-400 uppercase tracking-widest">
              إنشاء جديد
            </span>
          </div>
          {QUICK_ACTIONS.map((a) => (
            <Link
              key={a.href}
              href={a.href}
              onClick={() => setOpen(false)}
              className="flex items-center justify-between px-4 py-3 hover:bg-amber-50 dark:hover:bg-amber-950/30 transition group"
            >
              <div className="flex items-center gap-3">
                <span className="text-lg">{a.icon}</span>
                <span className="text-sm text-slate-700 dark:text-slate-200 font-semibold">
                  {a.label}
                </span>
              </div>
              <kbd className="text-[10px] font-mono text-slate-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 opacity-70 group-hover:opacity-100 transition">
                {a.shortcut}
              </kbd>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Search trigger                                                       */
/* ------------------------------------------------------------------ */
function SearchTrigger() {
  return (
    <button
      onClick={() =>
        window.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "s",
            code: "KeyS",
            ctrlKey: true,
            shiftKey: true,
            bubbles: true,
          })
        )
      }
      className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 text-xs font-medium transition border border-slate-200 dark:border-slate-700"
    >
      <svg
        className="h-3.5 w-3.5 shrink-0"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={2.5}
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z"
        />
      </svg>
      <span className="hidden md:inline">بحث سريع...</span>
      <kbd className="hidden md:inline px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 font-mono text-[10px] text-slate-500 dark:text-slate-400 border border-slate-300 dark:border-slate-600">
        Ctrl+Shift+S
      </kbd>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Keyboard shortcuts hint button                                       */
/* ------------------------------------------------------------------ */
function ShortcutsButton() {
  return (
    <button
      onClick={() =>
        window.dispatchEvent(new CustomEvent("altayeb-open-shortcuts"))
      }
      title="اختصارات لوحة المفاتيح (Ctrl + /)"
      className="h-8 w-8 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition text-base"
    >
      ⌨️
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Theme toggle                                                         */
/* ------------------------------------------------------------------ */
function ThemeBtn() {
  const { theme, toggleTheme } = useTheme();
  return (
    <button
      onClick={toggleTheme}
      title={theme === "dark" ? "الوضع النهاري" : "الوضع الليلي"}
      className="h-8 w-8 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition text-base"
    >
      {theme === "dark" ? "☀️" : "🌙"}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Profile pill (avatar + name + role)                                  */
/* ------------------------------------------------------------------ */
function ProfilePill({ employee }: { employee: Employee }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onOut(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node))
        setOpen(false);
    }
    document.addEventListener("mousedown", onOut);
    return () => document.removeEventListener("mousedown", onOut);
  }, []);

  const initials = employee.fullName
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("");

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 px-2 py-1 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition"
        title={employee.fullName}
      >
        {/* Avatar */}
        {employee.avatarUrl ? (
          <img
            src={employee.avatarUrl}
            alt={employee.fullName}
            className="h-7 w-7 rounded-full object-cover border-2 border-amber-400/70 shrink-0"
          />
        ) : (
          <div className="h-7 w-7 rounded-full bg-amber-500 text-slate-950 font-black text-xs flex items-center justify-center shrink-0 border-2 border-amber-400/50">
            {initials}
          </div>
        )}
        {/* Name + role — hidden on small desktops */}
        <div className="hidden lg:flex flex-col items-start leading-none">
          <span className="text-xs font-bold text-slate-800 dark:text-slate-100 max-w-[110px] truncate">
            {employee.fullName}
          </span>
          <span className="text-[10px] text-slate-400 mt-0.5 max-w-[110px] truncate">
            {employee.role}
          </span>
        </div>
        <svg
          className={`h-3 w-3 text-slate-400 transition-transform shrink-0 ${open ? "rotate-180" : ""}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2.5}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <div
          className="absolute left-0 top-full mt-2 w-56 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden z-50"
          dir="rtl"
        >
          {/* Header */}
          <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-100 dark:border-slate-800">
            <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
              {employee.fullName}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5 truncate">
              {employee.role}
              {employee.employeeCode ? ` • ${employee.employeeCode}` : ""}
            </div>
            {employee.showroomName && (
              <div className="text-[11px] text-amber-500 mt-0.5 truncate">
                📍 {employee.showroomName}
              </div>
            )}
          </div>

          {/* Menu items */}
          <Link
            href="/profile"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition text-sm text-slate-700 dark:text-slate-200"
          >
            <span>👤</span>
            <span>الملف الشخصي</span>
          </Link>
          <Link
            href="/crm/whatsapp/my"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 px-4 py-2.5 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition text-sm text-emerald-700 dark:text-emerald-300 font-semibold"
          >
            <span>📱</span>
            <span>واتسابي</span>
          </Link>
          <Link
            href="/notifications"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition text-sm text-slate-700 dark:text-slate-200"
          >
            <span>🔔</span>
            <span>مركز الإشعارات</span>
          </Link>
          <Link
            href="/hr/my-attendance"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 px-4 py-2.5 hover:bg-sky-50 dark:hover:bg-sky-950/40 transition text-sm text-sky-700 dark:text-sky-300 font-semibold"
          >
            <span>🗓️</span>
            <span>حضوري وإجازاتي</span>
          </Link>

          <div className="border-t border-slate-100 dark:border-slate-800 mx-3 my-1" />

          <button
            onClick={() => {
              setOpen(false);
              window.dispatchEvent(new CustomEvent("altayeb-open-shortcuts"));
            }}
            className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition text-sm text-slate-700 dark:text-slate-200 text-right"
          >
            <span>⌨️</span>
            <span>اختصارات لوحة المفاتيح</span>
          </button>

          <div className="border-t border-slate-100 dark:border-slate-800 mx-3 my-1" />

          <button
            onClick={() => {
              setOpen(false);
              window.dispatchEvent(new CustomEvent("altayeb-logout"));
            }}
            className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-red-50 dark:hover:bg-red-950/30 transition text-sm text-red-500 dark:text-red-400 text-right"
          >
            <span>🚪</span>
            <span>تسجيل الخروج</span>
          </button>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Topbar Breadcrumb                                                    */
/* ------------------------------------------------------------------ */
function TopbarBreadcrumb() {
  const pathname = usePathname();
  if (!pathname) return null;

  const segments = pathname.split("/").filter(Boolean);
  if (segments.length === 0) return null;

  const crumbs = segments.map((seg, idx) => ({
    label: segLabel(seg),
    href: "/" + segments.slice(0, idx + 1).join("/"),
    isLast: idx === segments.length - 1,
  }));

  return (
    <nav
      aria-label="مسار التنقل"
      className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 min-w-0 overflow-hidden"
      dir="rtl"
    >
      <Link
        href="/workspace"
        className="shrink-0 hover:text-amber-600 dark:hover:text-amber-400 transition"
      >
        🏠
      </Link>
      {crumbs.map((c) => (
        <span key={c.href} className="flex items-center gap-1 min-w-0 shrink-0">
          <span className="text-slate-300 dark:text-slate-700 text-[10px]">
            ◂
          </span>
          {c.isLast ? (
            <span className="font-bold text-slate-800 dark:text-slate-100 truncate max-w-[200px]">
              {c.label}
            </span>
          ) : (
            <Link
              href={c.href}
              className="hover:text-amber-600 dark:hover:text-amber-400 transition truncate max-w-[120px]"
            >
              {c.label}
            </Link>
          )}
        </span>
      ))}
    </nav>
  );
}

/* ------------------------------------------------------------------ */
/* HIDE_PATHS                                                           */
/* ------------------------------------------------------------------ */
const ERP_PREFIXES = [
  "/workspace", "/notifications", "/profile", "/dashboard", "/meetings",
  "/analytics", "/catalog", "/crm", "/hr", "/inventory", "/management", "/customers",
];

/* ------------------------------------------------------------------ */
/* Main Topbar                                                          */
/* ------------------------------------------------------------------ */
export function Topbar() {
  const pathname = usePathname();
  const [employee, setEmployee] = useState<Employee | null>(null);

  /* sync employee from localStorage (same event bus as Sidebar) */
  useEffect(() => {
    setEmployee(getStoredEmployee());
    function sync() {
      setEmployee(getStoredEmployee());
    }
    window.addEventListener("altayeb-auth-change", sync);
    return () => window.removeEventListener("altayeb-auth-change", sync);
  }, []);

  if (!pathname) return null;
  const isErpRoute = ERP_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (!isErpRoute) return null;

  return (
    <header
      dir="rtl"
      className="no-print hidden lg:flex sticky top-0 z-30 h-14 px-5 items-center gap-3
        bg-white/95 dark:bg-slate-900/95 backdrop-blur-md
        border-b border-slate-200 dark:border-slate-800
        shadow-sm shadow-black/[0.04] dark:shadow-black/20"
    >
      {/* ── Right: Breadcrumb ── */}
      <div className="flex-1 min-w-0">
        <TopbarBreadcrumb />
      </div>

      {/* ── Left: action strip ── */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* Clock */}
        <LiveClock />
        <div className="hidden xl:block w-px h-5 bg-slate-200 dark:bg-slate-700 mx-1" />

        {/* Search */}
        <SearchTrigger />

        {/* Quick create */}
        <QuickActions />

        <div className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-0.5" />

        {/* Notification bell (desktop variant) */}
        {employee && (
          <NotificationBell variant="topbar" />
        )}

        {/* Keyboard shortcuts */}
        <ShortcutsButton />

        {/* Theme */}
        <ThemeBtn />

        <div className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-0.5" />

        {/* My WhatsApp quick button next to Profile */}
        {employee && (
          <Link
            href="/crm/whatsapp/my"
            title="واتسابي — ربط حسابك ومتابعة محادثاتك"
            className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/60 transition"
          >
            <span>📱</span>
            <span>واتسابي</span>
          </Link>
        )}

        {/* Profile pill */}
        {employee && <ProfilePill employee={employee} />}
      </div>
    </header>
  );
}
