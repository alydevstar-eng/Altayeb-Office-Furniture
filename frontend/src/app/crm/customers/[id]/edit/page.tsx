"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FormEvent, Suspense, useEffect, useRef, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { SearchableSelect } from "@/components/SearchableSelect";
import {
  API_URL,
  clearStoredAuth,
  type Customer,
  type CustomerAddress,
  type CustomerPhone,
  getStoredToken,
} from "@/lib/api";

function CustomerEditContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();

  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [gender, setGender] = useState<"" | "male" | "female">("");
  const [email, setEmail] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [status, setStatus] = useState("جديد");
  const [phones, setPhones] = useState<CustomerPhone[]>([
    { phone: "", label: "أساسي" },
  ]);
  const [addresses, setAddresses] = useState<CustomerAddress[]>([
    { address: "", label: "رئيسي" },
  ]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    fetch(`${API_URL}/api/customers/${params.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (res.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.message || "تعذر تحميل بيانات العميل");
        const c: Customer = data.customer;
        setFullName(c.fullName);
        setCompanyName(c.companyName ?? "");
        setGender(c.gender === "male" || c.gender === "female" ? c.gender : "");
        setEmail(c.email ?? "");
        setAvatarUrl(c.avatarUrl ?? "");
        setStatus(c.status);
        setPhones(
          data.phones?.length
            ? data.phones
            : [{ phone: c.phone, label: "أساسي" }]
        );
        setAddresses(
          data.addresses?.length
            ? data.addresses
            : [{ address: c.address ?? "", label: "رئيسي" }]
        );
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "خطأ غير متوقع");
      })
      .finally(() => setLoading(false));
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
      const res = await fetch(`${API_URL}/api/customers/${params.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fullName,
          companyName,
          gender: gender || null,
          email,
          avatarUrl: avatarUrl.trim() || null,
          status,
          phones: phones.filter((p) => p.phone.trim()),
          addresses: addresses.filter((a) => a.address.trim()),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "فشل تحديث بيانات العميل");
      router.push(`/crm/customers/${params.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "حدث خطأ غير متوقع");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center text-slate-500 dark:text-slate-400 text-sm">
        جاري تحميل بيانات العميل...
      </main>
    );
  }

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
          تعديل بيانات العميل
        </h1>
        <Link
          href={`/crm/customers/${params.id}`}
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold"
        >
          العودة للمعاينة
        </Link>
      </div>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-6"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              اسم العميل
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
              النوع (لتخصيص المخاطبة في الفواتير وعروض الأسعار)
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { val: "male" as const, label: "👨 ذكر (أستاذ)" },
                { val: "female" as const, label: "👩 أنثى (أستاذة)" },
                { val: "" as const, label: "غير محدد" },
              ].map((opt) => (
                <button
                  key={opt.val || "none"}
                  type="button"
                  onClick={() => setGender(opt.val)}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition ${
                    gender === opt.val
                      ? "bg-amber-500 text-slate-950 border-amber-500"
                      : "bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              الشركة
            </label>
            <input
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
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
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              الحالة
            </label>
            <SearchableSelect
              value={status}
              onChange={setStatus}
              searchPlaceholder="🔍 ابحث بالحالة..."
              options={[
                { value: "جديد", label: "جديد" },
                { value: "قيد المتابعة", label: "قيد المتابعة" },
                { value: "تم التعاقد", label: "تم التعاقد" },
                { value: "مؤجل", label: "مؤجل" },
              ]}
            />
          </div>
        </div>

        {/* Multiple Phones */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              أرقام الهاتف
            </h2>
            <button
              type="button"
              onClick={() =>
                setPhones((prev) => [...prev, { phone: "", label: "إضافي" }])
              }
              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-200"
            >
              ➕ إضافة رقم
            </button>
          </div>
          {phones.map((item, idx) => (
            <div key={idx} className="flex flex-col sm:flex-row gap-2">
              <select
                value={item.label}
                onChange={(e) =>
                  setPhones((prev) =>
                    prev.map((p, i) =>
                      i === idx ? { ...p, label: e.target.value } : p
                    )
                  )
                }
                className="sm:w-36 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs"
              >
                <option value="أساسي">أساسي</option>
                <option value="واتساب">واتساب</option>
                <option value="عمل">عمل</option>
                <option value="إضافي">إضافي</option>
              </select>
              <input
                type="text"
                value={item.phone}
                onChange={(e) =>
                  setPhones((prev) =>
                    prev.map((p, i) =>
                      i === idx ? { ...p, phone: e.target.value } : p
                    )
                  )
                }
                required={idx === 0}
                className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm font-mono"
              />
              {phones.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setPhones((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-xs font-bold"
                >
                  حذف
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Multiple Addresses */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              العناوين
            </h2>
            <button
              type="button"
              onClick={() =>
                setAddresses((prev) => [...prev, { address: "", label: "فرع" }])
              }
              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-200"
            >
              ➕ إضافة عنوان
            </button>
          </div>
          {addresses.map((item, idx) => (
            <div key={idx} className="flex flex-col sm:flex-row gap-2">
              <select
                value={item.label}
                onChange={(e) =>
                  setAddresses((prev) =>
                    prev.map((a, i) =>
                      i === idx ? { ...a, label: e.target.value } : a
                    )
                  )
                }
                className="sm:w-36 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs"
              >
                <option value="رئيسي">رئيسي</option>
                <option value="فرع">فرع</option>
                <option value="مخزن">مخزن</option>
                <option value="عنوان تسليم">عنوان تسليم</option>
              </select>
              <input
                type="text"
                value={item.address}
                onChange={(e) =>
                  setAddresses((prev) =>
                    prev.map((a, i) =>
                      i === idx ? { ...a, address: e.target.value } : a
                    )
                  )
                }
                className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm"
              />
              {addresses.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setAddresses((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-xs font-bold"
                >
                  حذف
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Customer Avatar Section */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3">
          <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
            🖼️ صورة العميل الشخصية
          </div>
          <div className="flex flex-wrap items-center gap-4">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={fullName}
                className="h-16 w-16 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
              />
            ) : (
              <div className="h-16 w-16 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 font-black text-xl flex items-center justify-center border border-amber-500/30">
                {(fullName || "ع").charAt(0)}
              </div>
            )}
            <div className="flex-1 space-y-2 min-w-[220px]">
              <input
                type="url"
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                placeholder="رابط الصورة المباشر (https://...) أو ارفع صورة من جهازك"
                dir="ltr"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs"
              />
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    const token = getStoredToken();
                    if (!file || !token) return;
                    setUploadingAvatar(true);
                    setError(null);
                    try {
                      const form = new FormData();
                      form.append("file", file);
                      const res = await fetch(`${API_URL}/api/media/upload`, {
                        method: "POST",
                        headers: { Authorization: `Bearer ${token}` },
                        body: form,
                      });
                      const data = await res.json().catch(() => ({}));
                      if (!res.ok) throw new Error(data.message || "فشل رفع الصورة");
                      setAvatarUrl(data.url || "");
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "فشل رفع الصورة");
                    } finally {
                      setUploadingAvatar(false);
                      if (avatarInputRef.current) avatarInputRef.current.value = "";
                    }
                  }}
                />
                <button
                  type="button"
                  disabled={uploadingAvatar}
                  onClick={() => avatarInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-xs font-bold hover:opacity-90 disabled:opacity-50"
                >
                  {uploadingAvatar ? "جاري الرفع..." : "📤 رفع صورة من الجهاز"}
                </button>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => setAvatarUrl("")}
                    className="px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-bold"
                  >
                    إزالة الصورة
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <Link
            href="/crm/customers"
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
    </main>
  );
}

export default function CustomerEditPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center text-slate-500 dark:text-slate-400 text-sm">
          جاري التحميل...
        </main>
      }
    >
      <CustomerEditContent />
    </Suspense>
  );
}
