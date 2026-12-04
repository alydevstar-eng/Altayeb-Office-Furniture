"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { API_URL, clearStoredAuth, type Employee, getStoredToken } from "@/lib/api";
import {
  ALL_PERMISSION_KEYS,
  PERMISSION_GROUPS,
  type PermissionKey,
} from "@/lib/rolePermissions";

export default function NewRolePage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [label, setLabel] = useState("");
  const [roleKey, setRoleKey] = useState("");
  const [guideSalaryMin, setGuideSalaryMin] = useState("");
  const [guideSalaryMax, setGuideSalaryMax] = useState("");
  const [perms, setPerms] = useState<Record<PermissionKey, boolean>>(() => {
    const init = {} as Record<PermissionKey, boolean>;
    for (const k of ALL_PERMISSION_KEYS) init[k] = false;
    return init;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    fetch(`${API_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (res.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return;
        }
        const me: Employee = await res.json();
        if (me.roleKey !== "gm") {
          router.replace("/workspace");
          return;
        }
        setReady(true);
      })
      .catch(() => setError("تعذر التحقق من الصلاحيات"));
  }, [router]);

  function togglePerm(key: PermissionKey) {
    setPerms((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function setGroupAll(keys: PermissionKey[], value: boolean) {
    setPerms((prev) => {
      const next = { ...prev };
      for (const k of keys) next[k] = value;
      return next;
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token || !label.trim()) return;
    const min = guideSalaryMin.trim() === "" ? null : Number(guideSalaryMin);
    const max = guideSalaryMax.trim() === "" ? null : Number(guideSalaryMax);
    if (min !== null && max !== null && min > max) {
      setError("الحد الأدنى للراتب الإرشادي يجب أن يكون أقل من أو يساوي الحد الأعلى");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/org/roles`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          label: label.trim(),
          roleKey: roleKey.trim() || undefined,
          guideSalaryMin: min,
          guideSalaryMax: max,
          ...perms,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || "تعذر إنشاء الرتبة الوظيفية");
      router.push(`/hr/roles/${d.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setSaving(false);
    }
  }

  if (!ready) {
    return (
      <main className="max-w-5xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
        جاري التحقق من الصلاحيات...
      </main>
    );
  }

  const activeCount = ALL_PERMISSION_KEYS.filter((k) => perms[k]).length;

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-purple-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30">
            🛡️ إدارة الرتب والصلاحيات
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">إضافة رتبة وظيفية جديدة</h1>
          <p className="text-xs sm:text-sm text-slate-300">
            حدّد اسم الرتبة الوظيفية واختر صلاحياتها التفصيلية بدقة.
          </p>
        </div>
        <Link
          href="/hr/roles"
          className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/15 shrink-0"
        >
          ← العودة للرتب
        </Link>
      </section>

      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}

      <form onSubmit={handleSubmit} className="space-y-6">
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-xs">
          <h2 className="text-sm font-black text-slate-900 dark:text-white">
            البيانات الأساسية للرتبة
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold mb-1.5">
                اسم الرتبة (بالعربية) *
              </label>
              <input
                type="text"
                required
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="مثال: محاسب / مشرف تسليمات / مهندس تصميم"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1.5">
                كود الرتبة بالإنجليزية (اختياري)
              </label>
              <input
                type="text"
                value={roleKey}
                onChange={(e) => setRoleKey(e.target.value)}
                placeholder="مثال: accountant أو delivery_supervisor"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                💰 نطاق الراتب الإرشادي للرتبة
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                يُستخدم كمرجع عند تحديد رواتب الموظفين على هذه الرتبة. اتركه فارغًا إن لم يكن محددًا.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold mb-1.5">
                  الحد الأدنى للراتب (ج.م)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={guideSalaryMin}
                  onChange={(e) => setGuideSalaryMin(e.target.value)}
                  placeholder="مثال: 6000"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1.5">
                  الحد الأعلى للراتب (ج.م)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={guideSalaryMax}
                  onChange={(e) => setGuideSalaryMax(e.target.value)}
                  placeholder="مثال: 12000"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm font-bold"
                />
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-black text-slate-900 dark:text-white">
                مصفوفة الصلاحيات ({activeCount} / {ALL_PERMISSION_KEYS.length} مفعّلة)
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setGroupAll(ALL_PERMISSION_KEYS, true)}
                className="px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs font-bold"
              >
                ✓ تحديد الكل
              </button>
              <button
                type="button"
                onClick={() => setGroupAll(ALL_PERMISSION_KEYS, false)}
                className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold"
              >
                ✕ إلغاء الكل
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {PERMISSION_GROUPS.map((group) => {
              const keys = group.items.map((i) => i.key);
              const allOn = keys.every((k) => perms[k]);
              return (
                <div
                  key={group.title}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-black text-slate-900 dark:text-white">
                      {group.icon} {group.title}
                    </div>
                    <button
                      type="button"
                      onClick={() => setGroupAll(keys, !allOn)}
                      className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      {allOn ? "إلغاء المجموعة" : "تحديد المجموعة"}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {group.items.map((item) => (
                      <label
                        key={item.key}
                        className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition ${
                          perms[item.key]
                            ? "bg-purple-50/60 dark:bg-purple-950/30 border-purple-300 dark:border-purple-800"
                            : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={perms[item.key]}
                          onChange={() => togglePerm(item.key)}
                          className="mt-1"
                        />
                        <div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            {item.label}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {item.description}
                          </div>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <div className="flex justify-end gap-3">
          <Link
            href="/hr/roles"
            className="px-5 py-3 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs sm:text-sm font-bold"
          >
            إلغاء
          </Link>
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-black shadow-md disabled:opacity-60"
          >
            {saving ? "جاري الإنشاء..." : "✅ حفظ وإنشاء الرتبة"}
          </button>
        </div>
      </form>
    </main>
  );
}
