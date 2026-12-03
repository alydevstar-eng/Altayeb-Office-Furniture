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
  { label: string; icon: string; badge: string }
> = {
  invoices: {
    label: "الفواتير",
    icon: "🧾",
    badge: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300",
  },
  delivery: {
    label: "التوصيل",
    icon: "🚚",
    badge: "bg-sky-500/15 text-sky-600 dark:text-sky-300",
  },
  customers: {
    label: "العملاء",
    icon: "👥",
    badge: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300",
  },
  sales: {
    label: "المبيعات",
    icon: "💼",
    badge: "bg-amber-500/15 text-amber-600 dark:text-amber-300",
  },
  inventory: {
    label: "المخازن",
    icon: "🏭",
    badge: "bg-orange-500/15 text-orange-600 dark:text-orange-300",
  },
  feedback: {
    label: "التقييمات",
    icon: "⭐",
    badge: "bg-yellow-500/15 text-yellow-600 dark:text-yellow-300",
  },
  hr: {
    label: "الموارد البشرية",
    icon: "🎯",
    badge: "bg-purple-500/15 text-purple-600 dark:text-purple-300",
  },
  system: {
    label: "النظام",
    icon: "🔔",
    badge: "bg-slate-500/15 text-slate-600 dark:text-slate-300",
  },
};

const PRIORITY_DOT: Record<NotificationPriority, string> = {
  urgent: "bg-red-500 animate-pulse",
  high: "bg-amber-500",
  normal: "bg-sky-500",
  low: "bg-slate-400",
};

function formatRelativeTime(iso: string): string {
  const diff = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diff < 60) return "الآن";
  if (diff < 3600) return `منذ ${Math.floor(diff / 60)} د`;
  if (diff < 86400) return `منذ ${Math.floor(diff / 3600)} س`;
  return `منذ ${Math.floor(diff / 86400)} ي`;
}

