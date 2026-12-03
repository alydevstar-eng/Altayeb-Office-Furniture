"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  getStoredEmployee,
  getStoredToken,
  type NotificationCategory,
  type NotificationItem,
  type NotificationPreferences,
  type NotificationPriority,
  type RoleKey,
} from "@/lib/api";

interface CategoryMeta {
  label: string;
  icon: string;
  prefKey: keyof Omit<NotificationPreferences, "employeeId" | "soundEnabled" | "onlyHighPriority">;
  badge: string;
}

const CATEGORY_META: Record<NotificationCategory, CategoryMeta> = {
  invoices: {
    label: "الفواتير",
    icon: "🧾",
    prefKey: "enableInvoices",
    badge: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300",
  },
  delivery: {
    label: "التوصيل",
    icon: "🚚",
    prefKey: "enableDelivery",
    badge: "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300",
  },
  customers: {
    label: "العملاء",
    icon: "👥",
    prefKey: "enableCustomers",
    badge: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
  sales: {
    label: "المبيعات",
    icon: "💼",
    prefKey: "enableSales",
    badge: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  },
  inventory: {
    label: "المخازن",
    icon: "🏭",
    prefKey: "enableInventory",
    badge: "bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300",
  },
  feedback: {
    label: "تقييمات العملاء",
    icon: "⭐",
    prefKey: "enableFeedback",
    badge: "bg-yellow-100 text-yellow-800 dark:bg-yellow-950/60 dark:text-yellow-300",
  },
  hr: {
    label: "الموارد البشرية",
    icon: "🎯",
    prefKey: "enableHr",
    badge: "bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300",
  },
  system: {
    label: "النظام",
    icon: "🔔",
    prefKey: "enableSystem",
    badge: "bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-300",
  },
};

const PRIORITY_META: Record<
  NotificationPriority,
  { label: string; badge: string; stripe: string }
> = {
  urgent: {
    label: "عاجل",
    badge: "bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-300",
    stripe: "border-r-4 border-r-red-500",
  },
  high: {
    label: "هام",
    badge: "bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300",
    stripe: "border-r-4 border-r-amber-500",
  },
  normal: {
    label: "عادي",
    badge: "bg-sky-100 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300",
    stripe: "border-r-4 border-r-sky-500",
  },
  low: {
    label: "منخفض",
    badge: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400",
    stripe: "border-r-4 border-r-slate-400",
  },
};

const ROLE_OPTIONS: { key: RoleKey; label: string }[] = [
  { key: "sales", label: "موظفي المبيعات" },
  { key: "sales_manager", label: "مدير المبيعات" },
  { key: "production", label: "الإنتاج والمخازن" },
  { key: "hr", label: "الموارد البشرية" },
  { key: "marketing_manager", label: "مدير التسويق" },
  { key: "marketing", label: "التسويق" },
  { key: "gm", label: "المدير العام" },
];

export default function NotificationsPage() {
  const router = useRouter();
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [stats, setStats] = useState({
    totalActive: 0,
    unreadCount: 0,
    urgentCount: 0,
    pinnedCount: 0,
    archivedCount: 0,
  });
  const [categoryCounts, setCategoryCounts] = useState<
    Record<string, { unread: number; total: number }>
  >({});
  const [allowedCategories, setAllowedCategories] = useState<NotificationCategory[]>([]);

  const [statusFilter, setStatusFilter] = useState<
    "active" | "unread" | "pinned" | "read" | "archived"
  >("active");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Preferences modal
  const [showPrefs, setShowPrefs] = useState(false);
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [savingPrefs, setSavingPrefs] = useState(false);

  // Broadcast modal (GM / HR / Sales Manager)
  const [showBroadcast, setShowBroadcast] = useState(false);
  const [employeesList, setEmployeesList] = useState<Employee[]>([]);
  const [bcTitle, setBcTitle] = useState("");
  const [bcMessage, setBcMessage] = useState("");
  const [bcPriority, setBcPriority] = useState<NotificationPriority>("normal");
  const [bcCategory, setBcCategory] = useState<NotificationCategory>("system");
  const [bcScope, setBcScope] = useState<"all" | "roles" | "employees">("all");
  const [bcRoles, setBcRoles] = useState<RoleKey[]>([]);
  const [bcEmpIds, setBcEmpIds] = useState<number[]>([]);
  const [bcActionUrl, setBcActionUrl] = useState("");
  const [sendingBc, setSendingBc] = useState(false);

  const loadNotifications = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        status: statusFilter,
        category: categoryFilter,
        priority: priorityFilter,
        limit: "60",
      });
      if (searchQuery.trim()) {
        qs.set("q", searchQuery.trim());
      }

      const res = await fetch(`${API_URL}/api/notifications?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!res.ok) {
        throw new Error("تعذر تحميل الإشعارات");
      }

      const data = await res.json();
      setItems(Array.isArray(data.items) ? data.items : []);
      if (data.stats) setStats(data.stats);
      setCategoryCounts(data.categoryCounts || {});
      setAllowedCategories(
        Array.isArray(data.allowedCategories) ? data.allowedCategories : [],
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "حدث خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, priorityFilter, router, searchQuery, statusFilter]);

  useEffect(() => {
    setEmployee(getStoredEmployee());
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  function notifyBellRefresh() {
    window.dispatchEvent(new Event("altayeb-notifications-refresh"));
  }

  async function handleToggleRead(item: NotificationItem) {
    const token = getStoredToken();
    if (!token) return;
    await fetch(`${API_URL}/api/notifications/${item.id}/read`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ isRead: !item.isRead }),
    });
    notifyBellRefresh();
    loadNotifications();
  }

  async function handleOpenAction(item: NotificationItem) {
    const token = getStoredToken();
    if (token && !item.isRead) {
      await fetch(`${API_URL}/api/notifications/${item.id}/read`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ isRead: true }),
      });
      notifyBellRefresh();
    }
    if (item.actionUrl) {
      router.push(item.actionUrl);
    }
  }

  async function handleTogglePin(item: NotificationItem) {
    const token = getStoredToken();
    if (!token) return;
    await fetch(`${API_URL}/api/notifications/${item.id}/pin`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ isPinned: !item.isPinned }),
    });
    notifyBellRefresh();
    loadNotifications();
  }

  async function handleToggleArchive(item: NotificationItem) {
    const token = getStoredToken();
    if (!token) return;
    await fetch(`${API_URL}/api/notifications/${item.id}/archive`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ isArchived: !item.isArchived }),
    });
    notifyBellRefresh();
    loadNotifications();
  }

  async function handleDelete(id: number) {
    const token = getStoredToken();
    if (!token) return;
    await fetch(`${API_URL}/api/notifications/${id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    notifyBellRefresh();
    loadNotifications();
  }

  async function handleMarkAllRead() {
    const token = getStoredToken();
    if (!token) return;
    await fetch(`${API_URL}/api/notifications/mark-all-read`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        category: categoryFilter !== "all" ? categoryFilter : undefined,
      }),
    });
    setSuccessMsg("تم تحديد الإشعارات كمقروءة");
    notifyBellRefresh();
    loadNotifications();
  }

  async function handleClearRead() {
    const token = getStoredToken();
    if (!token) return;
    await fetch(`${API_URL}/api/notifications/clear-read`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    setSuccessMsg("تم مسح الإشعارات المقروءة والمؤرشفة غير المثبتة");
    notifyBellRefresh();
    loadNotifications();
  }

  async function openPreferencesModal() {
    const token = getStoredToken();
    if (!token) return;
    setShowPrefs(true);
    const res = await fetch(`${API_URL}/api/notifications/preferences`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setPrefs(await res.json());
    }
  }

  async function savePreferences() {
    const token = getStoredToken();
    if (!token || !prefs) return;
    setSavingPrefs(true);
    try {
      const res = await fetch(`${API_URL}/api/notifications/preferences`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(prefs),
      });
      if (res.ok) {
        setPrefs(await res.json());
        setShowPrefs(false);
        setSuccessMsg("تم حفظ تفضيلات الإشعارات بنجاح");
      }
    } finally {
      setSavingPrefs(false);
    }
  }

  async function openBroadcastModal() {
    setShowBroadcast(true);
    const token = getStoredToken();
    if (token && employeesList.length === 0) {
      const res = await fetch(`${API_URL}/api/employees`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const list = await res.json();
        setEmployeesList(Array.isArray(list) ? list : []);
      }
    }
  }

  async function handleSendBroadcast(e: React.FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    setSendingBc(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/notifications/broadcast`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: bcTitle,
          message: bcMessage,
          priority: bcPriority,
          category: bcCategory,
          targetScope: bcScope,
          roleKeys: bcScope === "roles" ? bcRoles : undefined,
          employeeIds: bcScope === "employees" ? bcEmpIds : undefined,
          actionUrl: bcActionUrl.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "تعذر إرسال الإشعار");
      }
      setShowBroadcast(false);
      setBcTitle("");
      setBcMessage("");
      setBcActionUrl("");
      setBcRoles([]);
      setBcEmpIds([]);
      setSuccessMsg(`تم إرسال الإشعار إلى ${data.sentCount} موظف`);
      notifyBellRefresh();
      loadNotifications();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل إرسال الإشعار");
    } finally {
      setSendingBc(false);
    }
  }

  const canBroadcast =
    employee?.roleKey === "gm" ||
    employee?.roleKey === "hr" ||
    employee?.roleKey === "sales_manager";

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="h-10 w-10 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center text-xl">
              🔔
            </span>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
                مركز الإشعارات المتقدم
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                تنبيهات مخصصة لـ{" "}
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  {employee?.fullName || "الموظف"}
                </span>{" "}
                {employee?.role ? `(${employee.role})` : ""} حسب الصلاحيات
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canBroadcast && (
            <button
              type="button"
              onClick={openBroadcastModal}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold transition shadow-xs"
            >
              📣 إرسال إشعار موجه
            </button>
          )}
          <button
            type="button"
            onClick={openPreferencesModal}
            className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold transition"
          >
            ⚙️ تفضيلاتي
          </button>
          <button
            type="button"
            onClick={loadNotifications}
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
          >
            🔄 تحديث
          </button>
        </div>
      </div>

      {error && (
        <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />
      )}
      {successMsg && (
        <AlertBanner
          type="success"
          message={successMsg}
          onDismiss={() => setSuccessMsg(null)}
        />
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: "غير مقروء", value: stats.unreadCount, color: "text-amber-600 dark:text-amber-400" },
          { label: "عاجل وهام", value: stats.urgentCount, color: "text-red-600 dark:text-red-400" },
          { label: "النشطة", value: stats.totalActive, color: "text-slate-900 dark:text-white" },
          { label: "المثبتة", value: stats.pinnedCount, color: "text-sky-600 dark:text-sky-400" },
          { label: "الأرشيف", value: stats.archivedCount, color: "text-slate-500 dark:text-slate-400" },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4"
          >
            <div className="text-xs text-slate-500 dark:text-slate-400">{kpi.label}</div>
            <div className={`text-2xl font-black mt-1 ${kpi.color}`}>{kpi.value}</div>
          </div>
        ))}
      </div>

      {/* Role-Based Category Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setCategoryFilter("all")}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
            categoryFilter === "all"
              ? "bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950"
              : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          }`}
        >
          الكل ({stats.totalActive})
        </button>
        {allowedCategories.map((cat) => {
          const meta = CATEGORY_META[cat];
          const counts = categoryCounts[cat];
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                categoryFilter === cat
                  ? "bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950"
                  : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              <span>{meta.icon}</span>
              <span>{meta.label}</span>
              {counts && counts.unread > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-red-500 text-white text-[10px] font-black">
                  {counts.unread}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Filters + Bulk Controls */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: "active", label: "النشطة" },
                { key: "unread", label: "غير مقروء" },
                { key: "pinned", label: "المثبتة 📌" },
                { key: "read", label: "المقروءة" },
                { key: "archived", label: "الأرشيف 📦" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  statusFilter === tab.key
                    ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                    : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث في الإشعارات..."
              className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs w-48 sm:w-60 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold"
            >
              <option value="all">كل الأولويات</option>
              <option value="urgent">عاجل</option>
              <option value="high">هام</option>
              <option value="normal">عادي</option>
              <option value="low">منخفض</option>
            </select>
            {stats.unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="px-3 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 text-xs font-bold hover:bg-sky-100 dark:hover:bg-sky-900/60 transition"
              >
                ✓ تحديد الكل كمقروء
              </button>
            )}
            <button
              type="button"
              onClick={handleClearRead}
              className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-300 transition"
            >
              🧹 مسح المقروء
            </button>
          </div>
        </div>
      </div>

      {/* Feed */}
      {loading ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center text-sm text-slate-500">
          جاري تحميل الإشعارات...
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center space-y-2">
          <div className="text-4xl">✨</div>
          <div className="text-base font-bold text-slate-800 dark:text-slate-200">
            لا توجد إشعارات مطابقة للفلاتر الحالية
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            ستظهر هنا الإشعارات الخاصة بدورك الوظيفي وصلاحياتك فور حدوثها.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const cat = CATEGORY_META[item.category] || CATEGORY_META.system;
            const prio = PRIORITY_META[item.priority] || PRIORITY_META.normal;
            return (
              <div
                key={item.id}
                className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 transition ${
                  prio.stripe
                } ${
                  !item.isRead
                    ? "ring-1 ring-amber-400/40 bg-amber-50/30 dark:bg-amber-950/10"
                    : "opacity-90"
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="h-11 w-11 shrink-0 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-xl">
                      {cat.icon}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {item.isPinned && (
                          <span className="text-xs" title="مثبت">
                            📌
                          </span>
                        )}
                        <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                          {item.title}
                        </h3>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${cat.badge}`}>
                          {cat.label}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${prio.badge}`}>
                          {prio.label}
                        </span>
                        {!item.isRead && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-black">
                            جديد
                          </span>
                        )}
                      </div>

                      <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                        {item.message}
                      </p>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400 pt-1">
                        <span>
                          🕒{" "}
                          {new Date(item.createdAt).toLocaleString("ar-EG", {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </span>
                        {item.actorName && <span>👤 بواسطة: {item.actorName}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {item.actionUrl && (
                      <button
                        type="button"
                        onClick={() => handleOpenAction(item)}
                        className="px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-bold hover:opacity-90 transition"
                      >
                        عرض التفاصيل ←
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleToggleRead(item)}
                      title={item.isRead ? "تحديد كغير مقروء" : "تحديد كمقروء"}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold transition"
                    >
                      {item.isRead ? "غير مقروء" : "✓ مقروء"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTogglePin(item)}
                      title={item.isPinned ? "إلغاء التثبيت" : "تثبيت"}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold transition ${
                        item.isPinned
                          ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                          : "bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700"
                      }`}
                    >
                      📌
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleArchive(item)}
                      title={item.isArchived ? "إلغاء الأرشفة" : "أرشفة"}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold transition"
                    >
                      {item.isArchived ? "استعادة" : "📦"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      title="حذف"
                      className="px-2.5 py-1.5 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/70 text-xs font-semibold transition"
                    >
                      🗑️
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Preferences Modal */}
      {showPrefs && prefs && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold">⚙️ تفضيلات الإشعارات</h2>
              <button
                type="button"
                onClick={() => setShowPrefs(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {allowedCategories.map((cat) => {
                const meta = CATEGORY_META[cat];
                const checked = prefs[meta.prefKey];
                return (
                  <label
                    key={cat}
                    className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 cursor-pointer"
                  >
                    <span className="text-sm font-bold flex items-center gap-2">
                      <span>{meta.icon}</span>
                      <span>إشعارات {meta.label}</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setPrefs({ ...prefs, [meta.prefKey]: e.target.checked })
                      }
                      className="h-4 w-4 accent-amber-500"
                    />
                  </label>
                );
              })}

              <label className="flex items-center justify-between p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 cursor-pointer">
                <div>
                  <div className="text-sm font-bold">الأولوية العالية والعاجلة فقط</div>
                  <div className="text-[11px] text-slate-500">
                    تجاهل التنبيهات العادية والمنخفضة (باستثناء العاجلة)
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.onlyHighPriority}
                  onChange={(e) =>
                    setPrefs({ ...prefs, onlyHighPriority: e.target.checked })
                  }
                  className="h-4 w-4 accent-amber-500"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 cursor-pointer">
                <span className="text-sm font-bold">🔔 تفعيل صوت التنبيهات</span>
                <input
                  type="checkbox"
                  checked={prefs.soundEnabled}
                  onChange={(e) =>
                    setPrefs({ ...prefs, soundEnabled: e.target.checked })
                  }
                  className="h-4 w-4 accent-amber-500"
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowPrefs(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={savingPrefs}
                onClick={savePreferences}
                className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold disabled:opacity-50"
              >
                {savingPrefs ? "جاري الحفظ..." : "حفظ التفضيلات"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Broadcast Modal */}
      {showBroadcast && canBroadcast && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSendBroadcast}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold">📣 إرسال إشعار موجه حسب الصلاحيات</h2>
              <button
                type="button"
                onClick={() => setShowBroadcast(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1">الفئة</label>
                <select
                  value={bcCategory}
                  onChange={(e) => setBcCategory(e.target.value as NotificationCategory)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                >
                  {Object.entries(CATEGORY_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.icon} {v.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">الأولوية</label>
                <select
                  value={bcPriority}
                  onChange={(e) => setBcPriority(e.target.value as NotificationPriority)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                >
                  <option value="normal">عادي</option>
                  <option value="high">هام</option>
                  <option value="urgent">عاجل</option>
                  <option value="low">منخفض</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">الفئة المستهدفة</label>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { k: "all", label: "جميع الموظفين" },
                    { k: "roles", label: "رتب وظيفية محددة" },
                    { k: "employees", label: "موظفين محددين" },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.k}
                    type="button"
                    onClick={() => setBcScope(s.k)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                      bcScope === s.k
                        ? "bg-amber-500 text-slate-950 border-amber-500"
                        : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {bcScope === "roles" && (
              <div className="flex flex-wrap gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                {ROLE_OPTIONS.map((r) => {
                  const active = bcRoles.includes(r.key);
                  return (
                    <button
                      key={r.key}
                      type="button"
                      onClick={() =>
                        setBcRoles((prev) =>
                          active ? prev.filter((x) => x !== r.key) : [...prev, r.key],
                        )
                      }
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                        active
                          ? "bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 border-transparent"
                          : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700"
                      }`}
                    >
                      {r.label}
                    </button>
                  );
                })}
              </div>
            )}

            {bcScope === "employees" && (
              <div className="max-h-40 overflow-y-auto p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 space-y-1">
                {employeesList.map((emp) => {
                  const checked = bcEmpIds.includes(emp.id);
                  return (
                    <label
                      key={emp.id}
                      className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-800 cursor-pointer text-xs"
                    >
                      <span>
                        <span className="font-bold">{emp.fullName}</span>{" "}
                        <span className="text-slate-400">({emp.role})</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setBcEmpIds((prev) =>
                            e.target.checked
                              ? [...prev, emp.id]
                              : prev.filter((id) => id !== emp.id),
                          )
                        }
                        className="accent-amber-500"
                      />
                    </label>
                  );
                })}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold mb-1">عنوان الإشعار</label>
              <input
                required
                value={bcTitle}
                onChange={(e) => setBcTitle(e.target.value)}
                placeholder="مثال: اجتماع فريق المبيعات الساعة 2 ظهراً"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">نص الإشعار</label>
              <textarea
                required
                rows={3}
                value={bcMessage}
                onChange={(e) => setBcMessage(e.target.value)}
                placeholder="اكتب تفاصيل التنبيه أو التوجيه..."
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">رابط توجيه اختياري</label>
              <input
                value={bcActionUrl}
                onChange={(e) => setBcActionUrl(e.target.value)}
                placeholder="/crm/invoices أو /inventory"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowBroadcast(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={sendingBc}
                className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold disabled:opacity-50"
              >
                {sendingBc ? "جاري الإرسال..." : "إرسال الإشعار"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
