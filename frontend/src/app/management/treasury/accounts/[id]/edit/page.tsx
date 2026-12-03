"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FormEvent, Suspense, useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { API_URL, clearStoredAuth, getStoredEmployee, getStoredToken } from "@/lib/api";

function EditTreasuryAccountContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [name, setName] = useState("");
  const [accountType, setAccountType] = useState("cashbox");
  const [notes, setNotes] = useState("");
  const [balance, setBalance] = useState(0);
  const [currency, setCurrency] = useState("EGP");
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
    if (user.roleKey !== "gm") {
      router.replace("/management/treasury");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/treasury/accounts/${params.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error("تعذر تحميل بيانات الخزنة");
      const acc = await res.json();
      setName(acc.name || "");
      setAccountType(acc.accountType || "cashbox");
      setNotes(acc.notes || "");
      setBalance(Number(acc.balance || 0));
      setCurrency(acc.currency || "EGP");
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
      const res = await fetch(`${API_URL}/api/treasury/accounts/${params.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name, accountType, notes }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.message || "تعذر تحديث الخزنة");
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
        <h1 className="text-2xl font-black">تعديل بيانات الخزنة</h1>
        <Link href="/management/treasury" className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold">
          ← العودة للخزينة
        </Link>
      </div>

      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}

      <form onSubmit={handleSave} className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 text-xs flex justify-between">
          <span>الرصيد الحالي:</span>
          <strong className="text-emerald-600">{balance.toLocaleString("en-US")} {currency}</strong>
        </div>

        <div>
          <label className="block text-xs font-bold mb-1">اسم الخزنة *</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-bold"
          />
        </div>

        <div>
          <label className="block text-xs font-bold mb-1">نوع الحساب</label>
          <select
            value={accountType}
            onChange={(e) => setAccountType(e.target.value)}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-xs font-bold"
          >
            <option value="cashbox">خزنة نقدية</option>
            <option value="bank">حساب بنكي</option>
            <option value="wallet">محفظة إلكترونية</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold mb-1">ملاحظات</label>
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs"
          />
        </div>

        <div className="flex justify-end gap-2">
          <Link href="/management/treasury" className="px-5 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold">
            إلغاء
          </Link>
          <button type="submit" disabled={saving} className="px-6 py-2.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-black">
            {saving ? "جاري الحفظ..." : "💾 حفظ التعديلات"}
          </button>
        </div>
      </form>
    </main>
  );
}

export default function EditTreasuryAccountPage() {
  return (
    <Suspense fallback={<main className="max-w-2xl mx-auto px-4 py-8"><LoadingSkeleton rows={4} /></main>}>
      <EditTreasuryAccountContent />
    </Suspense>
  );
}
