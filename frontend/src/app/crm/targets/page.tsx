"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { KpiCard, KpiGrid } from "@/components/KpiCard";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  getStoredEmployee,
  getStoredToken,
  type Showroom,
} from "@/lib/api";
import { exportToExcelCsv } from "@/lib/export";

interface TargetItem {
  id: number;
  targetMonth: string;
  scopeType: "employee" | "showroom";
  employeeId: number | null;
  employeeName: string | null;
  employeeCode: string | null;
  showroomId: number | null;
  showroomName: string | null;
  targetAmount: number;
  commissionRate: number;
  bonusRate: number;
  minRatingForBonus: number;
  notes: string | null;
  achievedSales: number;
  paidSales: number;
  invoicesCount: number;
  avgRating: number | null;
  feedbackCount: number;
  achievementPct: number;
  baseCommission: number;
  bonusCommission: number;
  ratingPenalty: number;
  totalCommission: number;
  bonusQualified: boolean;
}

export default function SalesTargetsPage() {
  const router = useRouter();
  const [me, setMe] = useState<Employee | null>(null);
  const [month, setMonth] = useState("");
  const [items, setItems] = useState<TargetItem[]>([]);
  const [summary, setSummary] = useState({
    totalTarget: 0,
    totalAchieved: 0,
    overallPct: 0,
    totalCommission: 0,
  });
  const [salesReps, setSalesReps] = useState<{ id: number; fullName: string }[]>([]);
  const [showrooms, setShowrooms] = useState<Showroom[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Modal state
  const [showForm, setShowForm] = useState(false);
  const [scopeType, setScopeType] = useState<"employee" | "showroom">("employee");
  const [employeeId, setEmployeeId] = useState("");
  const [showroomId, setShowroomId] = useState("");
  const [targetAmount, setTargetAmount] = useState("100000");
  const [commissionRate, setCommissionRate] = useState("2");
  const [bonusRate, setBonusRate] = useState("0.5");
  const [minRatingForBonus, setMinRatingForBonus] = useState("4");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const isManager = me?.roleKey === "gm" || me?.roleKey === "sales_manager";

  const load = useCallback(async () => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (!["sales", "sales_manager", "gm"].includes(user.roleKey)) {
      router.replace("/workspace");
      return;
    }
    setMe(user);
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/targets?month=${month}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error("تعذر تحميل الأهداف والعمولات");
      const data = await res.json();
      setItems(Array.isArray(data.items) ? data.items : []);
      if (data.summary) setSummary(data.summary);

      if (user.roleKey === "gm" || user.roleKey === "sales_manager") {
        const [repsRes, srRes] = await Promise.all([
          fetch(`${API_URL}/api/customers/sales-reps`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch(`${API_URL}/api/org/showrooms`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
        ]);
        if (repsRes.ok) setSalesReps(await repsRes.json());
        if (srRes.ok) setShowrooms(await srRes.json());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [month, router]);

  useEffect(() => {
    setMonth((prev) => prev || new Date().toISOString().slice(0, 7));
  }, []);

  useEffect(() => {
    if (!month) return;
    void load();
  }, [load, month]);

  async function handleSaveTarget(e: React.FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/targets`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          targetMonth: month,
          scopeType,
          employeeId: scopeType === "employee" ? Number(employeeId) : null,
          showroomId: scopeType === "showroom" ? Number(showroomId) : null,
          targetAmount: Number(targetAmount),
          commissionRate: Number(commissionRate),
          bonusRate: Number(bonusRate),
          minRatingForBonus: Number(minRatingForBonus),
          notes,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || "تعذر حفظ التارجت");
      setShowForm(false);
      setSuccessMsg("تم حفظ التارجت وحساب العمولات بنجاح");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حفظ التارجت");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: number) {
    const token = getStoredToken();
    if (!token) return;
    const res = await fetch(`${API_URL}/api/targets/${id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setSuccessMsg("تم حذف التارجت");
      await load();
    }
  }

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-amber-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
            <span>🎯</span>
            <span>أهداف المبيعات والعمولات الذكية</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            التارجت الشهري، نسب التحقيق، والعمولات المرتبطة بالجودة
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            حساب تلقائي لنسبة تحقيق التارجت والعمولة الأساسية وبونص التميز عند استيفاء التارجت وتقييمات العملاء.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="px-3.5 py-2.5 rounded-xl bg-white/10 text-white border border-white/20 text-xs sm:text-sm font-bold"
          />
          <button
            type="button"
            disabled={items.length === 0}
            onClick={() =>
              exportToExcelCsv(
                `sales-targets-${month}`,
                [
                  "الشهر",
                  "النطاق",
                  "الاسم",
                  "التارجت",
                  "المبيعات المحققة",
                  "نسبة التحقيق %",
                  "عدد الفواتير",
                  "تقييم العملاء",
                  "العمولة الأساسية",
                  "بونص التميز",
                  "خصم الجودة",
                  "صافي العمولة المستحقة",
                ],
                items.map((it) => [
                  it.targetMonth,
                  it.scopeType === "employee" ? "موظف" : "معرض",
                  it.scopeType === "employee"
                    ? it.employeeName || ""
                    : it.showroomName || "",
                  it.targetAmount,
                  it.achievedSales,
                  it.achievementPct,
                  it.invoicesCount,
                  it.avgRating ?? "لا يوجد",
                  it.baseCommission,
                  it.bonusCommission,
                  it.ratingPenalty,
                  it.totalCommission,
                ]),
              )
            }
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/15 transition disabled:opacity-40"
          >
            📥 تصدير Excel
          </button>
          {isManager && (
            <button
              type="button"
              onClick={() => setShowForm(true)}
              className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-black shadow-md transition"
            >
              ➕ تحديد تارجت شهري
            </button>
          )}
        </div>
      </section>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />
      <AlertBanner
        type="success"
        message={successMsg}
        onDismiss={() => setSuccessMsg(null)}
      />

      {/* Summary KPIs */}
      <KpiGrid>
        <KpiCard
          label={`إجمالي التارجت (${month})`}
          value={`${summary.totalTarget.toLocaleString("en-US")} ج.م`}
          icon="🎯"
          accentColor="amber"
        />
        <KpiCard
          label="المبيعات المحققة"
          value={`${summary.totalAchieved.toLocaleString("en-US")} ج.م`}
          icon="📈"
          accentColor="sky"
          trend={summary.totalAchieved >= summary.totalTarget ? "up" : "down"}
          trendLabel={summary.totalAchieved >= summary.totalTarget ? "تجاوز الهدف" : "أقل من الهدف"}
        />
        <KpiCard
          label="نسبة التحقيق العامة"
          value={`${summary.overallPct}%`}
          icon="📊"
          accentColor={summary.overallPct >= 100 ? "emerald" : summary.overallPct >= 70 ? "amber" : "red"}
          percentage={Math.min(100, summary.overallPct)}
          trend={summary.overallPct >= 100 ? "up" : summary.overallPct >= 70 ? "neutral" : "down"}
        />
        <KpiCard
          label="إجمالي العمولات المستحقة"
          value={`${summary.totalCommission.toLocaleString("en-US")} ج.م`}
          icon="💰"
          accentColor="emerald"
        />
      </KpiGrid>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : items.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-12 text-center space-y-2">
          <div className="text-4xl">🎯</div>
          <div className="text-base font-bold text-slate-800 dark:text-slate-200">
            لا توجد أهداف مسجلة لشهر {month}
          </div>
          {isManager && (
            <p className="text-xs text-slate-500">
              اضغط على &quot;➕ تحديد تارجت شهري&quot; لإضافة أهداف الموظفين أو المعارض.
            </p>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {items.map((it) => {
            const pctClamped = Math.min(100, Math.max(0, it.achievementPct));
            const title =
              it.scopeType === "employee"
                ? it.employeeName || "موظف"
                : `معرض: ${it.showroomName || ""}`;
            return (
              <div
                key={it.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 space-y-4 shadow-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          it.scopeType === "employee"
                            ? "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
                            : "bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300"
                        }`}
                      >
                        {it.scopeType === "employee" ? "👤 موظف مبيعات" : "🏪 معرض"}
                      </span>
                      {it.bonusQualified && (
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 text-[11px] font-bold">
                          🏆 مؤهل لبونص التميز
                        </span>
                      )}
                    </div>
                    <h3 className="text-lg font-black text-slate-900 dark:text-white mt-1.5">
                      {title}
                    </h3>
                    {it.scopeType === "employee" && it.showroomName && (
                      <div className="text-xs text-slate-400">
                        المعرض: {it.showroomName}
                      </div>
                    )}
                  </div>

                  <div className="text-left">
                    <div className="text-2xl font-black text-amber-600 dark:text-amber-400">
                      {it.achievementPct}%
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {it.invoicesCount} فاتورة
                    </div>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-bold">
                    <span className="text-slate-600 dark:text-slate-300">
                      المحقق: {it.achievedSales.toLocaleString("en-US")} ج.م
                    </span>
                    <span className="text-slate-400">
                      التارجت: {it.targetAmount.toLocaleString("en-US")} ج.م
                    </span>
                  </div>
                  <div className="h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        it.achievementPct >= 100
                          ? "bg-emerald-500"
                          : it.achievementPct >= 70
                            ? "bg-amber-500"
                            : "bg-sky-500"
                      }`}
                      style={{ width: `${pctClamped}%` }}
                    />
                  </div>
                </div>

                {/* Customer Rating + Commission Breakdown */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                    <div className="text-[11px] text-slate-400">تقييم العملاء</div>
                    <div className="font-black text-amber-600 dark:text-amber-400 mt-0.5">
                      {it.avgRating !== null
                        ? `⭐ ${it.avgRating} / 5 (${it.feedbackCount})`
                        : "لا يوجد تقييم"}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                    <div className="text-[11px] text-slate-400">
                      عمولة أساسية ({it.commissionRate}%)
                    </div>
                    <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                      {it.baseCommission.toLocaleString("en-US")} ج.م
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                    <div className="text-[11px] text-slate-400">
                      بونص ({it.bonusRate}%)
                    </div>
                    <div className="font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                      +{it.bonusCommission.toLocaleString("en-US")} ج.م
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/40">
                    <div className="text-[11px] text-emerald-700 dark:text-emerald-300">
                      الصافي المستحق
                    </div>
                    <div className="font-black text-emerald-700 dark:text-emerald-300 mt-0.5">
                      {it.totalCommission.toLocaleString("en-US")} ج.م
                    </div>
                  </div>
                </div>

                {it.ratingPenalty > 0 && (
                  <div className="text-[11px] font-bold text-red-600 dark:text-red-400">
                    ⚠️ تم تطبيق خصم جودة ({it.ratingPenalty.toLocaleString("en-US")} ج.م) لانخفاض متوسط تقييم العملاء عن 3.0 نجوم.
                  </div>
                )}

                {isManager && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleDelete(it.id)}
                      className="text-[11px] font-bold text-red-500 hover:underline"
                    >
                      🗑️ حذف التارجت
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Set Target Modal */}
      {showForm && isManager && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveTarget}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black">🎯 تحديد تارجت شهر {month}</h2>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <div className="flex gap-2">
              {(
                [
                  { k: "employee", label: "👤 لموظف مبيعات" },
                  { k: "showroom", label: "🏪 لمعرض" },
                ] as const
              ).map((s) => (
                <button
                  key={s.k}
                  type="button"
                  onClick={() => setScopeType(s.k)}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold border transition ${
                    scopeType === s.k
                      ? "bg-amber-500 text-slate-950 border-amber-500"
                      : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {scopeType === "employee" ? (
              <div>
                <label className="block text-xs font-bold mb-1">موظف المبيعات *</label>
                <select
                  required
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                >
                  <option value="">اختر الموظف...</option>
                  {salesReps.map((rep) => (
                    <option key={rep.id} value={rep.id}>
                      {rep.fullName}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold mb-1">المعرض *</label>
                <select
                  required
                  value={showroomId}
                  onChange={(e) => setShowroomId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                >
                  <option value="">اختر المعرض...</option>
                  {showrooms.map((sr) => (
                    <option key={sr.id} value={sr.id}>
                      {sr.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1">مبلغ التارجت (ج.م) *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={targetAmount}
                  onChange={(e) => setTargetAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">نسبة العمولة الأساسية (%)</label>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={commissionRate}
                  onChange={(e) => setCommissionRate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">نسبة بونص التميز (%)</label>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={bonusRate}
                  onChange={(e) => setBonusRate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">الحد الأدنى لتقييم العملاء</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  step="0.1"
                  value={minRatingForBonus}
                  onChange={(e) => setMinRatingForBonus(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">ملاحظات</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="ملاحظات اختيارية..."
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black disabled:opacity-50"
              >
                {saving ? "جاري الحفظ..." : "💾 حفظ التارجت"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
