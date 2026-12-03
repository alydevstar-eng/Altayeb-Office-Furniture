"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { SearchableSelect } from "@/components/SearchableSelect";
import { AnalyticsNav } from "@/components/AnalyticsNav";
import {
  API_URL,
  clearStoredAuth,
  type Customer,
  type Employee,
  getStoredToken,
} from "@/lib/api";

interface SalesRep {
  id: number;
  fullName: string;
  username: string;
  role: string;
}

export default function TransferCustomersPage() {
  const router = useRouter();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [reps, setReps] = useState<SalesRep[]>([]);
  const [filterText, setFilterText] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [targetSalesId, setTargetSalesId] = useState("");

  const [loading, setLoading] = useState(true);
  const [transferring, setTransferring] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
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

      const [custRes, repsRes] = await Promise.all([
        fetch(`${API_URL}/api/customers`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/customers/sales-reps`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (!custRes.ok || !repsRes.ok) {
        throw new Error("تعذر تحميل البيانات");
      }

      const custData: Customer[] = await custRes.json();
      const repsData: SalesRep[] = await repsRes.json();
      setCustomers(custData);
      setReps(repsData);
      if (custData[0] && !selectedCustomerId) {
        setSelectedCustomerId(String(custData[0].id));
      }
      if (repsData[0] && !targetSalesId) {
        setTargetSalesId(String(repsData[0].id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ في الاتصال");
    } finally {
      setLoading(false);
    }
  }, [router, selectedCustomerId, targetSalesId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleTransfer(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token || !selectedCustomerId || !targetSalesId) return;

    setTransferring(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(
        `${API_URL}/api/customers/${selectedCustomerId}/transfer`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ targetSalesId: Number(targetSalesId) }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "فشل نقل العميل");
      setSuccess(
        `تم نقل العميل "${data.fullName}" إلى ${data.assignedSalesName} (@${data.assignedSalesUsername}) وتم توثيق ذلك في الملاحظات.`
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل نقل العميل");
    } finally {
      setTransferring(false);
    }
  }

  const filteredCustomers = customers.filter((c) => {
    const t = filterText.trim().toLowerCase();
    if (!t) return true;
    return (
      c.fullName.toLowerCase().includes(t) ||
      c.phone.includes(t) ||
      c.assignedSalesName.toLowerCase().includes(t)
    );
  });

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
          نقل العملاء بين الموظفين
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          إعادة تعيين العملاء بين جميع الموظفين المؤهلين مع توثيق تلقائي في سجل الملاحظات
        </p>
      </div>

      <AnalyticsNav />
      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />
      <AlertBanner type="success" message={success} onDismiss={() => setSuccess(null)} />

      {loading ? (
        <div className="bg-white dark:bg-slate-900 p-10 rounded-2xl border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
          جاري التحميل...
        </div>
      ) : customers.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 p-10 rounded-2xl border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
          لا يوجد عملاء مسجلون لنقلهم حالياً.
        </div>
      ) : (
        <form
          onSubmit={handleTransfer}
          className="bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-5"
        >
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              تصفية سريعة للعملاء
            </label>
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="ابحث باسم العميل أو الهاتف أو الموظف الحالي..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                اختر العميل
              </label>
              <SearchableSelect
                value={selectedCustomerId}
                onChange={setSelectedCustomerId}
                placeholder="— اختر العميل —"
                searchPlaceholder="🔍 ابحث باسم العميل أو الهاتف..."
                options={filteredCustomers.map((c) => ({
                  value: String(c.id),
                  label: `${c.fullName} (${c.phone})`,
                  sublabel: `الحالي: ${c.assignedSalesName}`,
                }))}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                نقل إلى الموظف
              </label>
              <SearchableSelect
                value={targetSalesId}
                onChange={setTargetSalesId}
                placeholder="— اختر الموظف —"
                searchPlaceholder="🔍 ابحث باسم الموظف..."
                options={reps.map((r) => ({
                  value: String(r.id),
                  label: `${r.fullName} — ${r.role}`,
                  sublabel: `@${r.username}`,
                }))}
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={transferring || filteredCustomers.length === 0}
              className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition disabled:opacity-50"
            >
              {transferring ? "جاري النقل..." : "تنفيذ نقل العميل"}
            </button>
          </div>
        </form>
      )}
    </main>
  );
}
