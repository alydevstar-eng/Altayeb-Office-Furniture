"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ImageLightbox } from "@/components/ImageLightbox";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  getMediaViewUrl,
  getStoredToken,
} from "@/lib/api";

interface MyEvaluation {
  id: number;
  evalDate: string;
  rating: number;
  dailyNote: string;
  evaluatorName: string;
}

interface MyInvoice {
  id: number;
  invoiceNumber: string;
  customerName: string;
  invoiceDate: string;
  status: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
}

interface MyAdvance {
  id: number;
  advanceNumber: string;
  treasuryName: string | null;
  currency: string;
  amount: number;
  paidAmount: number;
  remainingAmount: number;
  status: string;
  advanceDate: string;
  dueDate: string | null;
  reason: string | null;
}

export default function ProfilePage() {
  const router = useRouter();
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [evaluations, setEvaluations] = useState<MyEvaluation[]>([]);
  const [myInvoices, setMyInvoices] = useState<MyInvoice[]>([]);
  const [myAdvances, setMyAdvances] = useState<MyAdvance[]>([]);
  const [advSummary, setAdvSummary] = useState({
    count: 0,
    totalDisbursed: 0,
    totalPaid: 0,
    totalRemaining: 0,
  });
  const [myInterview, setMyInterview] = useState<{
    id: number;
    interviewDate: string | null;
    status: string;
    rating: number | null;
    notes: string | null;
    formTitle: string | null;
    formAnswers: Record<string, unknown> | null;
    hasInterview?: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    async function loadProfile() {
      try {
        const res = await fetch(`${API_URL}/api/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return;
        }
        if (!res.ok) {
          throw new Error("تعذر تحميل الملف الشخصي");
        }
        const me: Employee = await res.json();
        setEmployee(me);
        if (me.roleKey !== "gm") {
          const evRes = await fetch(`${API_URL}/api/auth/me/evaluations`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (evRes.ok) {
            setEvaluations(await evRes.json());
          }
        }
        if (["sales", "sales_manager", "gm"].includes(me.roleKey)) {
          const invRes = await fetch(`${API_URL}/api/invoices?mine=1`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (invRes.ok) {
            setMyInvoices(await invRes.json());
          }
        }
        const advRes = await fetch(`${API_URL}/api/treasury/advances?employeeId=${me.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (advRes.ok) {
          const advData = await advRes.json();
          setMyAdvances(Array.isArray(advData.items) ? advData.items : []);
          if (advData.summary) setAdvSummary(advData.summary);
        }
        const intRes = await fetch(`${API_URL}/api/employees/${me.id}/interview`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (intRes.ok) {
          const intData = await intRes.json().catch(() => null);
          if (intData && intData.id) setMyInterview(intData);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "خطأ في الاتصال");
      } finally {
        setLoading(false);
      }
    }

    void loadProfile();
  }, [router]);

  if (loading) {
    return (
      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-16 text-center text-slate-500 dark:text-slate-400 text-sm">
        جاري تحميل الملف الشخصي...
      </main>
    );
  }

  if (error || !employee) {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-16">
        <AlertBanner type="error" message={error || "تعذر العثور على البيانات"} />
      </main>
    );
  }

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            الملف الشخصي
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            بطاقة الموظف الرسمية والبيانات المسجلة في شركة الطيب للأثاث المكتبي
          </p>
        </div>
        <Link
          href="/workspace"
          className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-bold transition"
        >
          العودة لمساحة العمل
        </Link>
      </div>

      {/* Clean Executive Profile Card (No Banner) */}
      <section className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-4">
            {employee.avatarUrl ? (
              <button
                type="button"
                onClick={() => setLightboxSrc(employee.avatarUrl!)}
                className="group relative h-20 w-20 rounded-2xl overflow-hidden border-2 border-slate-200 dark:border-slate-700 shadow-sm shrink-0"
                title="اضغط لتكبير الصورة"
              >
                <img
                  src={employee.avatarUrl}
                  alt={employee.fullName}
                  className="h-full w-full object-cover group-hover:scale-105 transition-transform"
                />
                <span className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white text-xs font-bold">
                  🔍 تكبير
                </span>
              </button>
            ) : (
              <div className="h-20 w-20 rounded-2xl bg-amber-500 text-slate-950 font-black text-3xl flex items-center justify-center shadow-sm shrink-0">
                {employee.fullName.charAt(0)}
              </div>
            )}

            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
                {employee.fullName}
              </h2>
              <div className="flex flex-wrap items-center gap-2 mt-1.5">
                <span className="px-3 py-0.5 rounded-full text-xs font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                  {employee.role}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {employee.department}
                </span>
              </div>
            </div>
          </div>

          <div className="text-xs font-mono px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 self-start sm:self-center">
            {employee.employeeCode || `#${employee.id}`} • @{employee.username}
          </div>
        </div>

        {/* Info Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-4">
            <h3 className="text-xs font-bold text-amber-600 dark:text-amber-400 uppercase">
              البيانات الوظيفية
            </h3>
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">المعرض</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {employee.showroomName || employee.department}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">الرتبة الوظيفية</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {employee.role} ({employee.roleKey.toUpperCase()})
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">اسم المستخدم</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">
                  {employee.username}
                </span>
              </div>
              {["sales", "sales_manager", "gm"].includes(employee.roleKey) && (
                <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400">
                    الفواتير المسجلة
                  </span>
                  <Link
                    href="/crm/invoices/mine"
                    className="font-black text-sky-600 dark:text-sky-400 hover:underline"
                  >
                    {employee.invoicesCount ?? myInvoices.length} فاتورة (
                    {(employee.invoicesTotal ?? 0).toLocaleString()} ج.م)
                  </Link>
                </div>
              )}
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-4">
            <h3 className="text-xs font-bold text-amber-600 dark:text-amber-400 uppercase">
              التواصل والوثائق
            </h3>
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">رقم الهاتف</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {employee.phone || "غير مسجل"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">البريد الإلكتروني</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {employee.email || "غير مسجل"}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">السيرة الذاتية (CV)</span>
                {employee.cvUrl ? (
                  <a
                    href={getMediaViewUrl(employee.cvUrl)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline"
                  >
                    عرض / تحميل ↗
                  </a>
                ) : (
                  <span className="text-xs text-slate-400">غير مرفقة</span>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">عقد العمل</span>
                {employee.contractUrl ? (
                  <a
                    href={getMediaViewUrl(employee.contractUrl)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline"
                  >
                    عرض / تحميل ↗
                  </a>
                ) : (
                  <span className="text-xs text-slate-400">غير مرفق</span>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* My Invoices Section */}
      {["sales", "sales_manager", "gm"].includes(employee.roleKey) && (
        <section className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 sm:p-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                🧾 فواتيري ({employee.invoicesCount ?? myInvoices.length})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                إجمالي مبيعات فواتيرك:{" "}
                <strong className="text-emerald-600 dark:text-emerald-400">
                  {(employee.invoicesTotal ?? 0).toLocaleString()} ج.م
                </strong>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/crm/invoices/new"
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition"
              >
                ➕ فاتورة جديدة
              </Link>
              <Link
                href="/crm/invoices/mine"
                className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold transition"
              >
                عرض كل فواتيري ←
              </Link>
            </div>
          </div>

          {myInvoices.length === 0 ? (
            <p className="text-xs text-slate-400">
              لم تقم بإصدار أي فواتير حتى الآن.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {myInvoices.slice(0, 4).map((inv) => (
                <Link
                  key={inv.id}
                  href={`/crm/invoices/${inv.id}`}
                  className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-sky-400 transition flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-mono text-xs font-black text-sky-600 dark:text-sky-400">
                      {inv.invoiceNumber}
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {inv.customerName}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      📅 {inv.invoiceDate}
                    </div>
                  </div>
                  <div className="text-left shrink-0">
                    <div className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                      {inv.totalAmount.toLocaleString()} ج.م
                    </div>
                    <span className="text-[11px] font-bold text-amber-600">
                      معاينة 👁️
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Daily Evaluations & Notes Section (Excluded for GM) */}
      {employee.roleKey !== "gm" && (
      <section className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 sm:p-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">
            التقييمات والملاحظات اليومية ({evaluations.length})
          </h3>
          {evaluations.length > 0 && (
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
              ⭐ المتوسط:{" "}
              {(
                evaluations.reduce((s, e) => s + e.rating, 0) /
                evaluations.length
              ).toFixed(1)}{" "}
              / 5
            </span>
          )}
        </div>

        {evaluations.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            لا توجد تقييمات أو ملاحظات يومية مسجلة لحسابك حتى الآن.
          </p>
        ) : (
          <div className="space-y-3">
            {evaluations.map((ev) => (
              <div
                key={ev.id}
                className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-amber-500">
                    {"⭐".repeat(ev.rating)} ({ev.rating}/5)
                  </span>
                  <span className="text-slate-400 font-mono">{ev.evalDate}</span>
                </div>
                <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                  {ev.dailyNote}
                </p>
                <div className="text-[11px] text-slate-400">
                  بواسطة: {ev.evaluatorName}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      )}

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-black text-slate-900 dark:text-white">
            💸 سلفياتي وسجل السداد
          </h2>
          <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
            إجمالي المتبقي:{" "}
            <strong className="text-rose-600 dark:text-rose-400">
              {Number(advSummary.totalRemaining || 0).toLocaleString()} ج.م
            </strong>
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] text-slate-500">عدد السلفيات</div>
            <div className="text-lg font-black">{advSummary.count}</div>
          </div>
          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 p-3 border border-amber-200/70 dark:border-amber-900/50">
            <div className="text-[11px] text-amber-700 dark:text-amber-400">إجمالي المنصرف</div>
            <div className="text-lg font-black text-amber-700 dark:text-amber-300">
              {Number(advSummary.totalDisbursed || 0).toLocaleString()} ج.م
            </div>
          </div>
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 p-3 border border-emerald-200/70 dark:border-emerald-900/50">
            <div className="text-[11px] text-emerald-700 dark:text-emerald-400">إجمالي المسدد</div>
            <div className="text-lg font-black text-emerald-700 dark:text-emerald-300">
              {Number(advSummary.totalPaid || 0).toLocaleString()} ج.م
            </div>
          </div>
          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/30 p-3 border border-rose-200/70 dark:border-rose-900/50">
            <div className="text-[11px] text-rose-700 dark:text-rose-400">المتبقي</div>
            <div className="text-lg font-black text-rose-700 dark:text-rose-300">
              {Number(advSummary.totalRemaining || 0).toLocaleString()} ج.م
            </div>
          </div>
        </div>

        {myAdvances.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            لا توجد سلفيات مسجلة على حسابك حالياً.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 px-2">رقم السلفة</th>
                  <th className="py-2 px-2">التاريخ</th>
                  <th className="py-2 px-2">المبلغ</th>
                  <th className="py-2 px-2">المسدد</th>
                  <th className="py-2 px-2">المتبقي</th>
                  <th className="py-2 px-2">الحالة</th>
                  <th className="py-2 px-2">السبب</th>
                </tr>
              </thead>
              <tbody>
                {myAdvances.map((adv) => (
                  <tr key={adv.id} className="border-b border-slate-100 dark:border-slate-800/60">
                    <td className="py-2 px-2 font-bold">{adv.advanceNumber}</td>
                    <td className="py-2 px-2">{adv.advanceDate?.slice(0, 10)}</td>
                    <td className="py-2 px-2 font-bold">
                      {Number(adv.amount).toLocaleString()} {adv.currency === "USD" ? "$" : "ج.م"}
                    </td>
                    <td className="py-2 px-2 text-emerald-600 dark:text-emerald-400 font-bold">
                      {Number(adv.paidAmount).toLocaleString()}
                    </td>
                    <td className="py-2 px-2 text-rose-600 dark:text-rose-400 font-bold">
                      {Number(adv.remainingAmount).toLocaleString()}
                    </td>
                    <td className="py-2 px-2">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800">
                        {adv.status === "paid"
                          ? "مكتملة السداد"
                          : adv.status === "partially_paid"
                            ? "سداد جزئي"
                            : "نشطة"}
                      </span>
                    </td>
                    <td className="py-2 px-2 text-slate-500">{adv.reason || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {myInterview && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-black text-slate-900 dark:text-white">
              🎤 سجل مقابلتي الشخصية (الإنترفيو)
            </h2>
            <Link
              href={`/hr/employees/${employee.id}/interview`}
              className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition"
            >
              📋 صفحة إجاباتي الكاملة ↗
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 p-3 border border-indigo-200/70 dark:border-indigo-900/50">
              <div className="text-slate-500">مصدر التقديم</div>
              <div className="font-bold text-indigo-700 dark:text-indigo-300 mt-1">
                {myInterview.formTitle ? `📝 فورم: ${myInterview.formTitle}` : "✍️ إضافة يدوية"}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">المقابلة الشخصية</div>
              <div className="font-bold mt-1">
                {myInterview.hasInterview
                  ? `✅ تمت (${myInterview.interviewDate || "بدون تاريخ"})`
                  : "⏳ غير مسجلة"}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">التقييم</div>
              <div className="font-bold text-amber-500 mt-1">
                {myInterview.rating
                  ? `${"⭐".repeat(myInterview.rating)} (${myInterview.rating}/5)`
                  : "غير مقيم"}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3 border border-slate-200 dark:border-slate-800">
              <div className="text-slate-500">الحالة</div>
              <div className="font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                {myInterview.status}
              </div>
            </div>
          </div>
          {myInterview.notes && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-4 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="text-xs font-bold text-slate-400">ملاحظات المقابلة</div>
              <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-line">
                {myInterview.notes}
              </p>
            </div>
          )}
          {myInterview.formAnswers && Object.keys(myInterview.formAnswers).length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              {Object.entries(myInterview.formAnswers).map(([k, v]) => (
                <div
                  key={k}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                >
                  <div className="text-[11px] text-slate-500">{k}</div>
                  <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                    {v && typeof v === "object" && "url" in v ? (
                      <a
                        href={getMediaViewUrl((v as { url: string }).url)}
                        target="_blank"
                        rel="noreferrer"
                        className="text-amber-600 dark:text-amber-400 hover:underline"
                      >
                        📎 {(v as { name?: string }).name || "عرض الملف المرفق"} ↗
                      </a>
                    ) : Array.isArray(v) ? (
                      v.join("، ")
                    ) : (
                      String(v || "—")
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <ImageLightbox
        src={lightboxSrc}
        alt={employee.fullName}
        onClose={() => setLightboxSrc(null)}
      />
    </main>
  );
}
