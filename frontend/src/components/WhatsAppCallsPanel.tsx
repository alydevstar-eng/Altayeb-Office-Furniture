"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { API_URL, getStoredToken } from "@/lib/api";

export interface WhatsAppCallItem {
  id: number;
  employee_id: number;
  employee_name: string;
  session_name: string;
  call_id: string;
  caller_id: string;
  phone_number: string | null;
  caller_name: string | null;
  customer_id: number | null;
  customer_name: string | null;
  customer_avatar_url: string | null;
  call_type: "audio" | "video";
  is_group: boolean;
  status: string;
  called_at: string;
}

function callStatusBadge(status: string) {
  switch (status) {
    case "accepted":
      return {
        label: "قُبلت",
        cls: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300",
      };
    case "rejected":
      return {
        label: "رُفضت / انتهت",
        cls: "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300",
      };
    default:
      return {
        label: "مكالمة واردة",
        cls: "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300",
      };
  }
}

export function WhatsAppCallsPanel({
  employeeId,
  sessionName,
  customerId,
  compact = false,
}: {
  employeeId?: number | null;
  sessionName?: string;
  customerId?: number;
  compact?: boolean;
}) {
  const [calls, setCalls] = useState<WhatsAppCallItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadCalls = useCallback(async () => {
    const token = getStoredToken();
    if (!token) return;
    try {
      const params = new URLSearchParams();
      if (customerId) params.set("customerId", String(customerId));
      else if (sessionName) params.set("sessionName", sessionName);
      else if (employeeId) params.set("employeeId", String(employeeId));
      const qs = params.toString() ? `?${params.toString()}` : "";
      const res = await fetch(`${API_URL}/api/whatsapp/calls${qs}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setCalls((await res.json()) as WhatsAppCallItem[]);
      }
    } catch {
      // ignore transient errors
    } finally {
      setLoading(false);
    }
  }, [employeeId, sessionName, customerId]);

  useEffect(() => {
    loadCalls();
    const token = getStoredToken();
    let es: EventSource | null = null;
    if (token && typeof EventSource !== "undefined") {
      es = new EventSource(
        `${API_URL}/api/whatsapp/events?token=${encodeURIComponent(token)}`,
      );
      es.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data) as { callEvent?: string };
          if (data.callEvent) loadCalls();
        } catch {
          // ignore
        }
      };
    }
    return () => es?.close();
  }, [loadCalls]);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            📞 سجل مكالمات واتساب ({calls.length})
          </h2>
          {!compact && (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              يتم تسجيل المكالمات الواردة لحظياً أثناء تشغيل WAHA (لا تتوفر واجهة لاسترجاع المكالمات الفائتة وقت توقف WAHA).
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={loadCalls}
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          تحديث
        </button>
      </div>

      {loading ? (
        <div className="p-6 text-center text-xs text-slate-400">
          جاري تحميل سجل المكالمات...
        </div>
      ) : calls.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-400 dark:text-slate-500">
          لا توجد مكالمات واتساب مسجلة حتى الآن.
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {calls.map((c) => {
            const st = callStatusBadge(c.status);
            const displayName =
              c.customer_name || c.caller_name || c.phone_number || c.caller_id;
            return (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
              >
                <div className="flex items-center gap-3">
                  {c.customer_avatar_url ? (
                    <img
                      src={c.customer_avatar_url}
                      alt={displayName}
                      className="h-10 w-10 rounded-full border border-slate-200 object-cover dark:border-slate-700"
                    />
                  ) : (
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-600/15 text-sm font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                      {c.call_type === "video" ? "📹" : "📞"}
                    </div>
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 dark:text-slate-100">
                        {displayName}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {c.call_type === "video" ? "📹 فيديو" : "📞 صوتية"}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${st.cls}`}
                      >
                        {st.label}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      {c.phone_number && (
                        <span dir="ltr">+{c.phone_number}</span>
                      )}
                      <span>•</span>
                      <span>
                        {new Date(c.called_at).toLocaleString("ar-EG", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </span>
                      <span>•</span>
                      <span>الموظف: {c.employee_name}</span>
                    </div>
                  </div>
                </div>

                {c.customer_id && !customerId && (
                  <Link
                    href={`/crm/customers/${c.customer_id}`}
                    className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300"
                  >
                    ملف العميل ↗
                  </Link>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
