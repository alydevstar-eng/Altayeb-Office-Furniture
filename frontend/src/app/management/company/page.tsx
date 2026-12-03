"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { FileDropzone } from "@/components/FileDropzone";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { SearchableSelect } from "@/components/SearchableSelect";
import {
  API_URL,
  type CurrentRateResponse,
  clearStoredAuth,
  fetchExchangeRate,
  fetchExchangeRateSettings,
  getMediaViewUrl,
  getStoredEmployee,
  getStoredToken,
  refreshExchangeRate,
  updateExchangeRateSettings,
} from "@/lib/api";

interface CompanyDoc {
  id: number;
  title: string;
  docType: string;
  url: string;
  format: string | null;
  createdAt: string;
}

interface CompanyProfile {
  id: number;
  companyName: string;
  commercialRegister: string | null;
  taxCard: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  notes: string | null;
  updatedAt: string;
  documents: CompanyDoc[];
}

export default function CompanyPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<CompanyProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingInfo, setSavingInfo] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [companyName, setCompanyName] = useState("");
  const [commercialRegister, setCommercialRegister] = useState("");
  const [taxCard, setTaxCard] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [notes, setNotes] = useState("");

  const [docTitle, setDocTitle] = useState("");
  const [docType, setDocType] = useState("سجل تجاري");
  const [docFile, setDocFile] = useState<File | null>(null);

  const [deleteDocTarget, setDeleteDocTarget] = useState<CompanyDoc | null>(null);
  const [deletingDoc, setDeletingDoc] = useState(false);

  // USD Exchange Rate Settings (GM only)
  const [rateInfo, setRateInfo] = useState<CurrentRateResponse | null>(null);
  const [marginPct, setMarginPct] = useState("10");
  const [manualRate, setManualRate] = useState("");
  const [savingRate, setSavingRate] = useState(false);
  const [refreshingRate, setRefreshingRate] = useState(false);

  async function loadExchangeSettings() {
    try {
      const [settings, current] = await Promise.all([
        fetchExchangeRateSettings(),
        fetchExchangeRate(),
      ]);
      setMarginPct(String(settings.marginPct ?? 10));
      setManualRate(settings.manualRate ? String(settings.manualRate) : "");
      setRateInfo(current);
    } catch {
      // ignore non-fatal load failure
    }
  }

  async function loadCompany() {
    const token = getStoredToken();
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/org/company`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (res.status === 403) {
        router.replace("/workspace");
        return;
      }
      if (!res.ok) throw new Error("تعذر تحميل بيانات الشركة");
      const data: CompanyProfile = await res.json();
      setProfile(data);
      setCompanyName(data.companyName || "");
      setCommercialRegister(data.commercialRegister || "");
      setTaxCard(data.taxCard || "");
      setAddress(data.address || "");
      setPhone(data.phone || "");
      setEmail(data.email || "");
      setWebsite(data.website || "");
      setNotes(data.notes || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const user = getStoredEmployee();
    if (!user) {
      router.replace("/login");
      return;
    }
    if (user.roleKey !== "gm") {
      router.replace("/workspace");
      return;
    }
    void loadCompany();
    void loadExchangeSettings();
  }, [router]);

  async function handleSaveExchangeSettings(e: FormEvent) {
    e.preventDefault();
    setSavingRate(true);
    setError(null);
    setSuccess(null);
    try {
      const parsedMargin = Math.max(0, Math.min(100, Number(marginPct || 0)));
      const parsedManual =
        manualRate.trim() === "" ? null : Number(manualRate.trim());
      if (parsedManual !== null && (isNaN(parsedManual) || parsedManual <= 0)) {
        throw new Error("السعر اليدوي يجب أن يكون رقماً موجباً أو يُترك فارغاً للتحديث التلقائي");
      }
      const res = await updateExchangeRateSettings({
        marginPct: parsedMargin,
        manualRate: parsedManual,
      });
      setMarginPct(String(res.settings.marginPct));
      setManualRate(res.settings.manualRate ? String(res.settings.manualRate) : "");
      setRateInfo(res.currentRate);
      setSuccess("تم حفظ إعدادات الدولار وسعر الصرف بنجاح");
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حفظ إعدادات سعر الصرف");
    } finally {
      setSavingRate(false);
    }
  }

  async function handleRefreshRateNow() {
    setRefreshingRate(true);
    setError(null);
    setSuccess(null);
    try {
      const fresh = await refreshExchangeRate();
      setRateInfo(fresh);
      setSuccess("تم تحديث سعر الصرف من Daleelak بنجاح");
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذّر تحديث السعر من Daleelak");
    } finally {
      setRefreshingRate(false);
    }
  }

  async function handleSaveInfo(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;

    setSavingInfo(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`${API_URL}/api/org/company`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          companyName,
          commercialRegister,
          taxCard,
          address,
          phone,
          email,
          website,
          notes,
        }),
      });
      if (!res.ok) throw new Error("فشل تحديث بيانات الشركة");
      const updated: CompanyProfile = await res.json();
      setProfile(updated);
      setSuccess("تم حفظ بيانات الشركة الرسمية بنجاح.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حفظ البيانات");
    } finally {
      setSavingInfo(false);
    }
  }

  async function handleAddDoc(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token || !docFile || !docTitle.trim()) return;

    setUploadingDoc(true);
    setError(null);
    setSuccess(null);
    try {
      const fd = new FormData();
      fd.append("file", docFile);
      const upRes = await fetch(`${API_URL}/api/media/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      if (!upRes.ok) throw new Error("فشل رفع المستند");
      const media = await upRes.json();

      const res = await fetch(`${API_URL}/api/org/company/documents`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: docTitle.trim(),
          docType,
          url: media.url,
          publicId: media.public_id,
          format: media.format,
        }),
      });
      if (!res.ok) throw new Error("فشل حفظ المستند");
      setDocTitle("");
      setDocFile(null);
      setSuccess("تمت إضافة المستند الرسمي بنجاح.");
      await loadCompany();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل رفع المستند");
    } finally {
      setUploadingDoc(false);
    }
  }

  async function handleConfirmDeleteDoc() {
    const token = getStoredToken();
    if (!token || !deleteDocTarget) return;
    setDeletingDoc(true);
    try {
      const res = await fetch(
        `${API_URL}/api/org/company/documents/${deleteDocTarget.id}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!res.ok) throw new Error("فشل حذف المستند");
      setDeleteDocTarget(null);
      await loadCompany();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حذف المستند");
      setDeleteDocTarget(null);
    } finally {
      setDeletingDoc(false);
    }
  }

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-amber-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800">
        <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
          <span>🏛️</span>
          <span>حصري للمدير التنفيذي / العام فقط</span>
        </span>
        <h1 className="text-2xl sm:text-3xl font-black mt-3">
          بيانات الشركة والوثائق الرسمية
        </h1>
        <p className="text-xs sm:text-sm text-slate-300 mt-1.5">
          إدارة السجل التجاري، البطاقة الضريبية، البيانات القانونية، ورفع أي مستندات رسمية بتسميات مخصصة.
        </p>
      </section>

      {error && <AlertBanner type="error" message={error} />}
      {success && <AlertBanner type="success" message={success} />}

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <>
          <form
            onSubmit={handleSaveInfo}
            className="bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-5"
          >
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              البيانات القانونية والتعريفية للشركة
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  اسم الشركة الرسمي
                </label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  رقم السجل التجاري
                </label>
                <input
                  type="text"
                  value={commercialRegister}
                  onChange={(e) => setCommercialRegister(e.target.value)}
                  placeholder="أدخل رقم السجل التجاري"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  رقم البطاقة الضريبية
                </label>
                <input
                  type="text"
                  value={taxCard}
                  onChange={(e) => setTaxCard(e.target.value)}
                  placeholder="أدخل رقم البطاقة الضريبية"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  رقم الهاتف الرسمي
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  البريد الإلكتروني الرسمي
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  الموقع الإلكتروني
                </label>
                <input
                  type="text"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                عنوان المقر الرئيسي
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                ملاحظات إدارية
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={savingInfo}
              className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-sm transition"
            >
              {savingInfo ? "جاري الحفظ..." : "حفظ بيانات الشركة"}
            </button>
          </form>

          {/* Official Documents */}
          <section className="bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                المستندات والوثائق الرسمية للشركة ({profile?.documents.length ?? 0})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                سمّ المستند بالاسم الذي تريده وأرفق ملفه (PDF أو صورة)
              </p>
            </div>

            <form
              onSubmit={handleAddDoc}
              className="space-y-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  required
                  placeholder="اسم المستند (مثال: السجل التجاري 2026)"
                  className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                />
                <SearchableSelect
                  value={docType}
                  onChange={setDocType}
                  searchPlaceholder="🔍 ابحث بنوع المستند..."
                  options={[
                    { value: "سجل تجاري", label: "سجل تجاري" },
                    { value: "بطاقة ضريبية", label: "بطاقة ضريبية" },
                    { value: "عقد تأسيس", label: "عقد تأسيس" },
                    { value: "رخصة", label: "رخصة / تصريح" },
                    { value: "مستند رسمي", label: "مستند مخصص آخر" },
                  ]}
                />
              </div>
              <FileDropzone
                hint="اسحب المستند (PDF أو صورة) هنا"
                accept="image/*,application/pdf"
                file={docFile}
                onFileChange={setDocFile}
                required
                compact
              />
              <button
                type="submit"
                disabled={uploadingDoc}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold"
              >
                {uploadingDoc ? "جاري الرفع..." : "➕ إضافة المستند"}
              </button>
            </form>

            {!profile || profile.documents.length === 0 ? (
              <p className="text-xs text-slate-400">
                لا توجد مستندات رسمية مرفوعة حتى الآن.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {profile.documents.map((d) => (
                  <div
                    key={d.id}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        📄 {d.title}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {d.docType}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <a
                        href={getMediaViewUrl(d.url)}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline"
                      >
                        عرض ↗
                      </a>
                      <button
                        onClick={() => setDeleteDocTarget(d)}
                        className="text-xs font-bold text-red-600 dark:text-red-400 hover:underline"
                      >
                        حذف
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* USD Exchange Rate Settings Section */}
          <section className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-black text-slate-900 dark:text-white">
                  💱 إعدادات الدولار الأمريكي وسعر الصرف
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  التحكم في نسبة هامش الأمان أو تثبيت سعر صرف يدوي عند تحرك السوق فجأة
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleRefreshRateNow()}
                disabled={refreshingRate || Boolean(manualRate.trim())}
                title={manualRate.trim() ? "ألغِ السعر اليدوي أولاً للتحديث من Daleelak" : "تحديث فوري من Daleelak"}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-bold transition"
              >
                {refreshingRate ? "جارٍ التحديث..." : "🔄 تحديث السعر الآن من Daleelak"}
              </button>
            </div>

            {rateInfo && (
              <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="space-y-1">
                  <div className="font-black text-amber-900 dark:text-amber-200 text-sm">
                    السعر الفعلي المعتمد حالياً: 1$ = {rateInfo.record.adjustedRate.toFixed(2)} ج.م
                  </div>
                  <div className="text-amber-700 dark:text-amber-400">
                    {rateInfo.record.source === "manual"
                      ? "🔒 وضع السعر اليدوي المثبت"
                      : `🌐 تلقائي من Daleelak (سعر مرجعي ${rateInfo.record.rate.toFixed(2)} + هامش ${rateInfo.record.marginPct}%) — بتاريخ ${rateInfo.record.asOfDate}`}
                  </div>
                </div>
                <a
                  href="https://getdaleelak.com"
                  target="_blank"
                  rel="noreferrer"
                  className="text-amber-700 dark:text-amber-300 underline font-bold"
                >
                  المصدر: getdaleelak.com ↗
                </a>
              </div>
            )}

            <form onSubmit={handleSaveExchangeSettings} className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                  نسبة هامش الأمان (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={marginPct}
                  onChange={(e) => setMarginPct(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-bold text-slate-900 dark:text-white"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  تُضاف فوق سعر البيع المرجعي من Daleelak (الافتراضي: 10%).
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                  تثبيت سعر صرف يدوي (ج.م / $) — اختياري
                </label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={manualRate}
                    onChange={(e) => setManualRate(e.target.value)}
                    placeholder="اتركه فارغاً للتحديث التلقائي"
                    className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-bold text-slate-900 dark:text-white"
                  />
                  {manualRate.trim() && (
                    <button
                      type="button"
                      onClick={() => setManualRate("")}
                      className="px-3 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-300"
                    >
                      إلغاء التثبيت
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  عند إدخال رقم هنا سيتم اعتماده فوراً بدلاً من Daleelak لحين إلغاء التثبيت.
                </p>
              </div>

              <div className="md:col-span-2 flex justify-end">
                <button
                  type="submit"
                  disabled={savingRate}
                  className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-xs transition"
                >
                  {savingRate ? "جارٍ الحفظ..." : "💾 حفظ إعدادات الدولار"}
                </button>
              </div>
            </form>
          </section>
        </>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteDocTarget)}
        title="حذف المستند الرسمي"
        message={`هل أنت متأكد من حذف "${deleteDocTarget?.title}"؟`}
        loading={deletingDoc}
        onConfirm={() => void handleConfirmDeleteDoc()}
        onCancel={() => setDeleteDocTarget(null)}
      />
    </main>
  );
}
