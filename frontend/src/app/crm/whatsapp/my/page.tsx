"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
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
  session_name: string;
  phone_number: string | null;
  status: string;
  qr_code_data_url: string | null;
  last_connected_at: string | null;
  last_error: string | null;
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
        label: "بانتظار مسح رمز QR",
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

export default function MyWhatsAppPage() {
  const router = useRouter();
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<
    "inbox" | "calls" | "quick_replies" | "connection"
  >("inbox");
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [mySession, setMySession] = useState<WhatsAppSession | null>(null);
  const [quickReplies, setQuickReplies] = useState<
    Array<{
      id: number;
      employee_id: number | null;
      title: string;
      content: string;
      is_shared: boolean;
    }>
  >([]);
  const [qrTitle, setQrTitle] = useState("");
  const [qrContent, setQrContent] = useState("");
  const [savingQr, setSavingQr] = useState(false);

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

  const loadHealthAndSession = useCallback(async () => {
    try {
      const [h, s, qrs] = await Promise.all([
        apiCall<HealthStatus>("/whatsapp/health"),
        apiCall<WhatsAppSession>("/whatsapp/session/me"),
        apiCall<
          Array<{
            id: number;
            employee_id: number | null;
            title: string;
            content: string;
            is_shared: boolean;
          }>
        >("/whatsapp/quick-replies"),
      ]);
      if (h) setHealth(h);
      if (s) setMySession(s);
      if (Array.isArray(qrs)) setQuickReplies(qrs);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر تحميل حالة الواتساب");
    }
  }, [apiCall]);

  useEffect(() => {
    const token = getStoredToken();
    const emp = getStoredEmployee();
    if (!token || !emp) {
      router.replace("/login");
      return;
    }
    setEmployee(emp);
    loadHealthAndSession().finally(() => setLoading(false));
  }, [router, loadHealthAndSession]);

  useEffect(() => {
    if (!mySession) return;
    if (mySession.status !== "scan_qr" && mySession.status !== "starting") {
      return;
    }
    const timer = setInterval(() => {
      loadHealthAndSession();
    }, 3000);
    return () => clearInterval(timer);
  }, [mySession, loadHealthAndSession]);

  const handleStartSession = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const s = await apiCall<WhatsAppSession>("/whatsapp/session/start", {
        method: "POST",
        body: JSON.stringify({}),
      });
      if (s) {
        setMySession(s);
        setNotice(
          s.status === "connected"
            ? "تم توصيل حساب الواتساب الخاص بك بنجاح."
            : "تم بدء الجلسة. امسح رمز QR من تطبيق واتساب على هاتفك.",
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "فشل تشغيل الجلسة");
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <LoadingSkeleton />;
  }

  const myMeta = statusMeta(mySession?.status || "disconnected");

  return (
    <div className="space-y-6" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            📱 واتسابي ({employee?.fullName || "حساب الموظف"})
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            اربط رقم الواتساب الخاص بك وتابع محادثاتك لحظياً مع العملاء مباشرة من النظام.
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
            className={`rounded-full border px-3 py-1 font-semibold ${myMeta.cls}`}
          >
            {myMeta.label}
            {mySession?.phone_number ? ` (+${mySession.phone_number})` : ""}
          </span>
        </div>
      </div>

      {!health?.waha.connected && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
          ⚠️ خادم WAHA غير متصل حالياً. تأكد من تشغيل النظام عبر{" "}
          <code className="font-mono font-semibold">Start-Control-Center</code>{" "}
          أو تشغيل حاويات Docker.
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

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setActiveTab("inbox")}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
              activeTab === "inbox"
                ? "bg-slate-900 text-white dark:bg-emerald-600"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            📥 محادثاتي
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
          <button
            type="button"
            onClick={() => setActiveTab("quick_replies")}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
              activeTab === "quick_replies"
                ? "bg-slate-900 text-white dark:bg-emerald-600"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            ⚡ الرسائل المحفوظة ({quickReplies.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("connection")}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
              activeTab === "connection"
                ? "bg-slate-900 text-white dark:bg-emerald-600"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            }`}
          >
            🔗 ربط حسابي (QR)
          </button>
        </div>

        {mySession?.status !== "connected" && (
          <button
            type="button"
            onClick={() => {
              setActiveTab("connection");
              handleStartSession();
            }}
            disabled={busy}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            ربط واتساب الآن
          </button>
        )}
      </div>

      {activeTab === "inbox" && (
        <WhatsAppInbox
          allowNewChat
          onError={(m) => setError(m)}
          onNotice={(m) => setNotice(m)}
        />
      )}

      {activeTab === "calls" && <WhatsAppCallsPanel />}

      {activeTab === "quick_replies" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!qrTitle.trim() || !qrContent.trim()) return;
              setSavingQr(true);
              setError(null);
              try {
                await apiCall("/whatsapp/quick-replies", {
                  method: "POST",
                  body: JSON.stringify({
                    title: qrTitle.trim(),
                    content: qrContent.trim(),
                  }),
                });
                setQrTitle("");
                setQrContent("");
                setNotice("تم حفظ الرسالة السريعة بنجاح.");
                await loadHealthAndSession();
              } catch (err) {
                setError(
                  err instanceof Error ? err.message : "فشل حفظ الرسالة",
                );
              } finally {
                setSavingQr(false);
              }
            }}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-5"
          >
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              ➕ إضافة رسالة محفوظة جديدة
            </h2>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                عنوان مختصر (يظهر كزر في المحادثات)
              </label>
              <input
                type="text"
                required
                value={qrTitle}
                onChange={(e) => setQrTitle(e.target.value)}
                placeholder="مثال: عنوان المعرض أو مواعيد العمل"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                نص الرسالة الكامل
              </label>
              <textarea
                required
                rows={4}
                value={qrContent}
                onChange={(e) => setQrContent(e.target.value)}
                placeholder="اكتب نص الرسالة الذي تريد إعادة استخدامه في المحادثات..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <button
              type="submit"
              disabled={savingQr}
              className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {savingQr ? "جاري الحفظ..." : "حفظ الرسالة"}
            </button>
          </form>

          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
            <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                ⚡ الرسائل المحفوظة ({quickReplies.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                تظهر هذه الرسائل مباشرة كأزرار سريعة في صفحة المحادثة وفي ملف العميل.
              </p>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {quickReplies.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-400">
                  لا توجد رسائل محفوظة حتى الآن.
                </div>
              ) : (
                quickReplies.map((qr) => (
                  <div
                    key={qr.id}
                    className="flex items-start justify-between gap-3 p-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <div>
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        {qr.title}
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-300">
                        {qr.content}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiCall(`/whatsapp/quick-replies/${qr.id}`, {
                          method: "DELETE",
                        });
                        await loadHealthAndSession();
                      }}
                      className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
                    >
                      حذف
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === "connection" && (
        <div className="max-w-2xl space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              حساب الواتساب الخاص بك
            </h2>
            <span
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${myMeta.cls}`}
            >
              {myMeta.label}
            </span>
          </div>

          <div className="space-y-1.5 rounded-xl bg-slate-50 p-4 text-sm dark:bg-slate-800/70">
            <div>
              <span className="text-slate-500 dark:text-slate-400">
                معرف الجلسة:{" "}
              </span>
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                {mySession?.session_name}
              </span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">
                الرقم المربوط:{" "}
              </span>
              <span
                className="font-semibold text-slate-800 dark:text-slate-100"
                dir="ltr"
              >
                {mySession?.phone_number ? `+${mySession.phone_number}` : "—"}
              </span>
            </div>
            {mySession?.last_error && (
              <div className="pt-1 text-xs text-rose-600 dark:text-rose-400">
                {mySession.last_error}
              </div>
            )}
          </div>

          {mySession?.qr_code_data_url && mySession.status === "scan_qr" && (
            <div className="flex flex-col items-center rounded-2xl border border-amber-200 bg-amber-50/40 p-5 dark:border-amber-800/60 dark:bg-amber-950/30">
              <p className="mb-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
                افتح واتساب على هاتفك ← الأجهزة المرتبطة ← ربط جهاز وامسح الرمز:
              </p>
              <img
                src={mySession.qr_code_data_url}
                alt="WhatsApp QR Code"
                className="h-56 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-sm"
              />
              <span className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                يتم تحديث الحالة تلقائياً كل 3 ثوانٍ...
              </span>
            </div>
          )}

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={handleStartSession}
              disabled={busy}
              className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {busy ? "جاري التنفيذ..." : "ربط / تشغيل واتسابي"}
            </button>
            <button
              type="button"
              onClick={() => loadHealthAndSession()}
              disabled={busy}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              تحديث الحالة
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
            🔒 لا يمكن فصل أو إلغاء جلسة الواتساب من حساب الموظف؛ يتم ذلك فقط بواسطة{" "}
            <strong>المدير العام</strong> من صفحة <strong>واتساب الموظفين</strong>.
          </div>
        </div>
      )}
    </div>
  );
}
