"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { PrintHeader } from "@/components/PrintHeader";
import { API_URL, clearStoredAuth, getStoredEmployee, getStoredToken } from "@/lib/api";
import { exportToExcelCsv } from "@/lib/export";

interface TreasuryAccount {
  id: number;
  name: string;
  accountType: string;
  currency: "EGP" | "USD";
  balance: number;
  notes: string | null;
}

interface TreasuryTransaction {
  id: number;
  accountId: number;
  accountName: string;
  currency: "EGP" | "USD";
  txType: "in" | "out";
  category: string;
  amount: number;
  balanceAfter: number;
  txDate: string;
  employeeName: string | null;
  invoiceNumber: string | null;
  description: string | null;
  createdByName: string | null;
}

const CATEGORY_LABELS: Record<string, string> = {
  deposit: "إيداع",
  withdrawal: "سحب",
  expense: "مصروف تشغيلي",
  sales_payment: "تحصيل مبيعات",
  employee_advance: "صرف سلفة موظف",
  advance_repayment: "سداد سلفة موظف",
  transfer: "تحويل بين الخزن",
  other: "أخرى",
};

export default function TreasuryPage() {
  const router = useRouter();
  const [accounts, setAccounts] = useState<TreasuryAccount[]>([]);
  const [transactions, setTransactions] = useState<TreasuryTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Filters
  const [accountFilter, setAccountFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [search, setSearch] = useState("");

  // Transaction Modal
  const [showTxModal, setShowTxModal] = useState(false);
  const [txAccountId, setTxAccountId] = useState("");
  const [txType, setTxType] = useState<"in" | "out" | "transfer">("in");
  const [targetAccountId, setTargetAccountId] = useState("");
  const [txCategory, setTxCategory] = useState("deposit");
  const [txAmount, setTxAmount] = useState("");
  const [txDate, setTxDate] = useState("");
  const [txDesc, setTxDesc] = useState("");
  const [savingTx, setSavingTx] = useState(false);

  // New Account Modal
  const [showAccModal, setShowAccModal] = useState(false);
  const [accName, setAccName] = useState("");
  const [accCurrency, setAccCurrency] = useState<"EGP" | "USD">("EGP");
  const [accInit, setAccInit] = useState("0");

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
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (accountFilter) qs.set("accountId", accountFilter);
      if (typeFilter) qs.set("txType", typeFilter);
      if (search.trim()) qs.set("q", search.trim());

      const [aRes, tRes] = await Promise.all([
        fetch(`${API_URL}/api/treasury/accounts`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/treasury/transactions?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (aRes.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (aRes.ok) {
        const accs: TreasuryAccount[] = await aRes.json();
        setAccounts(accs);
        if (!txAccountId && accs.length > 0) setTxAccountId(String(accs[0].id));
      }
      if (tRes.ok) setTransactions(await tRes.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [router, accountFilter, typeFilter, search, txAccountId]);

  useEffect(() => {
    setTxDate(new Date().toISOString().slice(0, 10));
    void load();
  }, [load]);

  async function handleRecordTx(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    setSavingTx(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`${API_URL}/api/treasury/transactions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          accountId: Number(txAccountId),
          txType,
          targetAccountId: txType === "transfer" ? Number(targetAccountId) : null,
          category: txCategory,
          amount: Number(txAmount),
          txDate,
          description: txDesc,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || "تعذر تسجيل الحركة");
      setShowTxModal(false);
      setTxAmount("");
      setTxDesc("");
      setSuccess("تم تسجيل حركة الخزنة وتحديث الرصيد بنجاح");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر الحفظ");
    } finally {
      setSavingTx(false);
    }
  }

  async function handleCreateAcc(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    try {
      const res = await fetch(`${API_URL}/api/treasury/accounts`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: accName,
          currency: accCurrency,
          initialBalance: Number(accInit || 0),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || "تعذر إنشاء الخزنة");
      setShowAccModal(false);
      setAccName("");
      setAccInit("0");
      setSuccess("تم إنشاء الخزنة الجديدة بنجاح");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ");
    }
  }

  async function handleDeleteAccount(acc: TreasuryAccount) {
    if (!confirm(`هل تريد حذف الخزنة "${acc.name}"؟`)) return;
    const token = getStoredToken();
    if (!token) return;
    setError(null);
    setSuccess(null);
    const res = await fetch(`${API_URL}/api/treasury/accounts/${acc.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(d.message || "تعذر حذف الخزنة");
      return;
    }
    setSuccess(`تم حذف الخزنة "${acc.name}"`);
    await load();
  }

  async function handleDeleteTransaction(t: TreasuryTransaction) {
    if (!confirm(`هل تريد حذف الحركة #${t.id} بقيمة ${t.amount} ${t.currency}؟ سيتم عكس أثرها على رصيد الخزنة.`)) return;
    const token = getStoredToken();
    if (!token) return;
    setError(null);
    setSuccess(null);
    const res = await fetch(`${API_URL}/api/treasury/transactions/${t.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(d.message || "تعذر حذف الحركة");
      return;
    }
    setSuccess(`تم حذف الحركة #${t.id} وعكس أثرها على الرصيد`);
    await load();
  }

  const totalEgp = useMemo(
    () => accounts.filter((a) => a.currency === "EGP").reduce((s, a) => s + a.balance, 0),
    [accounts],
  );
  const totalUsd = useMemo(
    () => accounts.filter((a) => a.currency === "USD").reduce((s, a) => s + a.balance, 0),
    [accounts],
  );

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <PrintHeader title="كشف حركة وأرصدة الخزينة" subtitle="تقرير رسمي بالحركات المالية" />

      <section className="no-print relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
            <span>🏦</span>
            <span>نظام الخزنة والإدارة المالية</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">الخزينة والحركات النقدية</h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
            متابعة أرصدة الخزن بالجنيه والدولار، تسجيل الإيداعات والمصروفات والتحويلات، والربط التلقائي مع سلفيات الموظفين.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/management/treasury/new"
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black"
          >
            ➕ إضافة حركة (صفحة مستقلة)
          </Link>
          <Link
            href="/management/treasury/new?mode=advance"
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black"
          >
            💸 صرف سلفة لموظف
          </Link>
          <button
            type="button"
            onClick={() => setShowAccModal(true)}
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/15"
          >
            🏦 خزنة جديدة
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
          >
            🖨️ طباعة كشف الخزنة
          </button>
        </div>
      </section>

      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {success && <AlertBanner type="success" message={success} onDismiss={() => setSuccess(null)} />}

      {/* Accounts Balances */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-5 shadow-sm">
          <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300">إجمالي السيولة (جنيه)</div>
          <div className="text-2xl font-black text-emerald-700 dark:text-emerald-400 mt-1">
            {totalEgp.toLocaleString("en-US")} ج.م
          </div>
        </div>
        <div className="rounded-2xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900 p-5 shadow-sm">
          <div className="text-xs font-bold text-sky-700 dark:text-sky-300">إجمالي السيولة (دولار)</div>
          <div className="text-2xl font-black text-sky-700 dark:text-sky-400 mt-1" dir="ltr">
            ${totalUsd.toLocaleString("en-US")}
          </div>
        </div>
        {accounts.map((acc) => (
          <div key={acc.id} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm flex flex-col justify-between gap-3">
            <div>
              <div className="text-xs text-slate-500">{acc.name}</div>
              <div className="text-xl font-black mt-1">
                {acc.balance.toLocaleString("en-US")} {acc.currency === "USD" ? "$" : "ج.م"}
              </div>
            </div>
            <div className="no-print flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
              <Link
                href={`/management/treasury/accounts/${acc.id}/edit`}
                className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold hover:bg-amber-500/25"
              >
                ✏️ تعديل
              </Link>
              <button
                type="button"
                onClick={() => void handleDeleteAccount(acc)}
                className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 font-bold hover:bg-rose-100"
              >
                🗑️ حذف
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="">كل الخزن</option>
            {accounts.map((a) => (
              <option key={a.id} value={String(a.id)}>
                {a.name}
              </option>
            ))}
          </select>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="">كل الحركات</option>
            <option value="in">وارد / إيداع (+)</option>
            <option value="out">منصرف / سحب (−)</option>
          </select>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بالوصف أو الموظف..."
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs w-56"
          />
        </div>
        <button
          type="button"
          onClick={() =>
            exportToExcelCsv(
              "treasury-ledger",
              ["التاريخ", "الخزنة", "النوع", "التصنيف", "المبلغ", "الرصيد بعد", "الوصف", "بواسطة"],
              transactions.map((t) => [
                t.txDate,
                t.accountName,
                t.txType === "in" ? "وارد" : "منصرف",
                CATEGORY_LABELS[t.category] || t.category,
                t.amount,
                t.balanceAfter,
                t.description || "",
                t.createdByName || "",
              ]),
            )
          }
          className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold"
        >
          📥 تصدير Excel
        </button>
      </div>

      {/* Ledger Table */}
      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
          <table className="w-full text-xs text-right">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="p-3">التاريخ</th>
                <th className="p-3">الخزنة</th>
                <th className="p-3">النوع / التصنيف</th>
                <th className="p-3">المبلغ</th>
                <th className="p-3">الرصيد بعد الحركة</th>
                <th className="p-3">البيان / الموظف</th>
                <th className="p-3">المسؤول</th>
                <th className="no-print p-3">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {transactions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-400">
                    لا توجد حركات مسجلة
                  </td>
                </tr>
              ) : (
                transactions.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="p-3 font-mono">{t.txDate}</td>
                    <td className="p-3 font-bold">{t.accountName}</td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          t.txType === "in"
                            ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                            : "bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                        }`}
                      >
                        {t.txType === "in" ? "➕ وارد" : "➖ منصرف"} • {CATEGORY_LABELS[t.category] || t.category}
                      </span>
                    </td>
                    <td className={`p-3 font-black ${t.txType === "in" ? "text-emerald-600" : "text-rose-600"}`}>
                      {t.txType === "in" ? "+" : "−"} {t.amount.toLocaleString("en-US")} {t.currency === "USD" ? "$" : "ج.م"}
                    </td>
                    <td className="p-3 font-bold">
                      {t.balanceAfter.toLocaleString("en-US")} {t.currency === "USD" ? "$" : "ج.م"}
                    </td>
                    <td className="p-3">
                      <div>{t.description || "—"}</div>
                      {t.employeeName && <div className="text-[11px] text-amber-600 font-bold">الموظف: {t.employeeName}</div>}
                    </td>
                    <td className="p-3 text-slate-500">{t.createdByName || "—"}</td>
                    <td className="no-print p-3">
                      <div className="flex items-center gap-1.5">
                        <Link
                          href={`/management/treasury/transactions/${t.id}/edit`}
                          className="px-2 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold"
                        >
                          ✏️
                        </Link>
                        <button
                          type="button"
                          onClick={() => void handleDeleteTransaction(t)}
                          className="px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 font-bold"
                        >
                          🗑️
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Record Transaction Modal */}
      {showTxModal && (
        <div className="no-print fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleRecordTx}
            className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl"
          >
            <h2 className="text-lg font-black">تسجيل حركة خزينة جديدة</h2>
            <div className="grid grid-cols-3 gap-2">
              {[
                { k: "in", l: "➕ إيداع" },
                { k: "out", l: "➖ صرف" },
                { k: "transfer", l: "🔄 تحويل" },
              ].map((x) => (
                <button
                  key={x.k}
                  type="button"
                  onClick={() => {
                    setTxType(x.k as "in" | "out" | "transfer");
                    setTxCategory(x.k === "in" ? "deposit" : x.k === "out" ? "expense" : "transfer");
                  }}
                  className={`py-2 rounded-xl text-xs font-bold border ${
                    txType === x.k
                      ? "bg-amber-500 text-slate-950 border-amber-500"
                      : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                  }`}
                >
                  {x.l}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1">الخزنة</label>
                <select
                  value={txAccountId}
                  onChange={(e) => setTxAccountId(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={String(a.id)}>
                      {a.name} ({a.balance.toLocaleString("en-US")})
                    </option>
                  ))}
                </select>
              </div>
              {txType === "transfer" ? (
                <div>
                  <label className="block text-xs font-bold mb-1">إلى الخزنة</label>
                  <select
                    value={targetAccountId}
                    onChange={(e) => setTargetAccountId(e.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold"
                  >
                    <option value="">اختر خزنة...</option>
                    {accounts
                      .filter((a) => String(a.id) !== txAccountId)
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
                    value={txCategory}
                    onChange={(e) => setTxCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1">المبلغ *</label>
                <input
                  type="number"
                  min={0.01}
                  step="0.01"
                  required
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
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
              <input
                type="text"
                value={txDesc}
                onChange={(e) => setTxDesc(e.target.value)}
                placeholder="تفاصيل الحركة..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowTxModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingTx}
                className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black"
              >
                {savingTx ? "جاري الحفظ..." : "حفظ الحركة"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* New Account Modal */}
      {showAccModal && (
        <div className="no-print fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateAcc}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl"
          >
            <h2 className="text-lg font-black">إنشاء خزنة / حساب جديد</h2>
            <div>
              <label className="block text-xs font-bold mb-1">اسم الخزنة *</label>
              <input
                type="text"
                required
                value={accName}
                onChange={(e) => setAccName(e.target.value)}
                placeholder="مثال: خزنة المعرض / حساب البنك"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1">العملة</label>
                <select
                  value={accCurrency}
                  onChange={(e) => setAccCurrency(e.target.value as "EGP" | "USD")}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold"
                >
                  <option value="EGP">جنيه مصري (EGP)</option>
                  <option value="USD">دولار أمريكي (USD)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">الرصيد الافتتاحي</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={accInit}
                  onChange={(e) => setAccInit(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAccModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
              >
                إلغاء
              </button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-black">
                إنشاء
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
