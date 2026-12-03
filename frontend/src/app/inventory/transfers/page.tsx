"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { EmptyState } from "@/components/EmptyState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { TransferStatusBadge } from "@/components/StatusBadge";
import { API_URL, clearStoredAuth, getStoredEmployee, getStoredToken } from "@/lib/api";

interface StockTransfer {
  id: number;
  transferNumber: string;
  fromWarehouseId: number;
  fromWarehouseName: string;
  toWarehouseId: number;
  toWarehouseName: string;
  status: string;
  dispatchedByName: string | null;
  dispatchedAt: string;
  receivedByName: string | null;
  receivedAt: string | null;
  notes: string | null;
  items: {
    id: number;
    productId: number;
    itemTitle: string;
    quantity: number;
  }[];
}

export default function StockTransfersPage() {
  const router = useRouter();
  const [transfers, setTransfers] = useState<StockTransfer[]>([]);
  const [warehouses, setWarehouses] = useState<{ id: number; name: string }[]>([]);
  const [products, setProducts] = useState<{ id: number; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [prodId, setProdId] = useState("");
  const [qty, setQty] = useState("1");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (!["gm", "production", "sales_manager"].includes(user.roleKey)) {
      router.replace("/workspace");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [tRes, wRes, pRes] = await Promise.all([
        fetch(`${API_URL}/api/inventory/transfers`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/inventory/warehouses`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/products`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (tRes.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (tRes.ok) setTransfers(await tRes.json());
      if (wRes.ok) setWarehouses(await wRes.json());
      if (pRes.ok) setProducts(await pRes.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreateTransfer(e: React.FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    const prod = products.find((p) => p.id === Number(prodId));
    if (!prod) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/inventory/transfers`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fromWarehouseId: Number(fromId),
          toWarehouseId: Number(toId),
          notes,
          items: [
            {
              productId: prod.id,
              itemTitle: prod.name,
              quantity: Number(qty),
            },
          ],
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || "تعذر إنشاء التحويل");
      setShowModal(false);
      setNotes("");
      setSuccessMsg(`تم إصدار إذن الصرف ${body.transferNumber} وإرسال إشعار للمخزن المستلم`);
      window.dispatchEvent(new Event("altayeb-notifications-refresh"));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل التحويل");
    } finally {
      setSaving(false);
    }
  }

  async function handleReceive(id: number) {
    const token = getStoredToken();
    if (!token) return;
    const res = await fetch(`${API_URL}/api/inventory/transfers/${id}/receive`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setSuccessMsg("تم تأكيد إذن الاستلام وإضافة الأرصدة للمخزن");
      window.dispatchEvent(new Event("altayeb-notifications-refresh"));
      await load();
    }
  }

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-cyan-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
            <span>🚚</span>
            <span>التحويل بين المخازن</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            أذون الصرف والاستلام بين المخازن
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            نقل الأرصدة بين المخازن بإذن صرف وإذن استلام مع تسجيل حركة المخزن وإشعار المستلم تلقائياً.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-black shadow-md"
          >
            ➕ إذن صرف وتحويل جديد
          </button>
          <Link
            href="/inventory"
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/15"
          >
            ← المخازن
          </Link>
        </div>
      </section>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />
      <AlertBanner type="success" message={successMsg} onDismiss={() => setSuccessMsg(null)} />

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : transfers.length === 0 ? (
        <EmptyState
          icon="🚚"
          title="لا توجد تحويلات مخزنية"
          description="لم يتم تسجيل أي تحويل بين المخازن بعد"
          actions={[{ label: "تحويل جديد", href: "/inventory/transfers/new", primary: true, icon: "➕" }]}
        />
      ) : (
        <div className="space-y-3">
          {transfers.map((tr) => (
            <div
              key={tr.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-black text-sm">{tr.transferNumber}</span>
                  <TransferStatusBadge status={tr.status} />
                </div>
                <div className="text-xs sm:text-sm font-bold">
                  من: <span className="text-rose-600">{tr.fromWarehouseName}</span> ← إلى:{" "}
                  <span className="text-emerald-600">{tr.toWarehouseName}</span>
                </div>
                <div className="text-xs text-slate-500">
                  الأصناف:{" "}
                  {tr.items.map((it) => `${it.itemTitle} (×${it.quantity})`).join("، ")}
                </div>
                <div className="text-[11px] text-slate-400">
                  صرف بواسطة: {tr.dispatchedByName || "—"} •{" "}
                  {new Date(tr.dispatchedAt).toLocaleString("ar-EG")}
                  {tr.receivedAt && ` • استُلم بواسطة: ${tr.receivedByName || "—"}`}
                </div>
              </div>

              {tr.status !== "received" && (
                <button
                  type="button"
                  onClick={() => handleReceive(tr.id)}
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shrink-0"
                >
                  ✓ تأكيد إذن الاستلام
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateTransfer}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-lg font-black">🚚 إصدار إذن صرف وتحويل</h3>
            <select
              required
              value={fromId}
              onChange={(e) => setFromId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
            >
              <option value="">من المخزن (الصرف) *</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <select
              required
              value={toId}
              onChange={(e) => setToId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
            >
              <option value="">إلى المخزن (الاستلام) *</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <select
              required
              value={prodId}
              onChange={(e) => setProdId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
            >
              <option value="">اختر المنتج *</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              required
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              placeholder="الكمية"
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
            />
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ملاحظات اختيارية"
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-black disabled:opacity-50"
              >
                {saving ? "جاري الصرف..." : "✓ إصدار إذن الصرف"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
