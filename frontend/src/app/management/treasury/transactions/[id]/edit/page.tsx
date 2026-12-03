"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FormEvent, Suspense, useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { API_URL, clearStoredAuth, getStoredEmployee, getStoredToken } from "@/lib/api";

function EditTreasuryTransactionContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [accountName, setAccountName] = useState("");
  const [currency, setCurrency] = useState("EGP");
  const [txType, setTxType] = useState("in");
  const [category, setCategory] = useState("deposit");
  const [amount, setAmount] = useState("0");
  const [txDate, setTxDate] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (!["gm", "hr"].includes(user.roleKey)) {
      router.replace("/workspace");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/treasury/transactions/${params.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error("تعذر تحميل الحركة");
      const tx = await res.json();
      setAccountName(tx.accountName || "");
      setCurrency(tx.currency || "EGP");
      setTxType(tx.txType || "in");
      setCategory(tx.category || "deposit");
      setAmount(String(tx.amount ?? 0));
      setTxDate(tx.txDate || "");
      setDescription(tx.description || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [params.id, router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/treasury/transactions/${params.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          category,
          amount: Number(amount),
          txDate,
          description,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.message || "تعذر تعديل الحركة");
      }
      router.push("/management/treasury");
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر الحفظ");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="max-w-2xl mx-auto px-4 py-8">
        <LoadingSkeleton rows={4} />
      </main>
    );
  }

  return (
    <main className="max-w-2xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-black">تعديل حركة خزينة #{params.id}</h1>
        <Link href="/management/treasury" className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold">
          ← العودة للخزينة
        </Link>
      </div>

      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}

      <form onSubmit={handleSave} className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 text-xs flex justify-between">
          <span>الخزنة: <strong>{accountName}</strong> ({currency})</span>
          <span className={txType === "in" ? "text-emerald-600 font-bold" : "text-rose-600 font-bold"}>
            {txType === "in" ? "وارد (+)" : "منصرف (−)"}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold mb-1">التصنيف</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold"
            >
              <option value="deposit">إيداع</option>
              <option value="withdrawal">سحب</option>
              <option value="expense">مصروف تشغيلي</option>
              <option value="sales_payment">تحصيل مبيعات</option>
              <option value="employee_advance">صرف سلفة موظف</option>
              <option value="advance_repayment">سداد سلفة موظف</option>
              <option value="other">أخرى</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">المبلغ *</label>
            <input
              type="number"
              min={0.01}
              step="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-black"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">التاريخ</label>
            <input
              type="date"
              value={txDate}
              onChange={(e) => setTxDate(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold mb-1">البيان / الوصف</label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          />
        </div>

        <div className="flex justify-end gap-2">
          <Link href="/management/treasury" className="px-5 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold">
            إلغاء
          </Link>
          <button type="submit" disabled={saving} className="px-6 py-2.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-black">
            {saving ? "جاري الحفظ..." : "💾 حفظ التعديل وتحديث الرصيد"}
          </button>
        </div>
      </form>
    </main>
  );
}

export default function EditTreasuryTransactionPage() {
  return (
    <Suspense fallback={<main className="max-w-2xl mx-auto px-4 py-8"><LoadingSkeleton rows={4} /></main>}>
      <EditTreasuryTransactionContent />
    </Suspense>
  );
}
