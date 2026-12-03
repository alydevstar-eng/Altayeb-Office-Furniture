"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { SearchableSelect } from "@/components/SearchableSelect";
import {
  API_URL,
  clearStoredAuth,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";

interface EligibleEmployee {
  id: number;
  employeeCode: string | null;
  fullName: string;
  role: string;
  roleKey: string;
  canEvaluate: boolean;
}

function NewHrEvaluationContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialEmpId = searchParams.get("employeeId") || "";

  const [employees, setEmployees] = useState<EligibleEmployee[]>([]);
  const [employeeId, setEmployeeId] = useState(initialEmpId);
  const [rating, setRating] = useState(5);
  const [evalDate, setEvalDate] = useState("");
  const [dailyNote, setDailyNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setEvalDate(new Date().toISOString().slice(0, 10));
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (user.roleKey !== "hr" && user.roleKey !== "gm") {
      router.replace("/workspace");
      return;
    }

    async function load() {
      try {
        const res = await fetch(
          `${API_URL}/api/customers/analytics/hr-overview`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (res.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return;
        }
        if (!res.ok) throw new Error("تعذر تحميل قائمة الموظفين المؤهلين للتقييم");
        const data = await res.json();
        const eligible = (data.employees as EligibleEmployee[]).filter(
          (e) => e.canEvaluate,
        );
        setEmployees(eligible);
        if (!initialEmpId && eligible.length > 0) {
          setEmployeeId(String(eligible[0].id));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "خطأ غير متوقع");
      } finally {
        setLoading(false);
      }
    }

    void load();
  }, [router, initialEmpId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;

    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/customers/analytics/evaluations`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          employeeId: Number(employeeId),
          rating,
          evalDate,
          dailyNote,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.message || "فشل حفظ التقييم");
      }
      router.push("/hr/evaluations");
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حفظ التقييم");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="max-w-2xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">
            إضافة تقييم موظف (HR / الإدارة)
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            تظهر فقط الرتب والموظفون المصرح لك بتقييمهم حسب صلاحيات النظام
          </p>
        </div>
        <Link
          href="/hr/evaluations"
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
        >
          ← العودة
        </Link>
      </div>

      {error && <AlertBanner type="error" message={error} />}

      {loading ? (
        <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          جاري تحميل قائمة الموظفين...
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-5"
        >
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              الموظف والرتبة
            </label>
            <SearchableSelect
              value={employeeId}
              onChange={setEmployeeId}
              required
              placeholder="— اختر الموظف —"
              searchPlaceholder="🔍 ابحث باسم الموظف أو الكود أو الرتبة..."
              options={employees.map((emp) => ({
                value: String(emp.id),
                label: `${emp.fullName} (${emp.role})`,
                sublabel: emp.employeeCode || `#${emp.id}`,
              }))}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                التقييم (من 1 إلى 5)
              </label>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setRating(num)}
                    className={`h-10 w-10 rounded-xl text-sm font-black transition ${
                      rating >= num
                        ? "bg-amber-500 text-slate-950"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-400"
                    }`}
                  >
                    {num}★
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                تاريخ التقييم
              </label>
              <input
                type="date"
                value={evalDate}
                onChange={(e) => setEvalDate(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              ملاحظة الأداء والتقييم
            </label>
            <textarea
              value={dailyNote}
              onChange={(e) => setDailyNote(e.target.value)}
              rows={4}
              required
              placeholder="اكتب تقييم الأداء، الالتزام، وتحقيق الأهداف..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <button
            type="submit"
            disabled={saving || employees.length === 0}
            className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-sm transition"
          >
            {saving ? "جاري الحفظ..." : "حفظ التقييم"}
          </button>
        </form>
      )}
    </main>
  );
}

export default function NewHrEvaluationPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-2xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <NewHrEvaluationContent />
    </Suspense>
  );
}
