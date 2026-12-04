"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  getStoredToken,
  type JobRole,
} from "@/lib/api";
import {
  ALL_PERMISSION_KEYS,
  countActivePermissions,
  EXTENDED_PERMISSION_GROUPS,
  PERMISSION_GROUPS,
  type PermissionKey,
  ROLE_BADGES,
} from "@/lib/rolePermissions";

function RoleEditContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [role, setRole] = useState<JobRole | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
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
      if (me.roleKey !== "gm") {
        router.replace("/workspace");
        return;
      }

      const res = await fetch(`${API_URL}/api/org/roles/${params.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("تعذر تحميل الرتبة الوظيفية");
      const data = await res.json();
      setRole(data.role);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ في التحميل");
    } finally {
      setLoading(false);
    }
  }, [params.id, router]);

  useEffect(() => {
    void load();
  }, [load]);

  function setGroupPermissions(keys: PermissionKey[], value: boolean) {
    setRole((prev) => {
      if (!prev) return prev;
      const next = { ...prev };
      for (const k of keys) next[k] = value;
      return next;
    });
  }

  async function handleSave() {
    const token = getStoredToken();
    if (!token || !role) return;
    if (
      role.guideSalaryMin != null &&
      role.guideSalaryMax != null &&
      role.guideSalaryMin > role.guideSalaryMax
    ) {
      setError("الحد الأدنى للراتب الإرشادي يجب أن يكون أقل من أو يساوي الحد الأعلى");
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const payload: Record<string, unknown> = {
        label: role.label,
        guideSalaryMin: role.guideSalaryMin ?? null,
        guideSalaryMax: role.guideSalaryMax ?? null,
        permissions: role.permissions || {},
      };
      for (const k of ALL_PERMISSION_KEYS) {
        payload[k] = Boolean(role[k]);
      }

      const res = await fetch(`${API_URL}/api/org/roles/${role.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("فشل حفظ تعديلات الرتبة");
      setSuccess(`تم حفظ صلاحيات ومسمى "${role.label}" بنجاح`);
      router.push(`/hr/roles/${role.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل الحفظ");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
        <LoadingSkeleton rows={4} />
      </main>
    );
  }

  if (!role) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-16 space-y-4">
        <AlertBanner type="error" message={error || "الرتبة غير موجودة"} />
        <Link href="/hr/roles" className="text-sm font-bold text-amber-600">
          ← العودة للرتب الوظيفية
        </Link>
      </main>
    );
  }

  const badge = ROLE_BADGES[role.roleKey] || {
    icon: "🛡️",
    badgeClass:
      "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700",
  };

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold border ${badge.badgeClass}`}
            >
              <span>{badge.icon}</span>
              <span className="font-mono">{role.roleKey}</span>
            </span>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white">
              تعديل الرتبة: {role.label}
            </h1>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            الصلاحيات المفعّلة حالياً: {countActivePermissions(role)} من {ALL_PERMISSION_KEYS.length}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/hr/roles/${role.id}`}
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
          >
            ← معاينة الرتبة
          </Link>
          <button
            type="button"
            onClick={() => setGroupPermissions(ALL_PERMISSION_KEYS, true)}
            className="px-3.5 py-2 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold"
          >
            تفعيل الكل
          </button>
          <button
            type="button"
            onClick={() => setGroupPermissions(ALL_PERMISSION_KEYS, false)}
            className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold"
          >
            إلغاء الكل
          </button>
        </div>
      </div>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />
      <AlertBanner
        type="success"
        message={success}
        onDismiss={() => setSuccess(null)}
      />

      <section className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-5">
        <div>
          <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
            مسمى الرتبة الوظيفية *
          </label>
          <input
            type="text"
            value={role.label}
            onChange={(e) => setRole({ ...role, label: e.target.value })}
            className="w-full max-w-md px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm font-extrabold"
          />
        </div>

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div>
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              💰 نطاق الراتب الإرشادي للرتبة
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              مرجع لتحديد رواتب الموظفين على هذه الرتبة. اترك الحقلين فارغين إذا لم يكن هناك نطاق محدد.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                الحد الأدنى للراتب (ج.م)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={role.guideSalaryMin ?? ""}
                onChange={(e) =>
                  setRole({
                    ...role,
                    guideSalaryMin:
                      e.target.value === "" ? null : Number(e.target.value),
                  })
                }
                placeholder="مثال: 6000"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                الحد الأعلى للراتب (ج.م)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={role.guideSalaryMax ?? ""}
                onChange={(e) =>
                  setRole({
                    ...role,
                    guideSalaryMax:
                      e.target.value === "" ? null : Number(e.target.value),
                  })
                }
                placeholder="مثال: 12000"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm font-bold"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {PERMISSION_GROUPS.map((group) => {
          const groupKeys = group.items.map((i) => i.key);
          return (
            <div
              key={group.title}
              className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-3"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <span>{group.icon}</span>
                  <span>{group.title}</span>
                </h2>
                <div className="flex items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setGroupPermissions(groupKeys, true)}
                    className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-bold"
                  >
                    الكل
                  </button>
                  <button
                    type="button"
                    onClick={() => setGroupPermissions(groupKeys, false)}
                    className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold"
                  >
                    لا شيء
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {group.items.map((perm) => {
                  const checked = Boolean(role[perm.key]);
                  return (
                    <label
                      key={perm.key}
                      className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50/70 dark:bg-slate-950/50 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 cursor-pointer transition"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                          {perm.label}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {perm.description}
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={checked}
                        onClick={() =>
                          setRole((prev) =>
                            prev ? { ...prev, [perm.key]: !checked } : prev,
                          )
                        }
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                          checked
                            ? "bg-amber-500 justify-start"
                            : "bg-slate-300 dark:bg-slate-700 justify-end"
                        }`}
                      >
                        <span className="h-5 w-5 rounded-full bg-white shadow-xs" />
                      </button>
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}
      </section>

      {/* Extended Granular Permissions */}
      <section className="space-y-4">
        <h2 className="text-base font-black text-slate-900 dark:text-white">
          ⚡ الصلاحيات التفصيلية المتقدمة (المالية، التسليمات، الطباعة)
        </h2>
        {EXTENDED_PERMISSION_GROUPS.map((group) => {
          const extMap = role.permissions || {};
          const keys = group.items.map((i) => i.key);
          return (
            <div
              key={group.title}
              className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <h3 className="text-sm font-black flex items-center gap-2">
                  <span>{group.icon}</span>
                  <span>{group.title}</span>
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setRole((prev) => {
                        if (!prev) return prev;
                        const next = { ...(prev.permissions || {}) };
                        for (const k of keys) next[k] = true;
                        return { ...prev, permissions: next };
                      })
                    }
                    className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold"
                  >
                    تحديد الكل
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setRole((prev) => {
                        if (!prev) return prev;
                        const next = { ...(prev.permissions || {}) };
                        for (const k of keys) next[k] = false;
                        return { ...prev, permissions: next };
                      })
                    }
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-bold"
                  >
                    إلغاء الكل
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {group.items.map((perm) => {
                  const checked = Boolean(extMap[perm.key]);
                  return (
                    <label
                      key={perm.key}
                      className={`p-3.5 rounded-xl border transition cursor-pointer flex items-start justify-between gap-3 ${
                        checked
                          ? "bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-300 dark:border-emerald-800"
                          : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                      }`}
                    >
                      <div className="space-y-0.5">
                        <div className="text-xs font-extrabold">{perm.label}</div>
                        <div className="text-[11px] text-slate-500">{perm.description}</div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={checked}
                        onClick={() =>
                          setRole((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  permissions: { ...(prev.permissions || {}), [perm.key]: !checked },
                                }
                              : prev,
                          )
                        }
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                          checked ? "bg-emerald-500 justify-start" : "bg-slate-300 dark:bg-slate-700 justify-end"
                        }`}
                      >
                        <span className="h-5 w-5 rounded-full bg-white shadow-xs" />
                      </button>
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="px-8 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-sm shadow-md transition"
        >
          {saving ? "جاري الحفظ..." : "حفظ التعديلات"}
        </button>
        <Link
          href={`/hr/roles/${role.id}`}
          className="px-6 py-3 rounded-2xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold text-sm"
        >
          إلغاء
        </Link>
      </div>
    </main>
  );
}

export default function RoleEditPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-6xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <RoleEditContent />
    </Suspense>
  );
}
