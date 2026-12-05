"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { PrintHeader } from "@/components/PrintHeader";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  type LeaveListResponse,
  type LeaveRequest,
  type LeaveStatus,
  type LeaveType,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";
import { exportToExcelCsv } from "@/lib/export";

const LEAVE_TYPES: { value: LeaveType; label: string }[] = [
  { value: "paid", label: "Ø¥Ø¬Ø§Ø²Ø© Ù…Ø¯ÙÙˆØ¹Ø© Ø§Ù„Ø£Ø¬Ø±" },
  { value: "unpaid", label: "Ø¥Ø¬Ø§Ø²Ø© Ø¨Ø¯ÙˆÙ† Ø£Ø¬Ø±" },
  { value: "sick", label: "Ø¥Ø¬Ø§Ø²Ø© Ù…Ø±Ø¶ÙŠØ©" },
];

const STATUS_LABELS: Record<LeaveStatus, { label: string; cls: string }> = {
  pending: {
    label: "Ø¨Ø§Ù†ØªØ¸Ø§Ø± Ø§Ù„Ø§Ø¹ØªÙ…Ø§Ø¯",
    cls: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  },
  approved: {
    label: "Ù…Ø¹ØªÙ…Ø¯Ø©",
    cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
  rejected: {
    label: "Ù…Ø±ÙÙˆØ¶Ø©",
    cls: "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300",
  },
  cancelled: {
    label: "Ù…Ù„ØºØ§Ø©",
    cls: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  },
};

function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function todayStr(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate(),
  ).padStart(2, "0")}`;
}

function formatMonth(value: string): string {
  if (!/^\d{4}-\d{2}$/.test(value)) return "ÙƒÙ„ Ø§Ù„ÙØªØ±Ø§Øª";
  const [y, m] = value.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("ar-EG", {
    month: "long",
    year: "numeric",
  });
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "â€”";
  const clean = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return value;
  const [y, m, d] = clean.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("ar-EG", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function typeLabel(type: LeaveType): string {
  return LEAVE_TYPES.find((t) => t.value === type)?.label || type;
}

export default function LeavesPage() {
  const router = useRouter();
  const [me, setMe] = useState<Employee | null>(null);
  const [month, setMonth] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [data, setData] = useState<LeaveListResponse | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  /* New request */
  const [showCreate, setShowCreate] = useState(false);
  const [employeeId, setEmployeeId] = useState("");
  const [leaveType, setLeaveType] = useState<LeaveType>("paid");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");

  /* Decision */
  const [decision, setDecision] = useState<{
    leave: LeaveRequest;
    status: "approved" | "rejected";
  } | null>(null);
  const [decisionNotes, setDecisionNotes] = useState("");

  const canManage = me ? ["gm", "hr"].includes(me.roleKey) : false;

  const load = useCallback(async () => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    setMe(user);
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (month) qs.set("month", month);
      if (statusFilter) qs.set("status", statusFilter);
      if (search.trim()) qs.set("q", search.trim());
      const res = await fetch(`${API_URL}/api/leaves?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "ØªØ¹Ø°Ø± ØªØ­Ù…ÙŠÙ„ Ø·Ù„Ø¨Ø§Øª Ø§Ù„Ø¥Ø¬Ø§Ø²Ø§Øª");
      setData(body as LeaveListResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ø®Ø·Ø£ ØºÙŠØ± Ù…ØªÙˆÙ‚Ø¹");
    } finally {
      setLoading(false);
    }
  }, [router, month, statusFilter, search]);

  useEffect(() => {
    const today = todayStr();
    setMonth(currentMonth());
    setStartDate(today);
    setEndDate(today);
  }, []);

  useEffect(() => {
    if (!month) return;
    void load();
  }, [load, month]);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;
    if (!me || !["gm", "hr"].includes(me.roleKey)) return;
    let cancelled = false;
    fetch(`${API_URL}/api/employees`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : []))
      .then((list) => {
        if (!cancelled && Array.isArray(list)) setEmployees(list);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [me]);

  const items = data?.items ?? [];

  async function createLeave(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`${API_URL}/api/leaves`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          employeeId: employeeId ? Number(employeeId) : undefined,
          leaveType,
          startDate,
          endDate,
          reason,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "ØªØ¹Ø°Ø± Ø¥Ù†Ø´Ø§Ø¡ Ø·Ù„Ø¨ Ø§Ù„Ø¥Ø¬Ø§Ø²Ø©");
      setShowCreate(false);
      setReason("");
      setSuccess(
        canManage
          ? "ØªÙ… Ø¥Ù†Ø´Ø§Ø¡ Ø·Ù„Ø¨ Ø§Ù„Ø¥Ø¬Ø§Ø²Ø©ØŒ ÙˆÙŠÙ…ÙƒÙ†Ùƒ Ø§Ø¹ØªÙ…Ø§Ø¯Ù‡ Ù…Ù† Ø§Ù„Ø¬Ø¯ÙˆÙ„"
          : "ØªÙ… Ø¥Ø±Ø³Ø§Ù„ Ø·Ù„Ø¨ Ø§Ù„Ø¥Ø¬Ø§Ø²Ø© ÙˆØ³ÙŠØªÙ… Ø¥Ø¨Ù„Ø§ØºÙƒ Ø¨Ø¹Ø¯ Ø§Ù„Ø¨Øª ÙÙŠÙ‡",
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ø®Ø·Ø£");
    } finally {
      setSaving(false);
    }
  }

  async function decideLeave(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token || !decision) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(
        `${API_URL}/api/leaves/${decision.leave.id}/decide`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            status: decision.status,
            decisionNotes,
          }),
        },
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "ØªØ¹Ø°Ø± ØªÙ†ÙÙŠØ° Ø§Ù„Ù‚Ø±Ø§Ø±");
      setSuccess(
        decision.status === "approved"
          ? `ØªÙ… Ø§Ø¹ØªÙ…Ø§Ø¯ Ø·Ù„Ø¨ ${decision.leave.requestNumber}`
          : `ØªÙ… Ø±ÙØ¶ Ø·Ù„Ø¨ ${decision.leave.requestNumber}`,
      );
      setDecision(null);
      setDecisionNotes("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ø®Ø·Ø£");
    } finally {
      setSaving(false);
    }
  }

  async function cancelLeave(leave: LeaveRequest) {
    const token = getStoredToken();
    if (!token) return;
    if (!window.confirm(`Ø¥Ù„ØºØ§Ø¡ Ø·Ù„Ø¨ ${leave.requestNumber}ØŸ`)) return;
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`${API_URL}/api/leaves/${leave.id}/cancel`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "ØªØ¹Ø°Ø± Ø¥Ù„ØºØ§Ø¡ Ø§Ù„Ø·Ù„Ø¨");
      setSuccess(`ØªÙ… Ø¥Ù„ØºØ§Ø¡ Ø·Ù„Ø¨ ${leave.requestNumber}`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ø®Ø·Ø£");
    }
  }

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <PrintHeader
        title="Ø·Ù„Ø¨Ø§Øª Ø§Ù„Ø¥Ø¬Ø§Ø²Ø§Øª"
        subtitle={`ÙØªØ±Ø© ${formatMonth(month)}`}
      />

      <section className="no-print relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-sky-950 to-slate-900 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-sky-500/20 text-sky-300 border border-sky-500/30">
            <span>ðŸŒ´</span>
            <span>Ø§Ù„Ø¥Ø¬Ø§Ø²Ø§Øª</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            Ø·Ù„Ø¨Ø§Øª Ø§Ù„Ø¥Ø¬Ø§Ø²Ø§Øª ÙˆØ§Ù„Ø§Ø¹ØªÙ…Ø§Ø¯
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
            ÙŠÙ‚Ø¯Ù‘Ù… Ø§Ù„Ù…ÙˆØ¸Ù Ø·Ù„Ø¨ Ø§Ù„Ø¥Ø¬Ø§Ø²Ø©ØŒ ÙˆÙŠØ¹ØªÙ…Ø¯Ù‡ Ø£Ùˆ ÙŠØ±ÙØ¶Ù‡ Ù…Ø¯ÙŠØ± Ø§Ù„Ù…ÙˆØ§Ø±Ø¯ Ø§Ù„Ø¨Ø´Ø±ÙŠØ© Ø£Ùˆ
            Ø§Ù„Ù…Ø¯ÙŠØ± Ø§Ù„Ø¹Ø§Ù…. Ø§Ù„Ø¥Ø¬Ø§Ø²Ø© Ø§Ù„Ù…Ø¯ÙÙˆØ¹Ø© Ù„Ø§ ØªÙØ®ØµÙ… Ù…Ù† Ø§Ù„Ø±Ø§ØªØ¨ØŒ ÙˆØ¨Ø¯ÙˆÙ† Ø£Ø¬Ø± ØªÙØ®ØµÙ….
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-xl bg-white/10 border border-white/20 text-white px-3 py-2.5 text-xs font-bold [color-scheme:dark]"
          />
          <button
            type="button"
            onClick={() => {
              const today = todayStr();
              setShowCreate(true);
              setEmployeeId(me ? String(me.id) : "");
              setStartDate(today);
              setEndDate(today);
            }}
            className="px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-black"
          >
            âž• Ø·Ù„Ø¨ Ø¥Ø¬Ø§Ø²Ø© Ø¬Ø¯ÙŠØ¯
          </button>
          <Link
            href="/hr/attendance"
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
          >
            ðŸ—“ï¸ Ø³Ø¬Ù„ Ø§Ù„Ø­Ø¶ÙˆØ±
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold"
          >
            ðŸ–¨ï¸ Ø·Ø¨Ø§Ø¹Ø©
          </button>
        </div>
      </section>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />
      <AlertBanner
        type="success"
        message={success}
        onDismiss={() => setSuccess(null)}
      />

      <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] text-slate-500">Ø¥Ø¬Ù…Ø§Ù„ÙŠ Ø§Ù„Ø·Ù„Ø¨Ø§Øª</div>
          <div className="text-xl font-black mt-1">{data?.summary.count ?? 0}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] text-slate-500">Ø¨Ø§Ù†ØªØ¸Ø§Ø± Ø§Ù„Ø§Ø¹ØªÙ…Ø§Ø¯</div>
          <div className="text-xl font-black mt-1 text-amber-600 dark:text-amber-400">
            {data?.summary.pendingCount ?? 0}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] text-slate-500">Ù…Ø¹ØªÙ…Ø¯Ø©</div>
          <div className="text-xl font-black mt-1 text-emerald-600 dark:text-emerald-400">
            {data?.summary.approvedCount ?? 0}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] text-slate-500">Ù…Ø±ÙÙˆØ¶Ø©</div>
          <div className="text-xl font-black mt-1 text-rose-600 dark:text-rose-400">
            {data?.summary.rejectedCount ?? 0}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] text-slate-500">Ø£ÙŠØ§Ù… Ø§Ù„Ø¥Ø¬Ø§Ø²Ø§Øª Ø§Ù„Ù…Ø¹ØªÙ…Ø¯Ø©</div>
          <div className="text-xl font-black mt-1 text-sky-600 dark:text-sky-400">
            {data?.summary.totalDays ?? 0}
          </div>
        </div>
      </section>

      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Ø¨Ø­Ø« Ø¨Ø±Ù‚Ù… Ø§Ù„Ø·Ù„Ø¨ Ø£Ùˆ Ø§Ù„Ù…ÙˆØ¸Ù Ø£Ùˆ Ø§Ù„Ø³Ø¨Ø¨..."
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs w-72"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="">ÙƒÙ„ Ø§Ù„Ø­Ø§Ù„Ø§Øª</option>
            <option value="pending">Ø¨Ø§Ù†ØªØ¸Ø§Ø± Ø§Ù„Ø§Ø¹ØªÙ…Ø§Ø¯</option>
            <option value="approved">Ù…Ø¹ØªÙ…Ø¯Ø©</option>
            <option value="rejected">Ù…Ø±ÙÙˆØ¶Ø©</option>
            <option value="cancelled">Ù…Ù„ØºØ§Ø©</option>
          </select>
          <button
            type="button"
            onClick={() => void load()}
            className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
          >
            ØªØ­Ø¯ÙŠØ«
          </button>
        </div>
        <button
          type="button"
          onClick={() =>
            exportToExcelCsv(
              `leaves-${month || "all"}`,
              [
                "Ø±Ù‚Ù… Ø§Ù„Ø·Ù„Ø¨",
                "Ø§Ù„Ù…ÙˆØ¸Ù",
                "Ø§Ù„Ù†ÙˆØ¹",
                "Ù…Ù†",
                "Ø¥Ù„Ù‰",
                "Ø¹Ø¯Ø¯ Ø§Ù„Ø£ÙŠØ§Ù…",
                "Ø§Ù„Ø³Ø¨Ø¨",
                "Ø§Ù„Ø­Ø§Ù„Ø©",
                "Ø§Ø¹ØªÙ…Ø§Ø¯",
                "Ù…Ù„Ø§Ø­Ø¸Ø§Øª Ø§Ù„Ù‚Ø±Ø§Ø±",
              ],
              items.map((l) => [
                l.requestNumber,
                l.employeeName,
                l.leaveTypeLabel || typeLabel(l.leaveType),
                l.startDate,
                l.endDate,
                l.daysCount,
                l.reason || "",
                STATUS_LABELS[l.status]?.label || l.status,
                l.decisionByName || "",
                l.decisionNotes || "",
              ]),
            )
          }
          className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold"
        >
          ðŸ“¥ ØªØµØ¯ÙŠØ± Excel
        </button>
      </div>

      {loading && !data ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
          <table className="w-full text-xs text-right">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="p-3">Ø±Ù‚Ù… Ø§Ù„Ø·Ù„Ø¨</th>
                <th className="p-3">Ø§Ù„Ù…ÙˆØ¸Ù</th>
                <th className="p-3">Ø§Ù„Ù†ÙˆØ¹</th>
                <th className="p-3">Ù…Ù†</th>
                <th className="p-3">Ø¥Ù„Ù‰</th>
                <th className="p-3">Ø§Ù„Ø£ÙŠØ§Ù…</th>
                <th className="p-3">Ø§Ù„Ø³Ø¨Ø¨</th>
                <th className="p-3">Ø§Ù„Ø­Ø§Ù„Ø©</th>
                <th className="p-3">Ø§Ù„Ù‚Ø±Ø§Ø±</th>
                <th className="p-3 no-print">Ø¥Ø¬Ø±Ø§Ø¡Ø§Øª</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-slate-400">
                    Ù„Ø§ ØªÙˆØ¬Ø¯ Ø·Ù„Ø¨Ø§Øª Ø¥Ø¬Ø§Ø²Ø§Øª Ù…Ø·Ø§Ø¨Ù‚Ø©
                  </td>
                </tr>
              ) : (
                items.map((leave) => (
                  <tr
                    key={leave.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/30"
                  >
                    <td className="p-3 font-bold">{leave.requestNumber}</td>
                    <td className="p-3">
                      <Link
                        href={`/hr/employees/${leave.employeeId}`}
                        className="font-bold hover:text-indigo-500"
                      >
                        {leave.employeeName}
                      </Link>
                      <div className="text-[11px] text-slate-400">
                        {leave.employeeCode || "â€”"}
                      </div>
                    </td>
                    <td className="p-3">
                      {leave.leaveTypeLabel || typeLabel(leave.leaveType)}
                    </td>
                    <td className="p-3">{formatDate(leave.startDate)}</td>
                    <td className="p-3">{formatDate(leave.endDate)}</td>
                    <td className="p-3 font-bold">{leave.daysCount}</td>
                    <td className="p-3 max-w-[180px] truncate">
                      {leave.reason || "â€”"}
                    </td>
                    <td className="p-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          STATUS_LABELS[leave.status]?.cls || ""
                        }`}
                      >
                        {STATUS_LABELS[leave.status]?.label || leave.status}
                      </span>
                    </td>
                    <td className="p-3 text-[11px] text-slate-500">
                      {leave.decisionByName ? (
                        <>
                          <div>{leave.decisionByName}</div>
                          <div>{formatDate(leave.decisionAt)}</div>
                          {leave.decisionNotes && (
                            <div className="text-slate-400">
                              {leave.decisionNotes}
                            </div>
                          )}
                        </>
                      ) : (
                        "â€”"
                      )}
                    </td>
                    <td className="p-3 no-print">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {canManage && leave.status === "pending" && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setDecision({ leave, status: "approved" })
                              }
                              className="px-2 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-bold"
                            >
                              Ø§Ø¹ØªÙ…Ø§Ø¯
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDecision({ leave, status: "rejected" })
                              }
                              className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold"
                            >
                              Ø±ÙØ¶
                            </button>
                          </>
                        )}
                        {leave.status === "pending" &&
                          (canManage || leave.employeeId === me?.id) && (
                            <button
                              type="button"
                              onClick={() => void cancelLeave(leave)}
                              className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[10px] font-bold"
                            >
                              Ø¥Ù„ØºØ§Ø¡
                            </button>
                          )}
                        {leave.status !== "pending" && (
                          <span className="text-[10px] text-slate-400">â€”</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <form
            onSubmit={createLeave}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-black">Ø·Ù„Ø¨ Ø¥Ø¬Ø§Ø²Ø© Ø¬Ø¯ÙŠØ¯</h3>
                <p className="text-xs text-slate-500">
                  ØªÙØ­Ø³Ø¨ Ø§Ù„Ø£ÙŠØ§Ù… Ø¨Ø§Ø³ØªØ«Ù†Ø§Ø¡ Ø§Ù„Ø¥Ø¬Ø§Ø²Ø§Øª Ø§Ù„Ø£Ø³Ø¨ÙˆØ¹ÙŠØ© Ù„Ù„Ø´Ø±ÙƒØ©.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                âœ•
              </button>
            </div>
            {canManage && (
              <label className="text-[11px] space-y-1 block">
                <span className="text-slate-500">Ø§Ù„Ù…ÙˆØ¸Ù</span>
                <select
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName} â€” {emp.department}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="text-[11px] space-y-1 block">
              <span className="text-slate-500">Ù†ÙˆØ¹ Ø§Ù„Ø¥Ø¬Ø§Ø²Ø©</span>
              <select
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              >
                {LEAVE_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-[11px] space-y-1 block">
                <span className="text-slate-500">Ù…Ù† ØªØ§Ø±ÙŠØ®</span>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </label>
              <label className="text-[11px] space-y-1 block">
                <span className="text-slate-500">Ø¥Ù„Ù‰ ØªØ§Ø±ÙŠØ®</span>
                <input
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </label>
            </div>
            <label className="text-[11px] space-y-1 block">
              <span className="text-slate-500">Ø³Ø¨Ø¨ Ø§Ù„Ø¥Ø¬Ø§Ø²Ø©</span>
              <textarea
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs resize-none"
              />
            </label>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
              >
                Ø¥Ù„ØºØ§Ø¡
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold disabled:opacity-50"
              >
                {saving ? "Ø¬Ø§Ø±Ù Ø§Ù„Ø¥Ø±Ø³Ø§Ù„â€¦" : "Ø¥Ø±Ø³Ø§Ù„ Ø§Ù„Ø·Ù„Ø¨"}
              </button>
            </div>
          </form>
        </div>
      )}

      {decision && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <form
            onSubmit={decideLeave}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-black">
                  {decision.status === "approved" ? "Ø§Ø¹ØªÙ…Ø§Ø¯ Ø§Ù„Ø¥Ø¬Ø§Ø²Ø©" : "Ø±ÙØ¶ Ø§Ù„Ø¥Ø¬Ø§Ø²Ø©"}
                </h3>
                <p className="text-xs text-slate-500">
                  {decision.leave.employeeName} â€” {decision.leave.requestNumber}
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  {formatDate(decision.leave.startDate)} â†{" "}
                  {formatDate(decision.leave.endDate)} â€¢{" "}
                  {decision.leave.daysCount} ÙŠÙˆÙ…
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDecision(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                âœ•
              </button>
            </div>
            <label className="text-[11px] space-y-1 block">
              <span className="text-slate-500">Ù…Ù„Ø§Ø­Ø¸Ø§Øª Ø§Ù„Ù‚Ø±Ø§Ø± (Ø§Ø®ØªÙŠØ§Ø±ÙŠ)</span>
              <textarea
                rows={3}
                value={decisionNotes}
                onChange={(e) => setDecisionNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs resize-none"
              />
            </label>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDecision(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
              >
                Ø¥Ù„ØºØ§Ø¡
              </button>
              <button
                type="submit"
                disabled={saving}
                className={`px-5 py-2 rounded-xl text-white text-xs font-bold disabled:opacity-50 ${
                  decision.status === "approved"
                    ? "bg-emerald-600 hover:bg-emerald-500"
                    : "bg-rose-600 hover:bg-rose-500"
                }`}
              >
                {saving
                  ? "Ø¬Ø§Ø±Ù Ø§Ù„ØªÙ†ÙÙŠØ°â€¦"
                  : decision.status === "approved"
                    ? "Ø§Ø¹ØªÙ…Ø§Ø¯"
                    : "Ø±ÙØ¶"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}

