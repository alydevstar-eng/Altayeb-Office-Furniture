"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FormEvent, Suspense, useEffect, useMemo, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { FileDropzone } from "@/components/FileDropzone";
import { ImageLightbox } from "@/components/ImageLightbox";
import { SearchableSelect } from "@/components/SearchableSelect";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  getMediaViewUrl,
  getStoredToken,
  type RoleKey,
  type Showroom,
} from "@/lib/api";

const ROLE_LABELS: Record<RoleKey, string> = {
  gm: "المدير العام",
  hr: "مدير الموارد البشرية",
  sales_manager: "مدير المبيعات",
  sales: "موظف مبيعات",
  production: "الإنتاج",
  marketing_manager: "مدير التسويق",
  marketing: "التسويق",
};

async function uploadMediaFile(
  file: File,
  token: string
): Promise<{ url: string; public_id: string }> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch(`${API_URL}/api/media/upload`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });
  if (!res.ok) {
    throw new Error(`فشل رفع الملف: ${file.name}`);
  }
  return res.json();
}

function EmployeeEditContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();

  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [roleKey, setRoleKey] = useState<RoleKey>("sales");
  const [showrooms, setShowrooms] = useState<Showroom[]>([]);
  const [showroomId, setShowroomId] = useState<string>("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [baseSalary, setBaseSalary] = useState("");
  const [salaryAllowances, setSalaryAllowances] = useState("");
  const [salaryNotes, setSalaryNotes] = useState("");
  const [hireDate, setHireDate] = useState("");

  const [existingAvatarUrl, setExistingAvatarUrl] = useState<string | null>(null);
  const [existingCvUrl, setExistingCvUrl] = useState<string | null>(null);
  const [existingContractUrl, setExistingContractUrl] = useState<string | null>(null);

  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [contractFile, setContractFile] = useState<File | null>(null);

  const [loading, setLoading] = useState(true);
  const [currentRoleKey, setCurrentRoleKey] = useState<RoleKey | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  const isSalaryEditor = currentRoleKey === "gm" || currentRoleKey === "hr";

  const newAvatarPreviewUrl = useMemo(
    () => (avatarFile ? URL.createObjectURL(avatarFile) : null),
    [avatarFile]
  );
  const newCvPreviewUrl = useMemo(
    () => (cvFile ? URL.createObjectURL(cvFile) : null),
    [cvFile]
  );
  const newContractPreviewUrl = useMemo(
    () => (contractFile ? URL.createObjectURL(contractFile) : null),
    [contractFile]
  );

  useEffect(() => {
    return () => {
      if (newAvatarPreviewUrl) URL.revokeObjectURL(newAvatarPreviewUrl);
    };
  }, [newAvatarPreviewUrl]);

  useEffect(() => {
    return () => {
      if (newCvPreviewUrl) URL.revokeObjectURL(newCvPreviewUrl);
    };
  }, [newCvPreviewUrl]);

  useEffect(() => {
    return () => {
      if (newContractPreviewUrl) URL.revokeObjectURL(newContractPreviewUrl);
    };
  }, [newContractPreviewUrl]);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    async function load() {
      try {
        const [meRes, res, srRes] = await Promise.all([
          fetch(`${API_URL}/api/auth/me`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch(`${API_URL}/api/employees/${params.id}`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch(`${API_URL}/api/org/showrooms`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
        ]);
        if (srRes.ok) {
          setShowrooms(await srRes.json());
        }
        if (meRes.ok) {
          const me: Employee = await meRes.json();
          setCurrentRoleKey(me.roleKey);
        }
        if (res.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return;
        }
        if (res.status === 403) {
          throw new Error("ليس لديك صلاحية تعديل بيانات الموظفين");
        }
        if (!res.ok) {
          throw new Error("تعذر تحميل بيانات الموظف");
        }
        const emp: Employee = await res.json();
        setFullName(emp.fullName);
        setUsername(emp.username);
        setRoleKey(emp.roleKey);
        setShowroomId(emp.showroomId ? String(emp.showroomId) : "");
        setPhone(emp.phone ?? "");
        setEmail(emp.email ?? "");
        setBaseSalary(emp.baseSalary !== undefined ? String(emp.baseSalary) : "");
        setSalaryAllowances(
          emp.salaryAllowances !== undefined ? String(emp.salaryAllowances) : ""
        );
        setSalaryNotes(emp.salaryNotes ?? "");
        setHireDate(emp.hireDate ?? "");
        setExistingAvatarUrl(emp.avatarUrl ?? null);
        setExistingCvUrl(emp.cvUrl ?? null);
        setExistingContractUrl(emp.contractUrl ?? null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "خطأ غير متوقع");
      } finally {
        setLoading(false);
      }
    }

    void load();
  }, [params.id, router]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const [avatar, cv, contract] = await Promise.all([
        avatarFile ? uploadMediaFile(avatarFile, token) : Promise.resolve(null),
        cvFile ? uploadMediaFile(cvFile, token) : Promise.resolve(null),
        contractFile
          ? uploadMediaFile(contractFile, token)
          : Promise.resolve(null),
      ]);

      const res = await fetch(`${API_URL}/api/employees/${params.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fullName,
          username,
          ...(password.trim() ? { password } : {}),
          roleKey,
          showroomId: showroomId ? Number(showroomId) : undefined,
          phone,
          email,
          ...(avatar
            ? { avatarUrl: avatar.url, avatarPublicId: avatar.public_id }
            : {}),
          ...(cv ? { cvUrl: cv.url, cvPublicId: cv.public_id } : {}),
          ...(contract
            ? { contractUrl: contract.url, contractPublicId: contract.public_id }
            : {}),
          ...(isSalaryEditor
            ? {
                baseSalary: Number(baseSalary || 0),
                salaryAllowances: Number(salaryAllowances || 0),
                salaryNotes: salaryNotes.trim() || undefined,
                hireDate: hireDate || null,
              }
            : {}),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || "فشل تحديث بيانات الموظف");
      }

      router.push(`/hr/employees/${params.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "حدث خطأ غير متوقع");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-16 text-center text-slate-500 dark:text-slate-400 text-sm">
        جاري تحميل نموذج التعديل...
      </main>
    );
  }

  const displayedAvatar = newAvatarPreviewUrl || existingAvatarUrl;

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            تعديل بيانات الموظف
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            تحديث البيانات والصلاحية والمرفقات مع معاينة فورية للتغييرات
          </p>
        </div>
        <Link
          href={`/hr/employees/${params.id}`}
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold transition"
        >
          العودة للمعاينة
        </Link>
      </div>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          autoComplete="off"
          className="lg:col-span-2 bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                الاسم الكامل
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                اسم المستخدم (Username)
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                الرتبة الوظيفية
              </label>
              <SearchableSelect
                value={roleKey}
                onChange={(val) => setRoleKey(val as RoleKey)}
                required
                searchPlaceholder="🔍 ابحث باسم الرتبة..."
                options={[
                  { value: "sales", label: "السيلز (Sales)" },
                  ...(currentRoleKey !== "sales_manager"
                    ? [
                        {
                          value: "sales_manager",
                          label: "مدير المبيعات (Sales Manager)",
                        },
                        {
                          value: "production",
                          label: "الإنتاج (Production)",
                        },
                        {
                          value: "marketing_manager",
                          label: "مدير التسويق (Marketing Manager)",
                        },
                        { value: "marketing", label: "التسويق (Marketing)" },
                        { value: "hr", label: "الموارد البشرية (HR)" },
                        { value: "gm", label: "المدير العام (GM)" },
                      ]
                    : []),
                ]}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                المعرض
              </label>
              <SearchableSelect
                value={showroomId}
                onChange={setShowroomId}
                required
                placeholder="— اختر المعرض —"
                searchPlaceholder="🔍 ابحث باسم المعرض..."
                options={showrooms.map((s) => ({
                  value: String(s.id),
                  label: s.name,
                }))}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                رقم الهاتف
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                البريد الإلكتروني
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              كلمة مرور جديدة (اتركها فارغة إذا لم ترد تغييرها)
            </label>
            <input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm"
            />
          </div>

          {isSalaryEditor && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  💰 بيانات الراتب والبدلات
                </h2>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold">
                  تظهر للمدير العام والموارد البشرية فقط
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    الراتب الأساسي (ج.م)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={baseSalary}
                    onChange={(e) => setBaseSalary(e.target.value)}
                    placeholder="0"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    البدلات الشهرية (ج.م)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={salaryAllowances}
                    onChange={(e) => setSalaryAllowances(e.target.value)}
                    placeholder="0"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    تاريخ التعيين
                  </label>
                  <input
                    type="date"
                    value={hireDate}
                    onChange={(e) => setHireDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    ملاحظات الراتب
                  </label>
                  <input
                    type="text"
                    value={salaryNotes}
                    onChange={(e) => setSalaryNotes(e.target.value)}
                    placeholder="مثال: راتب ثابت + بدل مواصلات"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between">
                <span className="font-bold">إجمالي الراتب قبل الخصومات</span>
                <span className="font-black text-base">
                  {(
                    Number(baseSalary || 0) + Number(salaryAllowances || 0)
                  ).toLocaleString("en-US")}{" "}
                  ج.م
                </span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
            <FileDropzone
              label="تحديث الصورة الشخصية"
              hint="PNG, JPG, WEBP"
              accept="image/*"
              file={avatarFile}
              onFileChange={setAvatarFile}
              existingUrl={existingAvatarUrl}
              compact
            />
            <FileDropzone
              label="تحديث السيرة الذاتية"
              hint="PDF, DOC, أو صورة"
              accept=".pdf,.doc,.docx,image/*"
              file={cvFile}
              onFileChange={setCvFile}
              existingUrl={existingCvUrl}
              compact
            />
            <FileDropzone
              label="تحديث عقد العمل"
              hint="PDF, DOC, أو صورة"
              accept=".pdf,.doc,.docx,image/*"
              file={contractFile}
              onFileChange={setContractFile}
              existingUrl={existingContractUrl}
              compact
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Link
              href="/workspace"
              className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold"
            >
              إلغاء
            </Link>
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition disabled:opacity-50"
            >
              {saving ? "جاري الحفظ..." : "حفظ التعديلات"}
            </button>
          </div>
        </form>

        {/* Live Instant Preview Panel */}
        <aside className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-5 sticky top-6">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              معاينة التعديلات
            </h2>
            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-semibold">
              مباشر
            </span>
          </div>

          <div className="flex items-center gap-3.5 pb-4 border-b border-slate-200 dark:border-slate-800">
            {displayedAvatar ? (
              <button
                type="button"
                onClick={() => setLightboxSrc(displayedAvatar)}
                className="h-16 w-16 rounded-2xl overflow-hidden border-2 border-amber-400 shrink-0"
                title="اضغط للتكبير"
              >
                <img
                  src={displayedAvatar}
                  alt={fullName}
                  className="h-full w-full object-cover"
                />
              </button>
            ) : (
              <div className="h-16 w-16 rounded-2xl bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-black text-2xl flex items-center justify-center shrink-0">
                {fullName.trim() ? fullName.trim().charAt(0) : "؟"}
              </div>
            )}
            <div className="min-w-0">
              <div className="font-bold text-slate-900 dark:text-white truncate">
                {fullName.trim() || "اسم الموظف"}
              </div>
              <div className="text-xs text-amber-600 dark:text-amber-400 font-semibold mt-0.5">
                {ROLE_LABELS[roleKey]}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5 truncate">
                @{username.trim()}
              </div>
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="font-bold text-slate-700 dark:text-slate-200">
              حالة المرفقات
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <span className="truncate text-slate-600 dark:text-slate-300">
                {cvFile ? `جديد: ${cvFile.name}` : existingCvUrl ? "السيرة الذاتية: مرفقة" : "السيرة الذاتية: غير مرفقة"}
              </span>
              {(newCvPreviewUrl || existingCvUrl) && (
                <a
                  href={newCvPreviewUrl || getMediaViewUrl(existingCvUrl!)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-amber-600 dark:text-amber-400 font-bold shrink-0 hover:underline"
                >
                  معاينة ↗
                </a>
              )}
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <span className="truncate text-slate-600 dark:text-slate-300">
                {contractFile ? `جديد: ${contractFile.name}` : existingContractUrl ? "عقد العمل: مرفق" : "عقد العمل: غير مرفق"}
              </span>
              {(newContractPreviewUrl || existingContractUrl) && (
                <a
                  href={newContractPreviewUrl || getMediaViewUrl(existingContractUrl!)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-amber-600 dark:text-amber-400 font-bold shrink-0 hover:underline"
                >
                  معاينة ↗
                </a>
              )}
            </div>
          </div>
        </aside>
      </div>

      <ImageLightbox
        src={lightboxSrc}
        alt={fullName || "معاينة الصورة"}
        onClose={() => setLightboxSrc(null)}
      />
    </main>
  );
}

export default function EmployeeEditPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-5xl mx-auto px-4 sm:px-6 py-16 text-center text-slate-500 dark:text-slate-400 text-sm">
          جاري التحميل...
        </main>
      }
    >
      <EmployeeEditContent />
    </Suspense>
  );
}
