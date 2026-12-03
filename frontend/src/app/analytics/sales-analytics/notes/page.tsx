"use client";

import Link from "next/link";
import { SearchableSelect } from "@/components/SearchableSelect";
import { useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { AnalyticsNav } from "@/components/AnalyticsNav";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import {
  API_URL,
  clearStoredAuth,
  type Customer,
  type Employee,
  getStoredToken,
} from "@/lib/api";

interface IndexedNote {
  id: number;
  customerId: number;
  customerCode: string | null;
  customerName: string;
  authorId: number;
  authorCode: string | null;
  authorName: string;
  authorUsername: string;
  authorRole: string;
  note: string;
  createdAt: string;
}

export default function NotesIndexPage() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [reps, setReps] = useState<
    Array<{ id: number; fullName: string; username: string; role: string }>
  >([]);
  const [notes, setNotes] = useState<IndexedNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadNotes = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const meRes = await fetch(`${API_URL}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (meRes.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      const me: Employee = await meRes.json();
      if (me.roleKey !== "sales_manager" && me.roleKey !== "gm") {
        router.replace("/workspace");
        return;
      }

      const qs = new URLSearchParams();
      if (q.trim()) qs.set("q", q.trim());
      if (customerId) qs.set("customerId", customerId);
      if (employeeId) qs.set("employeeId", employeeId);
      if (dateFrom) qs.set("dateFrom", dateFrom);
      if (dateTo) qs.set("dateTo", dateTo);

      const [notesRes, custRes, repsRes] = await Promise.all([
        fetch(`${API_URL}/api/customers/analytics/notes?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        customers.length === 0
          ? fetch(`${API_URL}/api/customers`, {
              headers: { Authorization: `Bearer ${token}` },
            })
          : Promise.resolve(null),
        reps.length === 0
          ? fetch(`${API_URL}/api/customers/sales-reps`, {
              headers: { Authorization: `Bearer ${token}` },
            })
          : Promise.resolve(null),
      ]);

      if (!notesRes.ok) throw new Error("تعذر تحميل فهرس الملاحظات");
      setNotes(await notesRes.json());
      if (custRes && custRes.ok) setCustomers(await custRes.json());
      if (repsRes && repsRes.ok) setReps(await repsRes.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ في الاتصال");
    } finally {
      setLoading(false);
    }
  }, [customerId, customers.length, dateFrom, dateTo, employeeId, q, reps.length, router]);

  useEffect(() => {
    void loadNotes();
  }, [loadNotes]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void loadNotes();
  }

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
          فهرس ومتابعة الملاحظات
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          بحث وفهرسة دقيقة لكل الملاحظات حسب العميل أو الموظف أو التاريخ لتسهيل التقييمات
        </p>
      </div>

      <AnalyticsNav />
      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3"
      >
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="ابحث في نص الملاحظة أو الكود..."
          className="lg:col-span-2 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm"
        />
        <SearchableSelect
          value={customerId}
          onChange={setCustomerId}
          allowClear
          placeholder="كل العملاء"
          searchPlaceholder="🔍 ابحث باسم العميل أو الكود..."
          options={[
            { value: "", label: "كل العملاء" },
            ...customers.map((c) => ({
              value: String(c.id),
              label: c.fullName,
              sublabel: c.customerCode || undefined,
            })),
          ]}
        />
        <SearchableSelect
          value={employeeId}
          onChange={setEmployeeId}
          allowClear
          placeholder="كل الموظفين"
          searchPlaceholder="🔍 ابحث باسم الموظف..."
          options={[
            { value: "", label: "كل الموظفين" },
            ...reps.map((r) => ({
              value: String(r.id),
              label: r.fullName,
            })),
          ]}
        />
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          title="من تاريخ"
          className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs"
        />
        <button
          type="submit"
          className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-bold"
        >
          🔍 تصفية الفهرس
        </button>
      </form>

      <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            سجل الملاحظات المفهرس ({notes.length})
          </h2>
          {(q || customerId || employeeId || dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                setQ("");
                setCustomerId("");
                setEmployeeId("");
                setDateFrom("");
                setDateTo("");
              }}
              className="text-xs text-amber-600 dark:text-amber-400 font-bold hover:underline"
            >
              إعادة ضبط الفلاتر
            </button>
          )}
        </div>

        {loading ? (
          <LoadingSkeleton rows={4} />
        ) : notes.length === 0 ? (
          <p className="text-center text-sm text-slate-500 dark:text-slate-400 py-8">
            لا توجد ملاحظات مطابقة لمعايير البحث.
          </p>
        ) : (
          <div className="space-y-3">
            {notes.map((n) => (
              <div
                key={n.id}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/crm/customers/${n.customerId}`}
                      className="px-2.5 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 font-bold hover:underline"
                    >
                      {n.customerCode ? `${n.customerCode} • ` : ""}
                      {n.customerName}
                    </Link>
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-semibold">
                      {n.authorCode ? `${n.authorCode} • ` : ""}
                      {n.authorName} ({n.authorRole})
                    </span>
                  </div>
                  <span className="text-slate-400 font-mono">
                    {new Date(n.createdAt).toLocaleString("ar-EG")}
                  </span>
                </div>
                <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                  {n.note}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
