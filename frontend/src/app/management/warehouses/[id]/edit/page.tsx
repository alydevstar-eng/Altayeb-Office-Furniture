"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { type FormEvent, Suspense, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { API_URL, getStoredEmployee, getStoredToken } from "@/lib/api";

function EditWarehouseContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [managerName, setManagerName] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (user.roleKey !== "gm") {
      router.replace("/workspace");
      return;
    }

    fetch(`${API_URL}/api/inventory/warehouses/${params.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => {
        if (!r.ok) throw new Error("تعذر تحميل بيانات المخزن");
        return r.json();
      })
      .then((data) => {
        const w = data.warehouse;
        setName(w.name || "");
        setAddress(w.address || "");
        setPhone(w.phone || "");
        setManagerName(w.managerName || "");
        setNotes(w.notes || "");
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : "خطأ غير متوقع"),
      )
      .finally(() => setLoading(false));
  }, [params.id, router]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/inventory/warehouses/${params.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name, address, phone, managerName, notes }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "فشل تحديث المخزن");
      router.push("/management/warehouses");
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل التحديث");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="max-w-2xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
        جاري التحميل...
      </main>
    );
  }

  return (
    <main className="max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 mb-1">
            الإدارة العليا — للمدير العام فقط (GM)
          </span>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            تعديل بيانات المخزن
          </h1>
        </div>
        <Link
          href="/management/warehouses"
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
        >
          ← إدارة المخازن
        </Link>
      </div>

      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}

      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4"
      >
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            اسم المخزن *
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            placeholder="اسم المخزن"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            العنوان
          </label>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="العنوان"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              الهاتف
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="الهاتف"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              مسؤول المخزن
            </label>
            <input
              type="text"
              value={managerName}
              onChange={(e) => setManagerName(e.target.value)}
              placeholder="مسؤول المخزن"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            ملاحظات
          </label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            placeholder="ملاحظات"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-sm transition"
        >
          {saving ? "جاري الحفظ..." : "حفظ التعديلات"}
        </button>
      </form>
    </main>
  );
}

export default function ManagementEditWarehousePage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-2xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <EditWarehouseContent />
    </Suspense>
  );
}
