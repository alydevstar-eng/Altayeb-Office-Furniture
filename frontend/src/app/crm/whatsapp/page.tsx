"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { WhatsAppCallsPanel } from "@/components/WhatsAppCallsPanel";
import { WhatsAppInbox } from "@/components/WhatsAppInbox";
import {
  API_URL,
  clearStoredAuth,
  getStoredEmployee,
  getStoredToken,
  type Employee,
} from "@/lib/api";

interface HealthStatus {
  redis: { connected: boolean; url: string };
  waha: { connected: boolean; url: string; status: number };
  chatwoot: {
    connected: boolean;
    configured: boolean;
    url: string;
    accountId: string;
  };
}

interface WhatsAppSession {
  id: number;
  employee_id: number;
  employee_name?: string;
  role_key?: string;
  session_name: string;
  phone_number: string | null;
  status: string;
  qr_code_data_url: string | null;
  chatwoot_inbox_id: number | null;
  chatwoot_agent_id: number | null;
  last_connected_at: string | null;
  last_error: string | null;
  updated_at: string;
}

interface WahaLiveSession {
  session_name: string;
  status: string;
  raw_status: string;
  phone_number: string | null;
  push_name: string | null;
  employee_id: number | null;
  employee_name: string | null;
}

interface ConversationSummary {
  remote_phone: string;
  remote_name: string | null;
  customer_id: number | null;
  customer_name: string | null;
  last_body: string | null;
  last_direction: string;
  last_sent_at: string;
  message_count: string;
  chatwoot_conversation_id: number | null;
}

interface WhatsAppMessage {
  id: number;
  employee_id: number;
  remote_phone: string;
  remote_name: string | null;
  customer_id: number | null;
  customer_name?: string | null;
  direction: "inbound" | "outbound";
  message_type: string;
  body: string | null;
  media_url: string | null;
  status: string;
  sent_at: string;
}

function statusMeta(status: string): { label: string; cls: string } {
  switch (status) {
    case "connected":
      return {
        label: "متصل وجاهز",
        cls: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300",
      };
    case "scan_qr":
      return {
        label: "بانتظار مسح QR",
        cls: "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-300",
      };
    case "starting":
      return {
        label: "جاري التشغيل...",
        cls: "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-300",
      };
    case "failed":
      return {
        label: "خطأ في الاتصال",
        cls: "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-300",
      };
    default:
      return {
        label: "غير متصل",
        cls: "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
      };
  }
}

