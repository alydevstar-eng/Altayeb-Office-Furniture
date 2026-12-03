"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { API_URL, clearStoredAuth, getStoredEmployee, getStoredToken } from "@/lib/api";

interface TreasuryAccount {
  id: number;
  name: string;
  currency: "EGP" | "USD";
  balance: number;
}

interface EmployeeOption {
  id: number;
  fullName: string;
  department: string;
}

function NewTreasuryEntryContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialMode = searchParams.get("mode") === "advance" ? "advance" : "in";
  const initialEmpId = searchParams.get("employeeId") || "";

  const [mode, setMode] = useState<"in" | "out" | "transfer" | "advance">(initialMode);
  const [accounts, setAccounts] = useState<TreasuryAccount[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [accountId, setAccountId] = useState("");
  const [targetAccountId, setTargetAccountId] = useState("");
  const [employeeId, setEmployeeId] = useState(initialEmpId);
  const [category, setCategory] = useState("deposit");
  const [amount, setAmount] = useState("");
  const [txDate, setTxDate] = useState("");
  const [dueDate, setDueDate] = useState("");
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
      const [aRes, eRes] = await Promise.all([
        fetch(`${API_URL}/api/treasury/accounts`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_URL}/api/employees`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (aRes.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (aRes.ok) {
        const accs: TreasuryAccount[] = await aRes.json();
        setAccounts(accs);
        if (accs.length > 0) setAccountId(String(accs[0].id));
      }
      if (eRes.ok) setEmployees(await eRes.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    setTxDate(new Date().toISOString().slice(0, 10));
    void load();
  }, [load]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    setSaving(true);
    setError(null);
    try {
      if (mode === "advance") {
        const res = await fetch(`${API_URL}/api/treasury/advances`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            employeeId: Number(employeeId),
            treasuryAccountId: Number(accountId),
            amount: Number(amount),
            advanceDate: txDate,
            dueDate: dueDate || null,
            reason: description,
          }),
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.message || "تعذر صرف السلفة");
      } else {
        const res = await fetch(`${API_URL}/api/treasury/transactions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            accountId: Number(accountId),
            txType: mode,
            targetAccountId: mode === "transfer" ? Number(targetAccountId) : null,
            category: mode === "transfer" ? "transfer" : category,
            amount: Number(amount),
            txDate,
            description,
          }),
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.message || "تعذر تسجيل الحركة");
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
      <main className="max-w-3xl mx-auto px-4 py-8">
        <LoadingSkeleton rows={5} />
      </main>
    );
  }

  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black">إضافة حركة خزينة أو صرف سلفة</h1>
          <p className="text-xs text-slate-500 mt-1">
            تسجيل إيداع، مصروف، تحويل بين الخزن، أو صرف سلفة مباشرة لموظف معين
          </p>
        </div>
        <Link href="/management/treasury" className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold">
          ← العودة للخزينة
        </Link>
      </div>

      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}

      <form onSubmit={handleSubmit} className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-5">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            { k: "in", l: "➕ إيداع" },
            { k: "out", l: "➖ صرف / مصروف" },
            { k: "transfer", l: "🔄 تحويل" },
            { k: "advance", l: "💸 سلفة لموظف" },
          ].map((m) => (
            <button
              key={m.k}
              type="button"
              onClick={() => {
                setMode(m.k as typeof mode);
                if (m.k === "in") setCategory("deposit");
                if (m.k === "out") setCategory("expense");
              }}
              className={`py-2.5 rounded-xl text-xs font-bold border transition ${
                mode === m.k
                  ? "bg-amber-500 text-slate-950 border-amber-500"
                  : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
              }`}
            >
              {m.l}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold mb-1">الخزنة *</label>
            <select
              required
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-xs font-bold"
            >
              {accounts.map((a) => (
                <option key={a.id} value={String(a.id)}>
                  {a.name} (الرصيد: {a.balance.toLocaleString("en-US")} {a.currency})
                </option>
              ))}
            </select>
          </div>

          {mode === "advance" ? (
            <div>
              <label className="block text-xs font-bold mb-1">الموظف المستفيد *</label>
              <select
                required
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-xs font-bold"
              >
                <option value="">اختر الموظف...</option>
                {employees.map((e) => (
                  <option key={e.id} value={String(e.id)}>
                    {e.fullName} ({e.department})
                  </option>
                ))}
              </select>
            </div>
          ) : mode === "transfer" ? (
            <div>
              <label className="block text-xs font-bold mb-1">إلى الخزنة *</label>
              <select
                required
                value={targetAccountId}
                onChange={(e) => setTargetAccountId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-xs font-bold"
              >
                <option value="">اختر الخزنة المستلمة...</option>
                {accounts
                  .filter((a) => String(a.id) !== accountId)
                  .map((a) => (
                    <option key={a.id} value={String(a.id)}>
                      {a.name}
                    </option>
                  ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-bold mb-1">التصنيف</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-xs font-bold"
              >
                <option value="deposit">إيداع</option>
                <option value="sales_payment">تحصيل مبيعات</option>
                <option value="expense">مصروف تشغيلي</option>
                <option value="withdrawal">سحب</option>
                <option value="other">أخرى</option>
              </select>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold mb-1">المبلغ *</label>
            <input
              type="number"
              min={0.01}
              step="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm font-black"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">التاريخ</label>
            <input
              type="date"
              value={txDate}
              onChange={(e) => setTxDate(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-xs"
            />
          </div>
          {mode === "advance" && (
            <div>
              <label className="block text-xs font-bold mb-1">موعد الاستحقاق (اختياري)</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-xs"
              />
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-bold mb-1">
            {mode === "advance" ? "سبب السلفة / ملاحظات" : "البيان / الوصف"}
          </label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="أدخل تفاصيل العملية..."
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          />
        </div>

        <div className="flex justify-end gap-2">
          <Link href="/management/treasury" className="px-5 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold">
            إلغاء
          </Link>
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black"
          >
            {saving ? "جاري التنفيذ..." : mode === "advance" ? "💸 صرف السلفة وخصمها من الخزنة" : "💾 حفظ الحركة"}
          </button>
        </div>
      </form>
    </main>
  );
}

export default function NewTreasuryEntryPage() {
  return (
    <Suspense fallback={<main className="max-w-3xl mx-auto px-4 py-8"><LoadingSkeleton rows={5} /></main>}>
      <NewTreasuryEntryContent />
    </Suspense>
  );
}
