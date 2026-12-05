"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { PrintHeader } from "@/components/PrintHeader";
import {
  API_URL,
  clearStoredAuth,
  type AttendanceEmployeeSummary,
  type AttendanceRecord,
  type AttendanceRegisterResponse,
  type AttendanceStatus,
  type Employee,
  type HrSettings,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";
import { exportToExcelCsv } from "@/lib/export";

const WEEKDAYS: { value: number; label: string }[] = [
  { value: 6, label: "السبت" },
  { value: 0, label: "الأحد" },
  { value: 1, label: "الاثنين" },
  { value: 2, label: "الثلاثاء" },
  { value: 3, label: "الأربعاء" },
  { value: 4, label: "الخميس" },
  { value: 5, label: "الجمعة" },
];

const STATUS_OPTIONS: { value: AttendanceStatus; label: string }[] = [
  { value: "present", label: "حاضر" },
  { value: "absent", label: "غائب" },
  { value: "late", label: "متأخر" },
  { value: "remote", label: "عمل عن بُعد" },
  { value: "leave", label: "إجازة" },
  { value: "holiday", label: "عطلة رسمية" },
  { value: "weekend", label: "إجازة أسبوعية" },
];

const STATUS_STYLES: Record<string, string> = {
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

function money(value: number | null | undefined): string {
  return `${Number(value || 0).toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })} ج.م`;
}

function shortDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("ar-EG", {
    day: "2-digit",
    month: "short",
  });
}

function statusLabel(status: string): string {
  return STATUS_OPTIONS.find((s) => s.value === status)?.label || status;
}

function eachDate(start: string, end: string): string[] {
  if (!start || !end || end < start) return [];
  const dates: string[] = [];
  const cursor = new Date(`${start}T00:00:00`);
  const last = new Date(`${end}T00:00:00`);
  while (cursor.getTime() <= last.getTime() && dates.length < 120) {
    dates.push(
      `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(
        2,
        "0",
      )}-${String(cursor.getDate()).padStart(2, "0")}`,
    );
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
}

export default function AttendancePage() {
  const router = useRouter();
  const [me, setMe] = useState<Employee | null>(null);
  const [month, setMonth] = useState("");
  const [data, setData] = useState<AttendanceRegisterResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<number[]>([]);
  const [expanded, setExpanded] = useState<number | null>(null);

  /* Settings */
  const [showSettings, setShowSettings] = useState(false);
  const [monthlyWorkDays, setMonthlyWorkDays] = useState(26);
  const [weeklyHolidays, setWeeklyHolidays] = useState<number[]>([5]);
  const [absenceMultiplier, setAbsenceMultiplier] = useState(1);

  /* Bulk marking */
  const [bulkFrom, setBulkFrom] = useState("");
  const [bulkTo, setBulkTo] = useState("");
  const [bulkStatus, setBulkStatus] = useState<AttendanceStatus>("present");

  /* Single marking */
  const [markEmployee, setMarkEmployee] =
    useState<AttendanceEmployeeSummary | null>(null);
  const [markDate, setMarkDate] = useState("");
  const [markStatus, setMarkStatus] = useState<AttendanceStatus>("present");
  const [markNotes, setMarkNotes] = useState("");
  const [markLate, setMarkLate] = useState("");

  const applySettings = useCallback((settings: HrSettings) => {
    setMonthlyWorkDays(settings.monthlyWorkDays);
    setWeeklyHolidays(settings.weeklyHolidays);
    setAbsenceMultiplier(settings.absenceMultiplier);
  }, []);

  const load = useCallback(
    async (nextMonth?: string) => {
      const token = getStoredToken();
      const user = getStoredEmployee();
      if (!token || !user) {
        router.replace("/login");
        return;
      }
      if (!["gm", "hr"].includes(user.roleKey)) {
        router.replace("/hr/my-attendance");
        return;
      }
      setMe(user);
      const targetMonth = nextMonth || month;
      setLoading(true);
      try {
        const qs = new URLSearchParams({ month: targetMonth });
        if (search.trim()) qs.set("q", search.trim());
        const regRes = await fetch(
          `${API_URL}/api/attendance/register?${qs.toString()}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (regRes.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return;
        }
        const regBody = await regRes.json().catch(() => ({}));
        if (!regRes.ok) {
          throw new Error(regBody.message || "تعذر تحميل سجل الحضور");
        }
        setData(regBody as AttendanceRegisterResponse);
        applySettings(regBody.settings);
      } catch (err) {
        setError(err instanceof Error ? err.message : "خطأ غير متوقع");
      } finally {
        setLoading(false);
      }
    },
    [router, month, search, applySettings],
  );

  useEffect(() => {
    const today = todayStr();
    setMonth(currentMonth());
    setBulkFrom(today);
    setBulkTo(today);
  }, []);

  useEffect(() => {
    if (!month) return;
    void load(month);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const items = data?.items ?? [];
    if (!q) return items;
    return items.filter(
      (i) =>
        i.fullName.toLowerCase().includes(q) ||
        (i.employeeCode || "").toLowerCase().includes(q) ||
        (i.department || "").toLowerCase().includes(q),
    );
  }, [data, search]);

  const allSelected =
    filtered.length > 0 && filtered.every((i) => selected.includes(i.employeeId));

  function toggleSelect(employeeId: number) {
    setSelected((prev) =>
      prev.includes(employeeId)
        ? prev.filter((id) => id !== employeeId)
        : [...prev, employeeId],
    );
  }

  function toggleSelectAll() {
    if (allSelected) {
      setSelected([]);
    } else {
      setSelected(filtered.map((i) => i.employeeId));
    }
  }

  async function saveSettings() {
    const token = getStoredToken();
    if (!token) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`${API_URL}/api/attendance/settings`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          monthlyWorkDays,
          weeklyHolidays,
          absenceMultiplier,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "تعذر حفظ الإعدادات");
      applySettings(body);
      setShowSettings(false);
      setSuccess("تم حفظ إعدادات الحضور والإجازات الأسبوعية");
      await load(month);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ");
    } finally {
      setSaving(false);
    }
  }

  async function saveBulk() {
    const token = getStoredToken();
    if (!token) return;
    const dates = eachDate(bulkFrom, bulkTo);
    if (dates.length === 0) {
      setError("حدد نطاق تواريخ صالحًا");
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`${API_URL}/api/attendance/bulk`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          employeeIds: selected.length > 0 ? selected : undefined,
          dates,
          status: bulkStatus,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "تعذر تسجيل الحضور");
      setSuccess(
        `تم تسجيل «${statusLabel(bulkStatus)}» لعدد ${body.employees ?? "—"} موظف في ${
          body.dates ?? dates.length
        } يوم`,
      );
      setSelected([]);
      await load(month);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ");
    } finally {
      setSaving(false);
    }
  }

  async function saveSingle() {
    const token = getStoredToken();
    if (!token || !markEmployee) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`${API_URL}/api/attendance`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          employeeId: markEmployee.employeeId,
          attendanceDate: markDate,
          status: markStatus,
          lateMinutes: Number(markLate || 0),
          notes: markNotes,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "تعذر تسجيل الحضور");
      setSuccess(
        `تم تسجيل «${statusLabel(markStatus)}» للموظف ${markEmployee.fullName}`,
      );
      setMarkEmployee(null);
      setMarkNotes("");
      setMarkLate("");
      await load(month);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ");
    } finally {
      setSaving(false);
    }
  }

  async function removeRecord(record: AttendanceRecord) {
    const token = getStoredToken();
    if (!token) return;
    if (!window.confirm(`حذف سجل ${shortDate(record.attendanceDate)}؟`)) return;
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/attendance/${record.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "تعذر حذف السجل");
      await load(month);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ");
    }
  }

  const summary = data?.summary;
  const canManage = me ? ["gm", "hr"].includes(me.roleKey) : false;

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <PrintHeader
        title="سجل الحضور والغياب والإجازات"
        subtitle={`شهر ${formatMonth(month)}`}
      />

      <section className="no-print relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
            <span>🗓️</span>
            <span>الحضور والغياب</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            سجل الحضور والإجازات الأسبوعية
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
            سجّل حضور وغياب الموظفين، وحدد الإجازات الأسبوعية للشركة. يُحسب خصم
            الغياب على أساس الراتب الأساسي مقسومًا على عدد أيام العمل الشهرية.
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
            onClick={() => setShowSettings((v) => !v)}
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold"
          >
            ⚙️ إعدادات الأسبوع
          </button>
          <Link
            href="/hr/leaves"
            className="px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-black"
          >
            🌴 طلبات الإجازات
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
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

      {!canManage && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 p-4 text-xs text-amber-800 dark:text-amber-200">
          عرض فقط — إدارة الحضور متاحة لمدير الموارد البشرية والمدير العام. يمكنك
          متابعة حضورك وطلب الإجازات من صفحة{" "}
          <Link href="/hr/my-attendance" className="font-bold underline">
            حضوري وإجازاتي
          </Link>
          .
        </div>
      )}

      {showSettings && canManage && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black">إعدادات الحضور والرواتب</h2>
            <button
              type="button"
              onClick={() => setShowSettings(false)}
              className="text-xs text-slate-400 hover:text-slate-600"
            >
              إغلاق ✕
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="text-xs space-y-1 block">
              <span className="font-bold text-slate-600 dark:text-slate-300">
                عدد أيام العمل الشهرية (مقسوم عليها الراتب)
              </span>
              <input
                type="number"
                min={1}
                max={31}
                value={monthlyWorkDays}
                onChange={(e) => setMonthlyWorkDays(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-xs space-y-1 block">
              <span className="font-bold text-slate-600 dark:text-slate-300">
                معامل خصم الغياب (1 = خصم يوم مقابل يوم)
              </span>
              <input
                type="number"
                min={0}
                max={10}
                step={0.25}
                value={absenceMultiplier}
                onChange={(e) => setAbsenceMultiplier(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </label>
          </div>
          <div>
            <div className="text-xs font-bold text-slate-600 dark:text-slate-300 mb-2">
              أيام الإجازة الأسبوعية
            </div>
            <div className="flex flex-wrap gap-2">
              {WEEKDAYS.map((day) => {
                const active = weeklyHolidays.includes(day.value);
                return (
                  <button
                    key={day.value}
                    type="button"
                    onClick={() =>
                      setWeeklyHolidays((prev) =>
                        prev.includes(day.value)
                          ? prev.filter((d) => d !== day.value)
                          : [...prev, day.value].sort((a, b) => a - b),
                      )
                    }
                    className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${
                      active
                        ? "bg-emerald-600 text-white border-emerald-600"
                        : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                    }`}
                  >
                    {day.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void saveSettings()}
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 text-white text-xs font-bold disabled:opacity-50"
            >
              {saving ? "جارٍ الحفظ…" : "حفظ الإعدادات"}
            </button>
          </div>
        </section>
      )}

      {loading && !data ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <>
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">أيام العمل بالشهر</div>
              <div className="text-xl font-black mt-1">
                {summary?.workDays ?? 0} يوم
              </div>
              <div className="text-[10px] text-slate-400 mt-1">
                الراتب ÷ {data?.settings.monthlyWorkDays ?? 26}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">أيام الحضور</div>
              <div className="text-xl font-black mt-1 text-emerald-600 dark:text-emerald-400">
                {summary?.totalPresentDays ?? 0}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">أيام الغياب</div>
              <div className="text-xl font-black mt-1 text-rose-600 dark:text-rose-400">
                {summary?.totalAbsentDays ?? 0}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">إجمالي خصم الغياب</div>
              <div className="text-xl font-black mt-1 text-rose-600 dark:text-rose-400">
                {money(summary?.totalAttendanceDeduction)}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">إجازات مدفوعة</div>
              <div className="text-xl font-black mt-1 text-sky-600 dark:text-sky-400">
                {summary?.totalPaidLeaveDays ?? 0}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">إجازات بدون أجر</div>
              <div className="text-xl font-black mt-1 text-amber-600 dark:text-amber-400">
                {summary?.totalUnpaidLeaveDays ?? 0}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">أيام التأخير</div>
              <div className="text-xl font-black mt-1 text-amber-600 dark:text-amber-400">
                {summary?.totalLateDays ?? 0}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">عدد الموظفين</div>
              <div className="text-xl font-black mt-1">
                {summary?.employeesCount ?? 0}
              </div>
            </div>
          </section>

          {canManage && (
            <section className="no-print rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-sm">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="text-sm font-black">تسجيل حضور جماعي</h2>
                <span className="text-[11px] text-slate-400">
                  {selected.length > 0
                    ? `${selected.length} موظف محدد`
                    : "سيُطبّق على كل الموظفين الظاهرين"}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label className="text-[11px] space-y-1 block">
                  <span className="text-slate-500">من تاريخ</span>
                  <input
                    type="date"
                    value={bulkFrom}
                    onChange={(e) => setBulkFrom(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  />
                </label>
                <label className="text-[11px] space-y-1 block">
                  <span className="text-slate-500">إلى تاريخ</span>
                  <input
                    type="date"
                    value={bulkTo}
                    onChange={(e) => setBulkTo(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  />
                </label>
                <label className="text-[11px] space-y-1 block">
                  <span className="text-slate-500">الحالة</span>
                  <select
                    value={bulkStatus}
                    onChange={(e) =>
                      setBulkStatus(e.target.value as AttendanceStatus)
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  >
                    {STATUS_OPTIONS.filter(
                      (s) => s.value !== "weekend" && s.value !== "leave",
                    ).map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() => void saveBulk()}
                    disabled={saving}
                    className="w-full px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-50"
                  >
                    {saving ? "جارٍ التسجيل…" : "تسجيل للفترة"}
                  </button>
                </div>
              </div>
              <p className="text-[11px] text-slate-400">
                تُستثنى أيام الإجازة الأسبوعية تلقائيًا. لتسجيل عطلة رسمية اختر
                «عطلة رسمية». الحد الأقصى 120 يومًا في العملية.
              </p>
            </section>
          )}

          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث باسم الموظف أو الكود أو القسم..."
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs w-72"
              />
              <button
                type="button"
                onClick={() => void load(month)}
                className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
              >
                تحديث
              </button>
            </div>
            <button
              type="button"
              onClick={() =>
                exportToExcelCsv(
                  `attendance-${month}`,
                  [
                    "الكود",
                    "الموظف",
                    "القسم",
                    "أيام العمل",
                    "الحضور",
                    "الغياب",
                    "إجازة مدفوعة",
                    "إجازة بدون أجر",
                    "التأخير",
                    "قيمة اليوم",
                    "خصم الغياب",
                  ],
                  filtered.map((i) => [
                    i.employeeCode || "",
                    i.fullName,
                    i.department || "",
                    i.workDays,
                    i.presentDays,
                    i.absentDays,
                    i.paidLeaveDays,
                    i.unpaidLeaveDays,
                    i.lateDays,
                    i.dailyRate,
                    i.deduction,
                  ]),
                )
              }
              className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold"
            >
              📥 تصدير Excel
            </button>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  {canManage && (
                    <th className="p-3 no-print">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={toggleSelectAll}
                        aria-label="تحديد الكل"
                      />
                    </th>
                  )}
                  <th className="p-3">الموظف</th>
                  <th className="p-3">أيام العمل</th>
                  <th className="p-3">حضور</th>
                  <th className="p-3">غياب</th>
                  <th className="p-3">إجازة مدفوعة</th>
                  <th className="p-3">بدون أجر</th>
                  <th className="p-3">تأخير</th>
                  <th className="p-3">قيمة اليوم</th>
                  <th className="p-3">خصم الغياب</th>
                  <th className="p-3 no-print">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.length === 0 ? (
                  <tr>
                    <td
                      colSpan={canManage ? 11 : 10}
                      className="p-8 text-center text-slate-400"
                    >
                      لا يوجد موظفون مطابقون
                    </td>
                  </tr>
                ) : (
                  filtered.map((item) => {
                    const isExpanded = expanded === item.employeeId;
                    return (
                      <Fragment key={item.employeeId}>
                        <tr
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/30"
                        >
                          {canManage && (
                            <td className="p-3 no-print">
                              <input
                                type="checkbox"
                                checked={selected.includes(item.employeeId)}
                                onChange={() => toggleSelect(item.employeeId)}
                                aria-label={`تحديد ${item.fullName}`}
                              />
                            </td>
                          )}
                          <td className="p-3">
                            <Link
                              href={`/hr/employees/${item.employeeId}`}
                              className="font-bold hover:text-indigo-500"
                            >
                              {item.fullName}
                            </Link>
                            <div className="text-[11px] text-slate-400">
                              {item.employeeCode || "—"} • {item.role}
                            </div>
                          </td>
                          <td className="p-3">{item.workDays}</td>
                          <td className="p-3 text-emerald-600 dark:text-emerald-400 font-bold">
                            {item.presentDays}
                          </td>
                          <td className="p-3 text-rose-600 dark:text-rose-400 font-bold">
                            {item.absentDays}
                          </td>
                          <td className="p-3 text-sky-600 dark:text-sky-400">
                            {item.paidLeaveDays}
                          </td>
                          <td className="p-3 text-amber-600 dark:text-amber-400">
                            {item.unpaidLeaveDays}
                          </td>
                          <td className="p-3">{item.lateDays}</td>
                          <td className="p-3">{money(item.dailyRate)}</td>
                          <td className="p-3 font-black text-rose-600 dark:text-rose-400">
                            {money(item.deduction)}
                          </td>
                          <td className="p-3 no-print">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {canManage && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMarkEmployee(item);
                                    setMarkDate(todayStr());
                                    setMarkStatus("present");
                                    setMarkNotes("");
                                    setMarkLate("");
                                  }}
                                  className="px-2 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-bold"
                                >
                                  تسجيل
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setExpanded(isExpanded ? null : item.employeeId)
                                }
                                className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[10px] font-bold"
                              >
                                {isExpanded ? "إخفاء السجل" : `السجل (${item.records.length})`}
                              </button>
                            </div>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr key={`${item.employeeId}-records`}>
                            <td
                              colSpan={canManage ? 11 : 10}
                              className="bg-slate-50/70 dark:bg-slate-950/40 p-3"
                            >
                              {item.records.length === 0 ? (
                                <div className="text-[11px] text-slate-400">
                                  لا توجد سجلات حضور لهذا الشهر.
                                </div>
                              ) : (
                                <div className="flex flex-wrap gap-1.5">
                                  {item.records.map((rec) => (
                                    <span
                                      key={rec.id}
                                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[10px] font-bold ${
                                        STATUS_STYLES[rec.status] ||
                                        "bg-slate-100 text-slate-700"
                                      }`}
                                    >
                                      {shortDate(rec.attendanceDate)} —{" "}
                                      {rec.statusLabel || statusLabel(rec.status)}
                                      {rec.lateMinutes > 0
                                        ? ` (${rec.lateMinutes} د)`
                                        : ""}
                                      {canManage && (
                                        <button
                                          type="button"
                                          onClick={() => void removeRecord(rec)}
                                          className="opacity-60 hover:opacity-100"
                                          aria-label="حذف السجل"
                                        >
                                          ✕
                                        </button>
                                      )}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {markEmployee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-black">تسجيل حضور</h3>
                <p className="text-xs text-slate-500">{markEmployee.fullName}</p>
              </div>
              <button
                type="button"
                onClick={() => setMarkEmployee(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-[11px] space-y-1 block">
                <span className="text-slate-500">التاريخ</span>
                <input
                  type="date"
                  value={markDate}
                  onChange={(e) => setMarkDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </label>
              <label className="text-[11px] space-y-1 block">
                <span className="text-slate-500">الحالة</span>
                <select
                  value={markStatus}
                  onChange={(e) =>
                    setMarkStatus(e.target.value as AttendanceStatus)
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {markStatus === "late" && (
              <label className="text-[11px] space-y-1 block">
                <span className="text-slate-500">دقائق التأخير</span>
                <input
                  type="number"
                  min={0}
                  value={markLate}
                  onChange={(e) => setMarkLate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </label>
            )}
            <label className="text-[11px] space-y-1 block">
              <span className="text-slate-500">ملاحظات</span>
              <textarea
                rows={2}
                value={markNotes}
                onChange={(e) => setMarkNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs resize-none"
              />
            </label>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setMarkEmployee(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => void saveSingle()}
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold disabled:opacity-50"
              >
                {saving ? "جارٍ الحفظ…" : "حفظ"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="no-print text-[11px] text-slate-400">
        ملاحظة: خصم الغياب = (أيام الغياب + أيام الإجازة بدون أجر) × قيمة اليوم ×
        معامل الخصم. تُخصم تلقائيًا عند إنشاء مسير الرواتب من صفحة{" "}
        <Link href="/hr/payroll/payrolls" className="underline">
          مسير الرواتب
        </Link>
        .
      </div>
    </main>
  );
}
