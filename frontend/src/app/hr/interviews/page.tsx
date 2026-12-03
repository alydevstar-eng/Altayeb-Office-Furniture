"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { ViewToggle, type ViewMode } from "@/components/ViewToggle";
import {
  API_URL,
  clearStoredAuth,
  getMediaViewUrl,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";

interface CandidateItem {
  id: number;
  fullName: string;
  phone: string;
  email: string | null;
  targetRoleKey: string | null;
  interviewDate: string | null;
  status: string;
  rating: number | null;
  cvUrl: string | null;
  notes: string | null;
  formId?: number | null;
  formTitle?: string | null;
  hiredEmployeeId?: number | null;
}

const ROLE_NAMES: Record<string, string> = {
  sales: "موظف مبيعات",
  sales_manager: "مدير المبيعات",
  production: "الإنتاج",
  marketing: "التسويق",
  marketing_manager: "مدير التسويق",
  hr: "الموارد البشرية",
};

const STATUSES = [
  "جديد",
  "مجدول للمقابلة",
  "تمت المقابلة",
  "مقبول / فرصة تعيين",
  "مرفوض",
  "تم التعيين",
];

export default function HrInterviewsPage() {
  const router = useRouter();
  const [candidates, setCandidates] = useState<CandidateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"" | "form" | "manual">("");
  const [deleteTarget, setDeleteTarget] = useState<CandidateItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [scheduleTarget, setScheduleTarget] = useState<CandidateItem | null>(null);
  const [schedDate, setSchedDate] = useState("");
  const [schedNotes, setSchedNotes] = useState("");
  const [savingSched, setSavingSched] = useState(false);

  async function loadCandidates() {
    const token = getStoredToken();
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/hr/interviews`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (res.status === 403) {
        router.replace("/workspace");
        return;
      }
      if (!res.ok) throw new Error("تعذر تحميل سجل المقابلات والمتقدمين");
      setCandidates(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const user = getStoredEmployee();
    if (!user) {
      router.replace("/login");
      return;
    }
    if (user.roleKey !== "hr" && user.roleKey !== "gm") {
      router.replace("/workspace");
      return;
    }
    void loadCandidates();
  }, [router]);

  async function handleConfirmDelete() {
    const token = getStoredToken();
    if (!token || !deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `${API_URL}/api/hr/interviews/${deleteTarget.id}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!res.ok) throw new Error("فشل حذف سجل المتقدم");
      setDeleteTarget(null);
      await loadCandidates();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حذف السجل");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  const filtered = candidates.filter((c) => {
    if (statusFilter && c.status !== statusFilter) return false;
    if (sourceFilter === "form" && !c.formId) return false;
    if (sourceFilter === "manual" && c.formId) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.fullName.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      (c.formTitle || "").toLowerCase().includes(q) ||
      (c.notes || "").toLowerCase().includes(q)
    );
  });

  async function handleScheduleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!scheduleTarget) return;
    const token = getStoredToken();
    if (!token) return;
    setSavingSched(true);
    try {
      const res = await fetch(`${API_URL}/api/hr/interviews/${scheduleTarget.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          status: "مجدول للمقابلة",
          interviewDate: schedDate || undefined,
          notes: schedNotes.trim() || scheduleTarget.notes || undefined,
        }),
      });
      if (!res.ok) throw new Error("تعذر جدولة المقابلة");
      setScheduleTarget(null);
      setSchedNotes("");
      await loadCandidates();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ في الجدولة");
    } finally {
      setSavingSched(false);
    }
  }

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-teal-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-teal-500/15 text-teal-300 border border-teal-500/30">
            <span>📋</span>
            <span>نظام المقابلات وفرص التعيين (HR)</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            المتقدمون للوظائف والمقابلات الشخصية
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            الاحتفاظ بالسيرة الذاتية (CV) وملاحظات المقابلات وتقييم المرشحين لفرص التعيين المستقبلية.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            href="/hr"
            className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/15 transition"
          >
            ← مركز الموارد البشرية
          </Link>
          <Link
            href="/hr/interviews/forms"
            className="px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-bold shadow-md transition"
          >
            📝 نماذج التقديم (Google Forms)
          </Link>
          <Link
            href="/hr/interviews/new"
            className="px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-black shadow-md transition"
          >
            ➕ إضافة متقدم / مقابلة
          </Link>
        </div>
      </section>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      {/* KPIs */}
      {!loading && (
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-400">إجمالي المتقدمين</div>
            <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
              {candidates.length}
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-400">مجدول / تمت المقابلة</div>
            <div className="text-2xl font-black text-sky-600 dark:text-sky-400 mt-1">
              {
                candidates.filter(
                  (c) =>
                    c.status === "مجدول للمقابلة" ||
                    c.status === "تمت المقابلة",
                ).length
              }
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-400">فرص تعيين مقبولة</div>
            <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
              {
                candidates.filter((c) => c.status === "مقبول / فرصة تعيين")
                  .length
              }
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-400">تم التعيين</div>
            <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">
              {candidates.filter((c) => c.status === "تم التعيين").length}
            </div>
          </div>
        </section>
      )}

      {/* Search & Status Filters */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="🔍 ابحث باسم المتقدم، الهاتف، اسم النموذج، أو الملاحظات..."
            className="flex-1 min-w-[220px] sm:max-w-md px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm text-slate-900 dark:text-white"
          />
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as "" | "form" | "manual")}
            className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
          >
            <option value="">كل المصادر</option>
            <option value="form">📝 مقدم عبر فورم إلكتروني</option>
            <option value="manual">✍️ إضافة يدوية</option>
          </select>
          <ViewToggle value={viewMode} onChange={setViewMode} />
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setStatusFilter("")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
              !statusFilter
                ? "bg-amber-500 text-slate-950"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
            }`}
          >
            الكل ({candidates.length})
          </button>
          {STATUSES.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                statusFilter === st
                  ? "bg-amber-500 text-slate-950"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : filtered.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
          لا يوجد متقدمون مطابقون للبحث.
        </div>
      ) : viewMode === "table" ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900">
          <table className="w-full text-xs sm:text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3 text-right font-bold">الاسم</th>
                <th className="px-4 py-3 text-right font-bold">الهاتف</th>
                <th className="px-4 py-3 text-right font-bold">الوظيفة المطلوبة</th>
                <th className="px-4 py-3 text-right font-bold">تاريخ المقابلة</th>
                <th className="px-4 py-3 text-right font-bold">التقييم</th>
                <th className="px-4 py-3 text-right font-bold">الحالة</th>
                <th className="px-4 py-3 text-right font-bold">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
                  <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">{c.fullName}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300 font-mono">{c.phone}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                    {c.targetRoleKey ? (ROLE_NAMES[c.targetRoleKey] || c.targetRoleKey) : "—"}
                  </td>
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400 font-mono">{c.interviewDate || "—"}</td>
                  <td className="px-4 py-3 text-amber-500 font-bold">
                    {c.rating ? `${"⭐".repeat(c.rating)} (${c.rating}/5)` : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-teal-100 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300">
                      {c.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {c.status === "جديد" && (
                        <button
                          type="button"
                          onClick={() => {
                            setScheduleTarget(c);
                            setSchedDate(new Date().toISOString().slice(0, 10));
                            setSchedNotes("");
                          }}
                          className="px-2.5 py-1 rounded-lg bg-sky-600 text-white text-[11px] font-bold"
                        >
                          📅 جدولة مقابلة
                        </button>
                      )}
                      <Link href={`/hr/interviews/${c.id}`} className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-bold">معاينة</Link>
                      <Link href={`/hr/interviews/${c.id}/edit`} className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-[11px] font-bold">تعديل</Link>
                      <button type="button" onClick={() => setDeleteTarget(c)} className="px-2 py-1 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-[11px] font-bold">حذف</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : viewMode === "list" ? (
        <div className="space-y-2">
          {filtered.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-400/50 transition">
              <div className="flex items-center gap-3 min-w-0">
                <div>
                  <p className="font-bold text-sm text-slate-900 dark:text-white truncate">{c.fullName}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    📞 {c.phone}
                    {c.targetRoleKey && ` • ${ROLE_NAMES[c.targetRoleKey] || c.targetRoleKey}`}
                    {c.interviewDate && ` • 📅 ${c.interviewDate}`}
                    {c.rating && ` • ${"⭐".repeat(c.rating)}`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-teal-100 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300">{c.status}</span>
                <Link href={`/hr/interviews/${c.id}`} className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-bold">معاينة</Link>
                <Link href={`/hr/interviews/${c.id}/edit`} className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-[11px] font-bold">تعديل</Link>
                <button type="button" onClick={() => setDeleteTarget(c)} className="px-2 py-1 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-[11px] font-bold">حذف</button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((c) => (
            <div
              key={c.id}
              className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3 flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-extrabold text-base text-slate-900 dark:text-white">
                      {c.fullName}
                    </h2>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      📞 {c.phone}
                      {c.targetRoleKey &&
                        ` • ${ROLE_NAMES[c.targetRoleKey] || c.targetRoleKey}`}
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-teal-100 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 shrink-0">
                    {c.status}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                  {c.interviewDate && (
                    <span className="font-mono">📅 {c.interviewDate}</span>
                  )}
                  {c.rating && (
                    <span className="font-bold text-amber-500">
                      {"⭐".repeat(c.rating)} ({c.rating}/5)
                    </span>
                  )}
                  {c.cvUrl && (
                    <a
                      href={getMediaViewUrl(c.cvUrl)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sky-600 dark:text-sky-400 font-bold hover:underline"
                    >
                      📄 عرض الـ CV ↗
                    </a>
                  )}
                </div>

                {c.notes && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-100 dark:border-slate-800">
                    {c.notes}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <Link
                  href={`/hr/interviews/${c.id}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-bold transition"
                >
                  <span>👁️</span>
                  <span>معاينة</span>
                </Link>
                <div className="flex items-center gap-1.5">
                  <Link
                    href={`/hr/interviews/${c.id}/edit`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 text-amber-700 dark:text-amber-300 text-xs font-bold transition"
                  >
                    <span>✏️</span>
                    <span>تعديل</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(c)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-red-50 dark:bg-red-950/40 hover:bg-red-100 text-red-600 dark:text-red-400 text-xs font-bold transition"
                  >
                    <span>🗑️</span>
                    <span>حذف</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="تأكيد حذف سجل المتقدم"
        message={`هل أنت متأكد من حذف بيانات "${deleteTarget?.fullName}"؟`}
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      {scheduleTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleScheduleSubmit}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black">📅 جدولة موعد مقابلة</h3>
              <button type="button" onClick={() => setScheduleTarget(null)} className="text-slate-400">
                ✕
              </button>
            </div>
            <p className="text-xs text-slate-500">
              تحويل المتقدم <strong>{scheduleTarget.fullName}</strong> إلى مرحلة المقابلة الشخصية:
            </p>
            <div>
              <label className="block text-xs font-bold mb-1">تاريخ المقابلة *</label>
              <input
                type="date"
                required
                value={schedDate}
                onChange={(e) => setSchedDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">ملاحظات الجدولة</label>
              <textarea
                rows={3}
                value={schedNotes}
                onChange={(e) => setSchedNotes(e.target.value)}
                placeholder="الساعة والمكان أو اسم المُقابِل..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setScheduleTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingSched}
                className="px-5 py-2 rounded-xl bg-sky-600 text-white text-xs font-black disabled:opacity-60"
              >
                {savingSched ? "جاري الحفظ..." : "تأكيد الموعد"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