export default function EmployeesWhatsAppAdminPage() {
  const router = useRouter();
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<"sessions" | "inbox" | "calls">(
    "sessions",
  );
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [teamSessions, setTeamSessions] = useState<WhatsAppSession[]>([]);
  const [wahaLiveSessions, setWahaLiveSessions] = useState<WahaLiveSession[]>(
    [],
  );

  // Link session -> employee form
  const [linkSessionName, setLinkSessionName] = useState("");
  const [linkEmployeeId, setLinkEmployeeId] = useState("");

  // QR preview modal for a selected employee
  const [qrModalSession, setQrModalSession] = useState<WhatsAppSession | null>(
    null,
  );

  // Inbox filter by session/employee
  const [selectedSessionFilter, setSelectedSessionFilter] = useState<string>("");
  const [selectedEmpIdFilter, setSelectedEmpIdFilter] = useState<number | null>(
    null,
  );
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [selectedPhone, setSelectedPhone] = useState<string | null>(null);
  const [messages, setMessages] = useState<WhatsAppMessage[]>([]);
  const [searchConv, setSearchConv] = useState("");

  const [msgText, setMsgText] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [showMediaInput, setShowMediaInput] = useState(false);
  const [sending, setSending] = useState(false);
  const [contactAvatar, setContactAvatar] = useState<string | null>(null);
  const [syncStats, setSyncStats] = useState<{
    totalMessages: number;
    pendingOutbox: number;
    failedOutbox: number;
    syncedCheckpoints: number;
  } | null>(null);
  const [syncingCatchup, setSyncingCatchup] = useState(false);

  const isGM = employee?.roleKey === "gm";
  const isManager = useMemo(() => {
    const rk = employee?.roleKey;
    return rk === "gm" || rk === "sales_manager";
  }, [employee]);

  const apiCall = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T | null> => {
      const token = getStoredToken();
      if (!token) {
        router.replace("/login");
        return null;
      }
      const res = await fetch(`${API_URL}/api${path}`, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...(init?.headers ?? {}),
        },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return null;
      }
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.message || `خطأ في الطلب (${res.status})`);
      }
      return (await res.json()) as T;
    },
    [router],
  );

  const loadAll = useCallback(async () => {
    try {
      const [h, team, live] = await Promise.all([
        apiCall<HealthStatus>("/whatsapp/health"),
        apiCall<WhatsAppSession[]>("/whatsapp/sessions"),
        apiCall<{ wahaConnected: boolean; sessions: WahaLiveSession[] }>(
          "/whatsapp/waha-sessions",
        ),
      ]);
      if (h) setHealth(h);
      if (team) setTeamSessions(team);
      if (live?.sessions) setWahaLiveSessions(live.sessions);
      const stats = await apiCall<{
        totalMessages: number;
        pendingOutbox: number;
        failedOutbox: number;
        syncedCheckpoints: number;
      }>("/whatsapp/sync/stats").catch(() => null);
      if (stats) setSyncStats(stats);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر تحميل جلسات الموظفين");
    }
  }, [apiCall]);

  const loadConversations = useCallback(
    async (empId?: number | null, sessionName?: string) => {
      try {
        const params = new URLSearchParams();
        if (sessionName) params.set("sessionName", sessionName);
        else if (empId) params.set("employeeId", String(empId));
        const qs = params.toString() ? `?${params.toString()}` : "";
        const data = await apiCall<ConversationSummary[]>(
          `/whatsapp/conversations${qs}`,
        );
        if (data) setConversations(data);
      } catch (e) {
        setError(e instanceof Error ? e.message : "تعذر تحميل المحادثات");
      }
    },
    [apiCall],
  );

  const loadMessages = useCallback(
    async (phone: string, empId?: number | null, sessionName?: string) => {
      try {
        const params = new URLSearchParams();
        if (sessionName) params.set("sessionName", sessionName);
        else if (empId) params.set("employeeId", String(empId));
        const qs = params.toString() ? `?${params.toString()}` : "";
        const data = await apiCall<WhatsAppMessage[]>(
          `/whatsapp/conversations/${encodeURIComponent(phone)}/messages${qs}`,
        );
        if (data) setMessages(data);
      } catch (e) {
        setError(e instanceof Error ? e.message : "تعذر تحميل الرسائل");
      }
    },
    [apiCall],
  );

  useEffect(() => {
    const token = getStoredToken();
    const emp = getStoredEmployee();
    if (!token || !emp) {
      router.replace("/login");
      return;
    }
    if (emp.roleKey !== "gm" && emp.roleKey !== "sales_manager") {
      router.replace("/crm/whatsapp/my");
      return;
    }
    setEmployee(emp);
    setSelectedEmpIdFilter(emp.id);
    Promise.all([loadAll(), loadConversations(emp.id, "")]).finally(() =>
      setLoading(false),
    );
  }, [router, loadAll, loadConversations]);

  useEffect(() => {
    if (!selectedPhone) {
      setMessages([]);
      setContactAvatar(null);
      return;
    }
    loadMessages(selectedPhone, selectedEmpIdFilter, selectedSessionFilter);
    const qs = selectedEmpIdFilter ? `&employeeId=${selectedEmpIdFilter}` : "";
    apiCall<{ profilePictureURL: string | null }>(
      `/whatsapp/profile-picture?phone=${encodeURIComponent(selectedPhone)}${qs}`,
    )
      .then((res) => setContactAvatar(res?.profilePictureURL ?? null))
      .catch(() => setContactAvatar(null));
  }, [selectedPhone, selectedEmpIdFilter, selectedSessionFilter, loadMessages, apiCall]);

  // Live 3-second polling for inbox conversations & active chat messages
  useEffect(() => {
    if (activeTab !== "inbox") return;
    const timer = setInterval(() => {
      loadConversations(selectedEmpIdFilter, selectedSessionFilter);
      if (selectedPhone) {
        loadMessages(selectedPhone, selectedEmpIdFilter, selectedSessionFilter);
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [
    activeTab,
    selectedPhone,
    selectedEmpIdFilter,
    selectedSessionFilter,
    loadConversations,
    loadMessages,
  ]);

  // Auto-poll QR modal while starting or waiting for QR scan
  useEffect(() => {
    if (!qrModalSession) return;
    if (
      qrModalSession.status !== "starting" &&
      qrModalSession.status !== "scan_qr"
    ) {
      return;
    }
    const timer = setInterval(async () => {
      try {
        const updated = await apiCall<WhatsAppSession>(
          `/whatsapp/sessions/${qrModalSession.employee_id}`,
        );
        if (updated) {
          setQrModalSession(updated);
          if (updated.status === "connected") {
            setNotice(
              `تم توصيل جلسة ${updated.employee_name || updated.session_name} بنجاح.`,
            );
            loadAll();
          }
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [qrModalSession, apiCall, loadAll]);

  const handleLinkSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkSessionName.trim() || !linkEmployeeId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await apiCall<WhatsAppSession>("/whatsapp/sessions/link", {
        method: "POST",
        body: JSON.stringify({
          sessionName: linkSessionName.trim(),
          employeeId: Number(linkEmployeeId),
        }),
      });
      setNotice(
        `تم ربط الجلسة (${linkSessionName.trim()}) بالموظف ${
          updated?.employee_name || ""
        } بنجاح.`,
      );
      setLinkSessionName("");
      setLinkEmployeeId("");
      await loadAll();
    } catch (e2) {
      setError(e2 instanceof Error ? e2.message : "فشل ربط الجلسة بالموظف");
    } finally {
      setBusy(false);
    }
  };

  const handleStartEmployeeSession = async (empId: number) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const s = await apiCall<WhatsAppSession>("/whatsapp/session/start", {
        method: "POST",
        body: JSON.stringify({ employeeId: empId }),
      });
      if (s) {
        setQrModalSession(s);
        await loadAll();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "فشل تشغيل الجلسة");
    } finally {
      setBusy(false);
    }
  };

  const handleLogoutSession = async (
    empId?: number,
    sessionName?: string,
  ) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiCall("/whatsapp/session/logout", {
        method: "POST",
        body: JSON.stringify({ employeeId: empId, sessionName }),
      });
      setNotice("تم فصل وإلغاء جلسة الواتساب بنجاح.");
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر فصل الجلسة");
    } finally {
      setBusy(false);
    }
  };

  const handleBrowseSessionConversations = (
    empId: number | null,
    sessionName: string,
  ) => {
    setSelectedEmpIdFilter(empId);
    setSelectedSessionFilter(sessionName);
    setSelectedPhone(null);
    setActiveTab("inbox");
    loadConversations(empId, sessionName);
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPhone) return;
    if (!msgText.trim() && !mediaUrl.trim()) return;
    setSending(true);
    setError(null);
    try {
      await apiCall<WhatsAppMessage>("/whatsapp/send", {
        method: "POST",
        body: JSON.stringify({
          phone: selectedPhone,
          text: msgText.trim() || undefined,
          mediaUrl: mediaUrl.trim() || undefined,
          employeeId: selectedEmpIdFilter ?? undefined,
        }),
      });
      setMsgText("");
      setMediaUrl("");
      setShowMediaInput(false);
      await Promise.all([
        loadMessages(selectedPhone, selectedEmpIdFilter, selectedSessionFilter),
        loadConversations(selectedEmpIdFilter, selectedSessionFilter),
      ]);
    } catch (e2) {
      setError(e2 instanceof Error ? e2.message : "تعذر إرسال الرسالة");
    } finally {
      setSending(false);
    }
  };

  const filteredConversations = useMemo(() => {
    const q = searchConv.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.remote_phone.toLowerCase().includes(q) ||
        (c.customer_name || "").toLowerCase().includes(q) ||
        (c.remote_name || "").toLowerCase().includes(q),
    );
  }, [conversations, searchConv]);

  if (loading || !isManager) {
    return <LoadingSkeleton />;
  }

  return (
    <div className="space-y-6" dir="rtl">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            💬 واتساب الموظفين (إدارة الجلسات والمحادثات)
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            عرض جميع جلسات WAHA والموظفين، ربط كل جلسة بموظف معين، وتصفح المحادثات وفصل الجلسات.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium ${
              health?.waha.connected
                ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                health?.waha.connected ? "bg-emerald-500" : "bg-rose-500"
              }`}
            />
            WAHA {health?.waha.connected ? "متصل" : "غير متصل"}
          </span>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium ${
              health?.redis.connected
                ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                health?.redis.connected ? "bg-emerald-500" : "bg-amber-500"
              }`}
            />
            Redis {health?.redis.connected ? "متصل" : "احتياطي"}
          </span>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium ${
              health?.chatwoot.connected
                ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                : "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                health?.chatwoot.connected ? "bg-emerald-500" : "bg-slate-400"
              }`}
            />
            Chatwoot {health?.chatwoot.connected ? "متصل" : "غير مهيأ"}
          </span>

          <Link
            href="/crm/whatsapp/my"
            className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
          >
            📱 صفحة واتسابي
          </Link>
        </div>
      </div>

      {!health?.waha.connected && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
          ⚠️ خادم WAHA غير متصل حالياً. شغّل{" "}
          <code className="font-mono font-semibold">Start-Control-Center</code>{" "}
          أو نفّذ{" "}
          <code className="font-mono font-semibold" dir="ltr">
            docker compose -f docker-compose.whatsapp.yml up -d
          </code>{" "}
          لتشغيل WAHA وRedis وChatwoot.
        </div>
      )}

      {health && !health.chatwoot.configured && (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 text-xs text-indigo-900 dark:border-indigo-800/60 dark:bg-indigo-950/40 dark:text-indigo-200 space-y-2">
          <div className="font-bold text-sm">
            ⚙️ خطوات تهيئة وربط Chatwoot (اختياري للمزامنة الثنائية):
          </div>
          <ol className="list-decimal list-inside space-y-1 leading-relaxed">
            <li>
              افتح لوحة Chatwoot على{" "}
              <a
                href={health.chatwoot.url}
                target="_blank"
                rel="noreferrer"
                className="underline font-mono font-semibold"
                dir="ltr"
              >
                {health.chatwoot.url}
              </a>{" "}
              وأنشئ حساب المدير لأول مرة.
            </li>
            <li>
              من Chatwoot افتح <strong>Settings ← Inboxes ← Add Inbox ← API</strong> وأنشئ Inbox (احفظ رقم <code>Inbox ID</code>).
            </li>
            <li>
              من <strong>Profile Settings</strong> في Chatwoot انسخ{" "}
              <strong>Access Token</strong>.
            </li>
            <li>
              أضف في ملف <code className="font-mono">backend/.env</code> القيم التالية ثم أعد تشغيل الباك إند:
              <div className="mt-1 rounded-lg bg-white/80 p-2 font-mono text-[11px] text-slate-800 dark:bg-slate-900 dark:text-slate-200" dir="ltr">
                CHATWOOT_API_URL=http://127.0.0.1:3006{"\n"}
                CHATWOOT_API_TOKEN=ضع_التوكن_هنا{"\n"}
                CHATWOOT_ACCOUNT_ID=1{"\n"}
                CHATWOOT_DEFAULT_INBOX_ID=1
              </div>
            </li>
          </ol>
        </div>
      )}

      {error && (
        <AlertBanner
          type="error"
          message={error}
          onDismiss={() => setError(null)}
        />
      )}
      {notice && (
        <AlertBanner
          type="success"
          message={notice}
          onDismiss={() => setNotice(null)}
        />
      )}

      {/* WhatsApp Synchronization Center Bar */}
      {syncStats && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="font-bold text-slate-800 dark:text-slate-100">
              🛡️ مركز المزامنة (Catch-up + Outbox):
            </span>
            <span className="text-slate-600 dark:text-slate-300">
              رسائل محفوظة: <strong className="text-emerald-600 dark:text-emerald-400">{syncStats.totalMessages}</strong>
            </span>
            <span className="text-slate-600 dark:text-slate-300">
              نقاط استرجاع: <strong className="text-sky-600 dark:text-sky-400">{syncStats.syncedCheckpoints}</strong>
            </span>
            <span className="text-slate-600 dark:text-slate-300">
              قيد المزامنة: <strong className="text-amber-600 dark:text-amber-400">{syncStats.pendingOutbox}</strong>
            </span>
            {syncStats.failedOutbox > 0 && (
              <span className="text-rose-600 dark:text-rose-400">
                فاشلة: <strong>{syncStats.failedOutbox}</strong>
              </span>
            )}
          </div>
          <button
            type="button"
            disabled={syncingCatchup}
            onClick={async () => {
              setSyncingCatchup(true);
              setError(null);
              try {
                await apiCall("/whatsapp/sync/catchup", {
                  method: "POST",
                  body: JSON.stringify({}),
                });
                setNotice("تم تشغيل استرجاع الرسائل الفائتة (Catch-up Sync) ومزامنة Outbox بنجاح.");
                await loadAll();
              } catch (e) {
                setError(e instanceof Error ? e.message : "فشل استرجاع الرسائل");
              } finally {
                setSyncingCatchup(false);
              }
            }}
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
          >
            {syncingCatchup ? "جاري الاسترجاع..." : "🔄 استرجاع الرسائل الفائتة"}
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setActiveTab("sessions")}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
              activeTab === "sessions"
                ? "bg-slate-900 text-white dark:bg-emerald-600"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            👥 جلسات الموظفين وWAHA ({teamSessions.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("inbox")}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
              activeTab === "inbox"
                ? "bg-slate-900 text-white dark:bg-emerald-600"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            📥 تصفح المحادثات
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("calls")}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
              activeTab === "calls"
                ? "bg-slate-900 text-white dark:bg-emerald-600"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            📞 سجل المكالمات
          </button>
        </div>

        <button
          type="button"
          onClick={loadAll}
          className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          🔄 تحديث الجلسات
        </button>
      </div>

      {/* TAB 1: SESSIONS & BINDING */}
      {activeTab === "sessions" && (
        <div className="space-y-6">
          {/* Bind specific WAHA session to specific employee (GM Only) */}
          {isGM && (
            <form
              onSubmit={handleLinkSession}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <h2 className="mb-3 text-base font-bold text-slate-900 dark:text-slate-100">
                🔗 ربط جلسة واتساب بموظف معين
              </h2>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    اسم الجلسة في WAHA
                  </label>
                  <input
                    list="waha-sessions-list"
                    value={linkSessionName}
                    onChange={(e) => setLinkSessionName(e.target.value)}
                    placeholder="اختر أو اكتب اسم الجلسة (مثل: default أو emp_2)"
                    required
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    dir="ltr"
                  />
                  <datalist id="waha-sessions-list">
                    {wahaLiveSessions.map((ws) => (
                      <option key={ws.session_name} value={ws.session_name} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    الموظف المستهدف
                  </label>
                  <select
                    value={linkEmployeeId}
                    onChange={(e) => setLinkEmployeeId(e.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="">-- اختر الموظف --</option>
                    {teamSessions.map((s) => (
                      <option key={s.employee_id} value={s.employee_id}>
                        {s.employee_name || `موظف #${s.employee_id}`}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {busy ? "جاري الربط..." : "ربط الجلسة بالموظف"}
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Live WAHA Sessions Table */}
          {wahaLiveSessions.length > 0 && (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  📡 الجلسات الحية المكتشفة في خادم WAHA ({wahaLiveSessions.length})
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-right text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3">اسم الجلسة</th>
                      <th className="px-4 py-3">الحالة</th>
                      <th className="px-4 py-3">الرقم / الاسم</th>
                      <th className="px-4 py-3">الموظف المربوط</th>
                      <th className="px-4 py-3">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {wahaLiveSessions.map((ws) => {
                      const m = statusMeta(ws.status);
                      return (
                        <tr
                          key={ws.session_name}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                        >
                          <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
                            {ws.session_name}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${m.cls}`}
                            >
                              {m.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
                            <span dir="ltr">
                              {ws.phone_number ? `+${ws.phone_number}` : "—"}
                            </span>
                            {ws.push_name ? ` (${ws.push_name})` : ""}
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {ws.employee_name || (
                              <span className="text-amber-600 dark:text-amber-400">
                                غير مربوطة بموظف
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  handleBrowseSessionConversations(
                                    ws.employee_id,
                                    ws.session_name,
                                  )
                                }
                                className="rounded-lg bg-slate-900 px-3 py-1 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-700"
                              >
                                تصفح المحادثات
                              </button>
                              {isGM && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleLogoutSession(
                                      ws.employee_id ?? undefined,
                                      ws.session_name,
                                    )
                                  }
                                  disabled={busy}
                                  className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
                                >
                                  فصل الجلسة
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* All Employees Sessions Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                👤 جميع الموظفين وجلسات الواتساب المرتبطة بهم
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">الموظف</th>
                    <th className="px-4 py-3">معرف الجلسة</th>
                    <th className="px-4 py-3">الحالة</th>
                    <th className="px-4 py-3">رقم الهاتف</th>
                    <th className="px-4 py-3">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {teamSessions.map((s) => {
                    const m = statusMeta(s.status);
                    return (
                      <tr
                        key={s.employee_id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                          {s.employee_name || `موظف #${s.employee_id}`}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-300">
                          {s.session_name}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${m.cls}`}
                          >
                            {m.label}
                          </span>
                        </td>
                        <td
                          className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300"
                          dir="ltr"
                        >
                          {s.phone_number ? `+${s.phone_number}` : "—"}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                handleBrowseSessionConversations(
                                  s.employee_id,
                                  s.session_name,
                                )
                              }
                              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-700"
                            >
                              تصفح المحادثات
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleStartEmployeeSession(s.employee_id)
                              }
                              disabled={busy}
                              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              تشغيل / QR
                            </button>
                            {isGM && s.status !== "disconnected" && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleLogoutSession(s.employee_id)
                                }
                                disabled={busy}
                                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
                              >
                                إلغاء / فصل
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SESSION-FILTERED CONVERSATIONS */}
      {activeTab === "inbox" && (
        <div className="space-y-4">
          {/* Session Switcher Bar */}
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              تصفح محادثات الجلسة:
            </span>
            <select
              value={selectedSessionFilter || `emp_${selectedEmpIdFilter ?? ""}`}
              onChange={(e) => {
                const val = e.target.value;
                const matched = teamSessions.find((s) => s.session_name === val);
                if (matched) {
                  handleBrowseSessionConversations(
                    matched.employee_id,
                    matched.session_name,
                  );
                } else {
                  const live = wahaLiveSessions.find(
                    (w) => w.session_name === val,
                  );
                  handleBrowseSessionConversations(
                    live?.employee_id ?? null,
                    val,
                  );
                }
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {teamSessions.map((s) => (
                <option key={s.employee_id} value={s.session_name}>
                  {s.employee_name || `موظف #${s.employee_id}`} ({s.session_name})
                </option>
              ))}
              {wahaLiveSessions
                .filter((w) => !w.employee_id)
                .map((w) => (
                  <option key={w.session_name} value={w.session_name}>
                    جلسة غير مربوطة ({w.session_name})
                  </option>
                ))}
            </select>
          </div>

          <WhatsAppInbox
            employeeId={selectedEmpIdFilter}
            sessionName={selectedSessionFilter}
            allowNewChat
            onError={(m) => setError(m)}
            onNotice={(m) => setNotice(m)}
          />
        </div>
      )}

      {/* TAB 3: WHATSAPP CALLS LOG */}
      {activeTab === "calls" && (
        <WhatsAppCallsPanel
          employeeId={selectedEmpIdFilter}
          sessionName={selectedSessionFilter}
        />
      )}

      {/* QR Modal for Employee Session */}
      {qrModalSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                جلسة {qrModalSession.employee_name || qrModalSession.session_name}
              </h3>
              <button
                type="button"
                onClick={() => setQrModalSession(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                ✕
              </button>
            </div>

            {qrModalSession.qr_code_data_url ? (
              <div className="flex flex-col items-center">
                <img
                  src={qrModalSession.qr_code_data_url}
                  alt="WhatsApp QR Code"
                  className="h-56 w-56 rounded-xl border border-slate-200 bg-white p-2"
                />
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  امسح الرمز من تطبيق واتساب لربط الجلسة.
                </p>
              </div>
            ) : (
              <p className="text-sm text-slate-600 dark:text-slate-300">
                الحالة الحالية: {statusMeta(qrModalSession.status).label}
              </p>
            )}

            <button
              type="button"
              onClick={() => setQrModalSession(null)}
              className="rounded-xl bg-slate-900 px-5 py-2 text-sm font-semibold text-white dark:bg-emerald-600"
            >
              إغلاق
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
