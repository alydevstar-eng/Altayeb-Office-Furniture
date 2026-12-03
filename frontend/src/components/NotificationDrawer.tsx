"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  API_URL,
  getStoredToken,
  type NotificationCategory,
  type NotificationItem,
  type NotificationPriority,
} from "@/lib/api";

const CATEGORY_META: Record<
  NotificationCategory,
  { label: string; icon: string; cls: string }
> = {
  invoices:  { label: "الفواتير",         icon: "🧾", cls: "bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300" },
  delivery:  { label: "التوصيل",          icon: "🚚", cls: "bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300" },
  customers: { label: "العملاء",          icon: "👥", cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" },
  sales:     { label: "المبيعات",         icon: "💼", cls: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300" },
  inventory: { label: "المخازن",          icon: "🏭", cls: "bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300" },
  feedback:  { label: "التقييمات",        icon: "⭐", cls: "bg-yellow-100 text-yellow-700 dark:bg-yellow-950 dark:text-yellow-300" },
  hr:        { label: "الموارد البشرية",  icon: "🎯", cls: "bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300" },
  system:    { label: "النظام",           icon: "🔔", cls: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300" },
};

const PRIORITY_DOT: Record<NotificationPriority, string> = {
  urgent: "bg-red-500 animate-pulse",
  high:   "bg-amber-500",
  normal: "bg-sky-500",
  low:    "bg-slate-400",
};

function formatTime(iso: string): string {
  const diff = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diff < 60)    return "الآن";
  if (diff < 3600)  return `منذ ${Math.floor(diff / 60)} د`;
  if (diff < 86400) return `منذ ${Math.floor(diff / 3600)} س`;
  return `منذ ${Math.floor(diff / 86400)} ي`;
}

const ALL_CATEGORIES = Object.keys(CATEGORY_META) as NotificationCategory[];

interface Props {
  open: boolean;
  onClose: () => void;
  onNavigate?: () => void;
}

export function NotificationDrawer({ open, onClose, onNavigate }: Props) {
  const router = useRouter();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [urgentCount, setUrgentCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [marking, setMarking] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<NotificationCategory | "">("");
  const [showUnreadOnly, setShowUnreadOnly] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);

  const fetchNotifications = useCallback(async () => {
    const token = getStoredToken();
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/notifications`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      const list: NotificationItem[] = Array.isArray(data) ? data : (data.notifications ?? []);
      setNotifications(list);
      setUnreadCount(list.filter((n) => !n.isRead).length);
      setUrgentCount(list.filter((n) => n.priority === "urgent" && !n.isRead).length);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchSummary = useCallback(async () => {
    const token = getStoredToken();
    if (!token) return;
    try {
      const res = await fetch(`${API_URL}/api/notifications/unread-count`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      setUnreadCount(Number(data.unreadCount ?? 0));
      setUrgentCount(Number(data.urgentCount ?? 0));
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    if (open) {
      void fetchNotifications();
    }
  }, [open, fetchNotifications]);

  // close on outside click
  useEffect(() => {
    function onOutside(e: MouseEvent) {
      if (drawerRef.current && !drawerRef.current.contains(e.target as Node)) {
        onClose();
      }
    }
    if (open) document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [open, onClose]);

  // close on Escape
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    if (open) document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  async function markRead(item: NotificationItem) {
    const token = getStoredToken();
    if (!token || item.isRead) return;
    try {
      await fetch(`${API_URL}/api/notifications/${item.id}/read`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ isRead: true }),
      });
      setNotifications((prev) => prev.map((n) => n.id === item.id ? { ...n, isRead: true } : n));
      setUnreadCount((c) => Math.max(0, c - 1));
      window.dispatchEvent(new Event("altayeb-notifications-refresh"));
    } catch { /* ignore */ }
  }

  async function markAllRead() {
    const token = getStoredToken();
    if (!token) return;
    setMarking(true);
    try {
      await fetch(`${API_URL}/api/notifications/mark-all-read`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({}),
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
      window.dispatchEvent(new Event("altayeb-notifications-refresh"));
    } finally {
      setMarking(false);
    }
  }

  function handleClick(item: NotificationItem) {
    void markRead(item);
    onClose();
    onNavigate?.();
    router.push(item.actionUrl || "/notifications");
  }

  const filtered = notifications.filter((n) => {
    if (categoryFilter && n.category !== categoryFilter) return false;
    if (showUnreadOnly && n.isRead) return false;
    return true;
  });

  const catCounts = ALL_CATEGORIES.reduce<Record<string, number>>((acc, cat) => {
    acc[cat] = notifications.filter((n) => n.category === cat && !n.isRead).length;
    return acc;
  }, {});

  return (
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 z-[100] bg-black/50 backdrop-blur-sm transition-opacity duration-300 ${
          open ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
        aria-hidden="true"
      />

      {/* Drawer — slides in from the right (RTL) */}
      <div
        ref={drawerRef}
        className={`fixed top-0 right-0 z-[101] h-full w-full max-w-md bg-white dark:bg-slate-900 shadow-2xl flex flex-col border-l border-slate-200 dark:border-slate-800 transition-transform duration-300 ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
        aria-label="مركز الإشعارات"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="text-xl">🔔</span>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                مركز الإشعارات
              </h2>
              <p className="text-[11px] text-slate-400">
                {unreadCount > 0
                  ? `${unreadCount} إشعار غير مقروء${urgentCount > 0 ? ` · ${urgentCount} عاجل` : ""}`
                  : "كل الإشعارات مقروءة ✓"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={marking}
                onClick={() => void markAllRead()}
                className="text-xs font-bold text-sky-600 dark:text-sky-400 hover:underline disabled:opacity-50 px-2 py-1 rounded-lg hover:bg-sky-50 dark:hover:bg-sky-950/40 transition"
              >
                {marking ? "جاري..." : "قراءة الكل"}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="h-8 w-8 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 flex items-center justify-center text-slate-500 dark:text-slate-400 transition text-sm"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Category Filter Bar */}
        <div className="shrink-0 px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 overflow-x-auto">
          <div className="flex items-center gap-1.5 min-w-max">
            <button
              type="button"
              onClick={() => setCategoryFilter("")}
              className={`px-3 py-1 rounded-full text-[11px] font-bold transition shrink-0 ${
                categoryFilter === ""
                  ? "bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
              }`}
            >
              الكل ({notifications.length})
            </button>
            {ALL_CATEGORIES.filter((cat) => notifications.some((n) => n.category === cat)).map((cat) => {
              const meta = CATEGORY_META[cat];
              const count = catCounts[cat];
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat === categoryFilter ? "" : cat)}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition shrink-0 ${
                    categoryFilter === cat
                      ? "bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  <span>{meta.icon}</span>
                  <span>{meta.label}</span>
                  {count > 0 && (
                    <span className="bg-red-500 text-white rounded-full text-[9px] min-w-[14px] h-3.5 flex items-center justify-center px-0.5">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Unread toggle */}
        <div className="shrink-0 px-4 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {filtered.length} إشعار
          </span>
          <button
            type="button"
            onClick={() => setShowUnreadOnly((v) => !v)}
            className={`flex items-center gap-1.5 text-xs font-semibold transition px-2.5 py-1 rounded-lg ${
              showUnreadOnly
                ? "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                : "text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${showUnreadOnly ? "bg-amber-500" : "bg-slate-300 dark:bg-slate-600"}`} />
            غير المقروءة فقط
          </button>
        </div>

        {/* Notification List */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="p-6 space-y-3">
              {[1,2,3,4,5].map((i) => (
                <div key={i} className="flex gap-3 items-start">
                  <div className="h-10 w-10 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-3/4 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                    <div className="h-3 w-full rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                    <div className="h-3 w-1/2 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 text-center px-6">
              <span className="text-4xl mb-3">✨</span>
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                {showUnreadOnly ? "لا توجد إشعارات غير مقروءة" : "لا توجد إشعارات"}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                {showUnreadOnly ? "كل الإشعارات تم قراءتها" : "ستظهر الإشعارات هنا عند وصولها"}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((item) => {
                const cat = CATEGORY_META[item.category] || CATEGORY_META.system;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleClick(item)}
                      className={`w-full text-right px-5 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition flex items-start gap-3.5 ${
                        !item.isRead ? "bg-amber-50/40 dark:bg-amber-950/10" : ""
                      }`}
                    >
                      {/* Icon + priority dot */}
                      <div className="relative shrink-0 h-10 w-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-lg">
                        <span>{cat.icon}</span>
                        <span
                          className={`absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-slate-900 ${PRIORITY_DOT[item.priority]}`}
                        />
                      </div>

                      {/* Content */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <span
                            className={`text-sm leading-tight ${
                              !item.isRead
                                ? "font-extrabold text-slate-900 dark:text-white"
                                : "font-semibold text-slate-700 dark:text-slate-300"
                            }`}
                          >
                            {item.isPinned && <span className="ml-1">📌</span>}
                            {item.title}
                          </span>
                          <span className="text-[11px] text-slate-400 shrink-0 mt-0.5">
                            {formatTime(item.createdAt)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed line-clamp-2">
                          {item.message}
                        </p>
                        <div className="flex items-center gap-2 mt-1.5">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${cat.cls}`}>
                            {cat.icon} {cat.label}
                          </span>
                          {!item.isRead && (
                            <span className="text-[10px] font-bold text-amber-500">● جديد</span>
                          )}
                          {item.priority === "urgent" && (
                            <span className="text-[10px] font-black text-red-600 dark:text-red-400">🚨 عاجل</span>
                          )}
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
          <Link
            href="/notifications"
            onClick={() => { onClose(); onNavigate?.(); }}
            className="block w-full text-center py-2.5 rounded-xl bg-slate-900 dark:bg-amber-500 hover:bg-slate-800 dark:hover:bg-amber-400 text-white dark:text-slate-950 text-sm font-extrabold transition"
          >
            فتح مركز الإشعارات الكامل ←
          </Link>
        </div>
      </div>
    </>
  );
}

/* ─── Hook مصاحب لفتح/إغلاق الـ Drawer من الـ Bell ─── */
export function useNotificationDrawer() {
  const [open, setOpen] = useState(false);
  return { open, openDrawer: () => setOpen(true), closeDrawer: () => setOpen(false) };
}
