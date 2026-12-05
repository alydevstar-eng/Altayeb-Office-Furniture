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
  type LeaveType,
  type MyAttendanceResponse,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";

const LEAVE_TYPES: { value: LeaveType; label: string }[] = [
  { value: "paid", label: "إجازة مدفوعة الأجر" },
  { value: "unpaid", label: "إجازة بدون أجر" },
  { value: "sick", label: "إجازة مرضية" },
];

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  pending: {
    label: "بانتظار الاعتماد",
    cls: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  },
  approved: {
    label: "معتمدة",
    cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
  rejected: {
    label: "مرفوضة",
    cls: "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300",
  },
  cancelled: {
    label: "ملغاة",
    cls: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  },
};

const RECORD_STYLES: Record<string, string> = {
  present:
    "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  absent: "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300",
  late: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  leave: "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300",
  holiday:
    "bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300",
  weekend:
    "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  remote: "bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300",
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
  if (!/^\d{4}-\d{2}$/.test(value)) return value;
  const [y, m] = value.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("ar-EG", {
    month: "long",
    year: "numeric",
  });
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const clean = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return value;
  const [y, m, d] = clean.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("ar-EG", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function money(value: number | null | undefined): string {
  return `${Number(value || 0).toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })} ج.م`;
}

export default function MyAttendancePage() {
  const router = useRouter();
  const [me, setMe] = useState<Employee | null>(null);
  const [month, setMonth] = useState("");
  const [data, setData] = useState<MyAttendanceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [leaveType, setLeaveType] = useState<LeaveType>("paid");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");

  const isManager = me ? ["gm", "hr"].includes(me.roleKey) : false;

  const load = useCallback(
    async (targetMonth?: string) => {
      const token = getStoredToken();
      const user = getStoredEmployee();
      if (!token || !user) {
        router.replace("/login");
        return;
      }
      setMe(user);
      setLoading(true);
      try {
        const res = await fetch(
          `${API_URL}/api/attendance/me?month=${encodeURIComponent(
            targetMonth || month,
          )}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (res.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return;
        }
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.message || "تعذر تحميل بيانات الحضور");
        setData(body as MyAttendanceResponse);
      } catch (err) {
        setError(err instanceof Error ? err.message : "خطأ غير متوقع");
      } finally {
        setLoading(false);
      }
    },
    [router, month],
  );

  useEffect(() => {
    const today = todayStr();
    setMonth(currentMonth());
    setStartDate(today);
    setEndDate(today);
  }, []);

  useEffect(() => {
    if (!month) return;
    void load(month);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month]);

  async function submitLeave(e: FormEvent) {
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
        body: JSON.stringify({ leaveType, startDate, endDate, reason }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "تعذر إرسال طلب الإجازة");
      setShowForm(false);
      setReason("");
      setSuccess("تم إرسال طلب الإجازة وسيتم إبلاغك بعد اعتماده");
      await load(month);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ");
    } finally {
      setSaving(false);
    }
  }

  async function cancelLeave(id: number, requestNumber: string) {
    const token = getStoredToken();
    if (!token) return;
    if (!window.confirm(`إلغاء طلب ${requestNumber}؟`)) return;
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`${API_URL}/api/leaves/${id}/cancel`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "تعذر إلغاء الطلب");
      setSuccess(`تم إلغاء طلب ${requestNumber}`);
      await load(month);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ");
    }
  }

  const summary = data?.summary ?? null;

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <PrintHeader
        title="حضوري وإجازاتي"
        subtitle={`شهر ${formatMonth(month)}`}
      />

      <section className="no-print relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
            <span>🧑‍💼</span>
            <span>خدمة الموظف</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">حضوري وإجازاتي</h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
            تابع سجل حضورك الشهري، واطلب إجازة مدفوعة أو بدون أجر. تُحسب الإجازة
            المدفوعة دون خصم، وبدون الأجر تُخصم من الراتب الشهري.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value || currentMonth())}
            className="rounded-xl bg-white/10 border border-white/20 text-white px-3 py-2.5 text-xs font-bold [color-scheme:dark]"
          />
          <button
            type="button"
            onClick={() => {
              const today = todayStr();
              setShowForm(true);
              setStartDate(today);
              setEndDate(today);
            }}
            className="px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-black"
          >
            🌴 طلب إجازة
          </button>
          {isManager && (
            <Link
              href="/hr/leaves"
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
            >
              إدارة الإجازات
            </Link>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold"
          >
            🖨️ طباعة
          </button>
        </div>
      </section>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />
      <AlertBanner
        type="success"
        message={success}
        onDismiss={() => setSuccess(null)}
      />

      {loading && !data ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <>
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">الراتب الأساسي</div>
              <div className="text-xl font-black mt-1">
                {money(summary?.baseSalary)}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">
                قيمة اليوم ({data?.settings.monthlyWorkDays ?? 26} يوم)
              </div>
              <div className="text-xl font-black mt-1 text-sky-600 dark:text-sky-400">
                {money(summary?.dailyRate)}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">أيام الحضور</div>
              <div className="text-xl font-black mt-1 text-emerald-600 dark:text-emerald-400">
                {summary?.presentDays ?? 0}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">خصم الغياب</div>
              <div className="text-xl font-black mt-1 text-rose-600 dark:text-rose-400">
                {money(summary?.deduction)}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">أيام الغياب</div>
              <div className="text-xl font-black mt-1 text-rose-600 dark:text-rose-400">
                {summary?.absentDays ?? 0}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">إجازات مدفوعة</div>
              <div className="text-xl font-black mt-1 text-sky-600 dark:text-sky-400">
                {summary?.paidLeaveDays ?? 0}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">إجازات بدون أجر</div>
              <div className="text-xl font-black mt-1 text-amber-600 dark:text-amber-400">
                {summary?.unpaidLeaveDays ?? 0}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">أيام العمل بالشهر</div>
              <div className="text-xl font-black mt-1">
                {summary?.workDays ?? data?.workDays ?? 0}
              </div>
            </div>
          </section>

          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-sm">
            <h2 className="text-sm font-black">سجل الحضور — {formatMonth(month)}</h2>
            {(data?.records.length ?? 0) === 0 ? (
              <p className="text-xs text-slate-400">
                لا توجد سجلات حضور مسجّلة لهذا الشهر بعد.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {data?.records.map((rec) => (
                  <span
                    key={rec.id}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                      RECORD_STYLES[rec.status] || "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {formatDate(rec.attendanceDate)} —{" "}
                    {rec.statusLabel || rec.status}
                    {rec.lateMinutes > 0 ? ` (${rec.lateMinutes} د)` : ""}
                  </span>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
            <div className="p-5 pb-0 flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-sm font-black">طلبات إجازاتي</h2>
              <button
                type="button"
                onClick={() => {
                  const today = todayStr();
                  setShowForm(true);
                  setStartDate(today);
                  setEndDate(today);
                }}
                className="no-print px-3 py-1.5 rounded-lg bg-sky-600 text-white text-[11px] font-bold"
              >
                ➕ طلب جديد
              </button>
            </div>
            <table className="w-full text-xs text-right mt-3">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="p-3">رقم الطلب</th>
                  <th className="p-3">النوع</th>
                  <th className="p-3">من</th>
                  <th className="p-3">إلى</th>
                  <th className="p-3">الأيام</th>
                  <th className="p-3">الحالة</th>
                  <th className="p-3">القرار</th>
                  <th className="p-3 no-print">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(data?.leaves.length ?? 0) === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-slate-400">
                      لا توجد طلبات إجازة لهذا الشهر
                    </td>
                  </tr>
                ) : (
                  data?.leaves.map((leave) => (
                    <tr key={leave.id}>
                      <td className="p-3 font-bold">{leave.requestNumber}</td>
                      <td className="p-3">{leave.leaveTypeLabel}</td>
                      <td className="p-3">{formatDate(leave.startDate)}</td>
                      <td className="p-3">{formatDate(leave.endDate)}</td>
                      <td className="p-3 font-bold">{leave.daysCount}</td>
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
                        {leave.decisionByName
                          ? `${leave.decisionByName} — ${formatDate(
                              leave.decisionAt,
                            )}`
                          : "—"}
                      </td>
                      <td className="p-3 no-print">
                        {leave.status === "pending" ? (
                          <button
                            type="button"
                            onClick={() =>
                              void cancelLeave(leave.id, leave.requestNumber)
                            }
                            className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[10px] font-bold"
                          >
                            إلغاء
                          </button>
                        ) : (
                          <span className="text-[10px] text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>
        </>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <form
            onSubmit={submitLeave}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-black">طلب إجازة جديد</h3>
                <p className="text-xs text-slate-500">
                  تُحسب الأيام باستثناء الإجازات الأسبوعية للشركة.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>
            <label className="text-[11px] space-y-1 block">
              <span className="text-slate-500">نوع الإجازة</span>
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
                <span className="text-slate-500">من تاريخ</span>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </label>
              <label className="text-[11px] space-y-1 block">
                <span className="text-slate-500">إلى تاريخ</span>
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
              <span className="text-slate-500">سبب الإجازة</span>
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
                onClick={() => setShowForm(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold disabled:opacity-50"
              >
                {saving ? "جارٍ الإرسال…" : "إرسال الطلب"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