export function NotificationBell({
  variant = "sidebar",
  collapsed = false,
  onNavigate,
}: {
  variant?: "sidebar" | "topbar";
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [urgentCount, setUrgentCount] = useState(0);
  const [latest, setLatest] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const fetchSummary = useCallback(async () => {
    const token = getStoredToken();
    if (!token) return;
    try {
      const res = await fetch(`${API_URL}/api/notifications/unread-count`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      setUnreadCount(Number(data.unreadCount || 0));
      setUrgentCount(Number(data.urgentCount || 0));
      setLatest(Array.isArray(data.latest) ? data.latest : []);
    } catch {
      // ignore transient network errors during background polling
    }
  }, []);

  useEffect(() => {
    fetchSummary();
    if (
      typeof window !== "undefined" &&
      !sessionStorage.getItem("altayeb_due_checked")
    ) {
      const token = getStoredToken();
      if (token) {
        sessionStorage.setItem("altayeb_due_checked", "1");
        fetch(`${API_URL}/api/invoices/check-due-installments`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        })
          .then((r) => {
            if (r.ok) fetchSummary();
          })
          .catch(() => undefined);
      }
    }
    const timer = setInterval(fetchSummary, 25000);
    const onRefresh = () => fetchSummary();
    window.addEventListener("altayeb-notifications-refresh", onRefresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("altayeb-notifications-refresh", onRefresh);
    };
  }, [fetchSummary]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleOutside);
    }
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  async function handleItemClick(item: NotificationItem) {
    const token = getStoredToken();
    if (token && !item.isRead) {
      try {
        await fetch(`${API_URL}/api/notifications/${item.id}/read`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ isRead: true }),
        });
        window.dispatchEvent(new Event("altayeb-notifications-refresh"));
      } catch {
        // ignore
      }
    }
    setOpen(false);
    onNavigate?.();
    if (item.actionUrl) {
      router.push(item.actionUrl);
    } else {
      router.push("/notifications");
    }
  }

  async function handleMarkAllRead() {
    const token = getStoredToken();
    if (!token) return;
    setLoading(true);
    try {
      await fetch(`${API_URL}/api/notifications/mark-all-read`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({}),
      });
      await fetchSummary();
      window.dispatchEvent(new Event("altayeb-notifications-refresh"));
    } finally {
      setLoading(false);
    }
  }

  const badgeLabel = unreadCount > 99 ? "99+" : String(unreadCount);

  return (
    <div ref={containerRef} className="relative">
      {variant === "topbar" ? (
        <button
          type="button"
          onClick={() => {
            setOpen((v) => !v);
            fetchSummary();
          }}
          aria-label="الإشعارات"
          className="relative h-9 w-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center text-base hover:bg-slate-200 dark:hover:bg-slate-700 transition"
        >
          <span>🔔</span>
          {unreadCount > 0 && (
            <span
              className={`absolute -top-1 -left-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-black text-white flex items-center justify-center shadow-sm ${
                urgentCount > 0 ? "bg-red-600 animate-bounce" : "bg-amber-500 text-slate-950"
              }`}
            >
              {badgeLabel}
            </span>
          )}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => {
            setOpen((v) => !v);
            fetchSummary();
          }}
          title={collapsed ? `الإشعارات (${unreadCount})` : undefined}
          className={`w-full flex items-center justify-between px-3 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700/60 text-slate-200 text-xs font-semibold transition ${
            collapsed ? "justify-center px-2 relative" : ""
          }`}
        >
          <div className="flex items-center gap-2">
            <span className={`text-sm ${unreadCount > 0 ? "animate-pulse" : ""}`}>
              🔔
            </span>
            {!collapsed && <span>مركز الإشعارات</span>}
          </div>
          {unreadCount > 0 && (
            <span
              className={`${
                collapsed ? "absolute -top-1 -left-1" : ""
              } min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-black flex items-center justify-center ${
                urgentCount > 0
                  ? "bg-red-500 text-white"
                  : "bg-amber-500 text-slate-950"
              }`}
            >
              {badgeLabel}
            </span>
          )}
        </button>
      )}

      {open && (
        <div
          className={`z-50 w-80 sm:w-96 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100 ${
            variant === "topbar"
              ? "fixed left-3 top-16"
              : "fixed right-4 lg:right-72 bottom-16"
          }`}
        >
          <div className="px-4 py-3 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold">الإشعارات</span>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 text-[11px] font-bold">
                  {unreadCount} غير مقروء
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleMarkAllRead}
                  className="text-[11px] font-bold text-sky-600 dark:text-sky-400 hover:underline disabled:opacity-50"
                >
                  تحديد الكل كمقروء
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                ✕
              </button>
            </div>
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {latest.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                <div className="text-2xl mb-2">✨</div>
                لا توجد إشعارات حالياً
              </div>
            ) : (
              latest.map((item) => {
                const cat = CATEGORY_META[item.category] || CATEGORY_META.system;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleItemClick(item)}
                    className={`w-full text-right px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition flex items-start gap-3 ${
                      !item.isRead
                        ? "bg-amber-50/60 dark:bg-amber-950/20"
                        : "opacity-85"
                    }`}
                  >
                    <div className="relative shrink-0 h-9 w-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-base">
                      <span>{cat.icon}</span>
                      <span
                        className={`absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-slate-900 ${
                          PRIORITY_DOT[item.priority]
                        }`}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-xs truncate ${
                            !item.isRead
                              ? "font-extrabold text-slate-900 dark:text-white"
                              : "font-semibold text-slate-700 dark:text-slate-300"
                          }`}
                        >
                          {item.isPinned ? "📌 " : ""}
                          {item.title}
                        </span>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {formatRelativeTime(item.createdAt)}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2 mt-0.5 leading-relaxed">
                        {item.message}
                      </p>
                      <div className="flex items-center gap-2 mt-1.5">
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${cat.badge}`}>
                          {cat.label}
                        </span>
                        {!item.isRead && (
                          <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                            • جديد
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="p-2.5 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800">
            <Link
              href="/notifications"
              onClick={() => {
                setOpen(false);
                onNavigate?.();
              }}
              className="block w-full text-center py-2 rounded-xl bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-extrabold hover:opacity-90 transition"
            >
              فتح مركز الإشعارات المتقدم ←
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
