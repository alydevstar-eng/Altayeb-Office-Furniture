"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { FileDropzone } from "@/components/FileDropzone";
import { SearchableSelect } from "@/components/SearchableSelect";
import {
  API_URL,
  clearStoredAuth,
  CUSTOMER_DOC_TYPES,
  type CustomerAddress,
  type CustomerPhone,
  type Employee,
  getStoredToken,
} from "@/lib/api";

interface PendingDoc {
  docType: string;
  title: string;
  file: File | null;
}

async function uploadMediaFile(
  file: File,
  token: string
): Promise<{ url: string; public_id: string; format: string | null }> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch(`${API_URL}/api/media/upload`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });
  if (!res.ok) throw new Error(`فشل رفع الملف: ${file.name}`);
  return res.json();
}

export default function NewCustomerPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [gender, setGender] = useState<"" | "male" | "female">("");
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState("جديد");

  const [phones, setPhones] = useState<CustomerPhone[]>([
    { phone: "", label: "أساسي" },
  ]);
  const [addresses, setAddresses] = useState<CustomerAddress[]>([
    { address: "", label: "رئيسي" },
  ]);
  const [pendingDocs, setPendingDocs] = useState<PendingDoc[]>([]);

  const [submitting, setSubmitting] = useState(false);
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
        if (res.ok) {
          const me: Employee = await res.json();
          if (!["sales", "sales_manager", "gm"].includes(me.roleKey)) {
            router.replace("/workspace");
          }
        }
      })
      .catch(() => undefined);
  }, [router]);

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
      const uploadedDocs = await Promise.all(
        pendingDocs
          .filter((d) => d.file !== null)
          .map(async (d) => {
            const up = await uploadMediaFile(d.file!, token);
            return {
              docType: d.docType,
              title: d.title,
              url: up.url,
              publicId: up.public_id,
              format: up.format ?? undefined,
            };
          })
      );

      const res = await fetch(`${API_URL}/api/customers`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fullName,
          companyName,
          gender: gender || null,
          email,
          status,
          phones: phones.filter((p) => p.phone.trim()),
          addresses: addresses.filter((a) => a.address.trim()),
          documents: uploadedDocs,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || "فشل إضافة العميل");
      }
      router.push(`/crm/customers/${data.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "حدث خطأ غير متوقع");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            تسجيل عميل جديد
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            يمكنك إضافة أكثر من رقم هاتف وأكثر من عنوان وإرفاق مستندات العميل
          </p>
        </div>
        <Link
          href="/crm/customers"
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold"
        >
          العودة للعملاء
        </Link>
      </div>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      <form
        onSubmit={handleSubmit}
        autoComplete="off"
        className="bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-6"
      >
        {/* Basic Info */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              اسم العميل *
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="مثال: أ. طارق منصور"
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
              اسم الشركة / المؤسسة
            </label>
            <input
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="شركة النور للتجارة"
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
              placeholder="client@company.com"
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
              أرقام الهاتف *
            </h2>
            <button
              type="button"
              onClick={() =>
                setPhones((prev) => [...prev, { phone: "", label: "إضافي" }])
              }
              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200"
            >
              ➕ إضافة رقم آخر
            </button>
          </div>

          <div className="space-y-2.5">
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
                  placeholder="01xxxxxxxxx"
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
              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200"
            >
              ➕ إضافة عنوان آخر
            </button>
          </div>

          <div className="space-y-2.5">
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
                  placeholder="المحافظة - المنطقة - الشارع"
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
        </div>

        {/* Customer Documents */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              مستندات العميل (عروض أسعار، صورة شخصية، بطاقة، تفويض، إيصال تحويل بنكي)
            </h2>
            <button
              type="button"
              onClick={() =>
                setPendingDocs((prev) => [
                  ...prev,
                  { docType: "عرض سعر", title: "", file: null },
                ])
              }
              className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 text-xs font-bold"
            >
              📎 إرفاق مستند
            </button>
          </div>

          {pendingDocs.length > 0 && (
            <div className="space-y-2.5">
              {pendingDocs.map((doc, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-2 items-center"
                >
                  <select
                    value={doc.docType}
                    onChange={(e) =>
                      setPendingDocs((prev) =>
                        prev.map((d, i) =>
                          i === idx ? { ...d, docType: e.target.value } : d
                        )
                      )
                    }
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
                  >
                    {CUSTOMER_DOC_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={doc.title}
                    onChange={(e) =>
                      setPendingDocs((prev) =>
                        prev.map((d, i) =>
                          i === idx ? { ...d, title: e.target.value } : d
                        )
                      )
                    }
                    placeholder="وصف مختصر (اختياري)"
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
                  />
                  <FileDropzone
                    hint="PDF, DOC, أو صورة"
                    accept=".pdf,.doc,.docx,image/*"
                    file={doc.file}
                    onFileChange={(f) =>
                      setPendingDocs((prev) =>
                        prev.map((d, i) => (i === idx ? { ...d, file: f } : d))
                      )
                    }
                    compact
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setPendingDocs((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-xs text-red-600 dark:text-red-400 font-bold text-left"
                  >
                    إزالة
                  </button>
                </div>
              ))}
            </div>
          )}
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
            disabled={submitting}
            className="px-6 py-2.5 rounded-xl bg-slate-900 dark:bg-amber-500 hover:bg-slate-800 dark:hover:bg-amber-400 text-white dark:text-slate-950 text-xs font-bold transition disabled:opacity-50"
          >
            {submitting ? "جاري التسجيل والرفع..." : "تسجيل العميل"}
          </button>
        </div>
      </form>
    </main>
  );
}
