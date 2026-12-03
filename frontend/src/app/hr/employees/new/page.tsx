"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { FileDropzone } from "@/components/FileDropzone";
import { ImageLightbox } from "@/components/ImageLightbox";
import { SearchableSelect } from "@/components/SearchableSelect";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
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

function NewEmployeePageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const interviewId = searchParams.get("interviewId");
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [currentRoleKey, setCurrentRoleKey] = useState<RoleKey | null>(null);
  const [candCvUrl, setCandCvUrl] = useState<string | null>(null);
  const [candCvPublicId, setCandCvPublicId] = useState<string | null>(null);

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

  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [contractFile, setContractFile] = useState<File | null>(null);

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const cvInputRef = useRef<HTMLInputElement>(null);
  const contractInputRef = useRef<HTMLInputElement>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  const isSalaryEditor = currentRoleKey === "gm" || currentRoleKey === "hr";

  const avatarPreviewUrl = useMemo(
    () => (avatarFile ? URL.createObjectURL(avatarFile) : null),
    [avatarFile]
  );
  const cvPreviewUrl = useMemo(
    () => (cvFile ? URL.createObjectURL(cvFile) : null),
    [cvFile]
  );
  const contractPreviewUrl = useMemo(
    () => (contractFile ? URL.createObjectURL(contractFile) : null),
    [contractFile]
  );

  useEffect(() => {
    return () => {
      if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    };
  }, [avatarPreviewUrl]);

  useEffect(() => {
    return () => {
      if (cvPreviewUrl) URL.revokeObjectURL(cvPreviewUrl);
    };
  }, [cvPreviewUrl]);

  useEffect(() => {
    return () => {
      if (contractPreviewUrl) URL.revokeObjectURL(contractPreviewUrl);
    };
  }, [contractPreviewUrl]);

  useEffect(() => {
    setFullName("");
    setUsername("");
    setPassword("");
    setRoleKey("sales");
    setPhone("");
    setEmail("");
    setBaseSalary("");
    setSalaryAllowances("");
    setSalaryNotes("");
    setHireDate("");
    setAvatarFile(null);
    setCvFile(null);
    setContractFile(null);
    if (avatarInputRef.current) avatarInputRef.current.value = "";
    if (cvInputRef.current) cvInputRef.current.value = "";
    if (contractInputRef.current) contractInputRef.current.value = "";

    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    async function verify() {
      try {
        const res = await fetch(`${API_URL}/api/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return;
        }
        if (res.ok) {
          const me: Employee = await res.json();
          if (
            me.roleKey !== "gm" &&
            me.roleKey !== "hr" &&
            me.roleKey !== "sales_manager"
          ) {
            router.replace("/workspace");
            return;
          }
          setCurrentRoleKey(me.roleKey);
          const srRes = await fetch(`${API_URL}/api/org/showrooms`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (srRes.ok) {
            const list: Showroom[] = await srRes.json();
            setShowrooms(list);
            if (list[0]) setShowroomId(String(list[0].id));
          }
          if (interviewId) {
            const candRes = await fetch(`${API_URL}/api/hr/interviews/${interviewId}`, {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (candRes.ok) {
              const cand = await candRes.json();
              if (cand.fullName) setFullName(cand.fullName);
              if (cand.phone) setPhone(cand.phone);
              if (cand.email) setEmail(cand.email);
              if (cand.targetRoleKey && cand.targetRoleKey in ROLE_LABELS) {
                setRoleKey(cand.targetRoleKey as RoleKey);
              }
              if (cand.cvUrl) setCandCvUrl(cand.cvUrl);
              if (cand.cvPublicId) setCandCvPublicId(cand.cvPublicId);
            }
          }
        }
      } finally {
        setCheckingAuth(false);
      }
    }

    void verify();
  }, [router, interviewId]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const [avatar, cv, contract] = await Promise.all([
        avatarFile ? uploadMediaFile(avatarFile, token) : Promise.resolve(null),
        cvFile ? uploadMediaFile(cvFile, token) : Promise.resolve(null),
        contractFile
          ? uploadMediaFile(contractFile, token)
          : Promise.resolve(null),
      ]);

      const res = await fetch(`${API_URL}/api/employees`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fullName,
          username,
          password,
          roleKey,
          showroomId: showroomId ? Number(showroomId) : undefined,
          phone,
          email,
          avatarUrl: avatar?.url,
          avatarPublicId: avatar?.public_id,
          cvUrl: cv?.url || candCvUrl || undefined,
          cvPublicId: cv?.public_id || candCvPublicId || undefined,
          contractUrl: contract?.url,
          contractPublicId: contract?.public_id,
          ...(isSalaryEditor
            ? {
                baseSalary: Number(baseSalary || 0),
                salaryAllowances: Number(salaryAllowances || 0),
                salaryNotes: salaryNotes.trim() || undefined,
                hireDate: hireDate || null,
              }
            : {}),
          interviewCandidateId: interviewId ? Number(interviewId) : undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || "فشل إنشاء الموظف");
      }

      setFullName("");
      setUsername("");
      setPassword("");
      setAvatarFile(null);
      setCvFile(null);
      setContractFile(null);
      router.push(`/hr/employees/${data.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "حدث خطأ غير متوقع");
    } finally {
      setSubmitting(false);
    }
  }

  if (checkingAuth) {
    return (
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-16 text-center text-slate-500 dark:text-slate-400 text-sm">
        جاري التحقق من الصلاحيات...
      </main>
    );
  }

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            إنشاء موظف جديد
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            أدخل بيانات الموظف وشاهد المعاينة الفورية لبطاقته ومرفقاته قبل الحفظ
          </p>
        </div>
        <Link
          href="/workspace"
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold transition"
        >
          العودة لمساحة العمل
        </Link>
      </div>

      <AlertBanner
        type="error"
        message={error}
        onDismiss={() => setError(null)}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          autoComplete="off"
          className="lg:col-span-2 bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-6"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                الاسم الكامل *
              </label>
              <input
                type="text"
                name="new_emp_fullname"
                autoComplete="off"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="مثال: محمد علي حسن"
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                اسم المستخدم (Username) *
              </label>
              <input
                type="text"
                name="new_emp_username"
                autoComplete="off"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="مثال: m.ali"
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                كلمة المرور *
              </label>
              <input
                type="password"
                name="new_emp_password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="أدخل كلمة مرور قوية"
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                الرتبة الوظيفية *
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
                المعرض *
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
                placeholder="01xxxxxxxxx"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                البريد الإلكتروني
              </label>
              <input
                type="email"
                name="new_emp_email"
                autoComplete="off"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="employee@altayeb-furniture.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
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

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              المرفقات والوثائق (Cloudinary + Neon)
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <FileDropzone
                label="الصورة الشخصية"
                hint="PNG, JPG, WEBP"
                accept="image/*"
                file={avatarFile}
                onFileChange={setAvatarFile}
                compact
              />
              <FileDropzone
                label="السيرة الذاتية (CV)"
                hint="PDF, DOC, أو صورة"
                accept=".pdf,.doc,.docx,image/*"
                file={cvFile}
                onFileChange={setCvFile}
                compact
              />
              <FileDropzone
                label="عقد العمل"
                hint="PDF, DOC, أو صورة"
                accept=".pdf,.doc,.docx,image/*"
                file={contractFile}
                onFileChange={setContractFile}
                compact
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Link
              href="/workspace"
              className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition"
            >
              إلغاء
            </Link>
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 rounded-xl bg-slate-900 dark:bg-amber-500 hover:bg-slate-800 dark:hover:bg-amber-400 text-white dark:text-slate-950 text-xs font-bold transition disabled:opacity-50"
            >
              {submitting ? "جاري الرفع والحفظ..." : "إنشاء الموظف"}
            </button>
          </div>
        </form>

        {/* Live Instant Preview Panel */}
        <aside className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-5 sticky top-6">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              معاينة فورية
            </h2>
            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-semibold">
              مباشر
            </span>
          </div>

          <div className="flex items-center gap-3.5 pb-4 border-b border-slate-200 dark:border-slate-800">
            {avatarPreviewUrl ? (
              <button
                type="button"
                onClick={() => setLightboxSrc(avatarPreviewUrl)}
                className="h-16 w-16 rounded-2xl overflow-hidden border-2 border-amber-400 shrink-0"
                title="اضغط للتكبير"
              >
                <img
                  src={avatarPreviewUrl}
                  alt="معاينة الصورة"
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
                @{username.trim() || "username"}
              </div>
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">المعرض:</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {showrooms.find((s) => String(s.id) === showroomId)?.name || "—"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">الهاتف:</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {phone.trim() || "—"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">البريد:</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200 truncate max-w-40">
                {email.trim() || "—"}
              </span>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
            <div className="font-bold text-slate-700 dark:text-slate-200">
              معاينة المرفقات
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <span className="truncate text-slate-600 dark:text-slate-300">
                {cvFile ? `📄 ${cvFile.name}` : "السيرة الذاتية: لم تُختر"}
              </span>
              {cvPreviewUrl && (
                <a
                  href={cvPreviewUrl}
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
                {contractFile ? `📑 ${contractFile.name}` : "عقد العمل: لم يُختر"}
              </span>
              {contractPreviewUrl && (
                <a
                  href={contractPreviewUrl}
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

export default function NewEmployeePage() {
  return (
    <Suspense fallback={<main className="p-8 text-center text-sm text-slate-500">جاري التحميل...</main>}>
      <NewEmployeePageContent />
    </Suspense>
  );
}
