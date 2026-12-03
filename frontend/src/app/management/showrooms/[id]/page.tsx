"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { type FormEvent, Suspense, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { FileDropzone } from "@/components/FileDropzone";
import { SearchableSelect } from "@/components/SearchableSelect";
import {
  API_URL,
  clearStoredAuth,
  getMediaViewUrl,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";

interface ShowroomDetail {
  showroom: {
    id: number;
    name: string;
    address: string;
    phone: string | null;
    secondaryPhone: string | null;
    locationUrl: string | null;
    notes: string | null;
    employeesCount: number;
    documentsCount: number;
  };
  documents: {
    id: number;
    docType: string;
    title: string;
    url: string;
    format: string | null;
    createdAt: string;
  }[];
  employees: {
    id: number;
    employeeCode: string | null;
    fullName: string;
    role: string;
  }[];
}

function ShowroomDetailContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<ShowroomDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [docTitle, setDocTitle] = useState("");
  const [docType, setDocType] = useState("عقد معرض");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const [deleteDocId, setDeleteDocId] = useState<number | null>(null);
  const [deletingDoc, setDeletingDoc] = useState(false);

  async function loadDetail() {
    const token = getStoredToken();
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/org/showrooms/${params.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error("تعذر تحميل تفاصيل المعرض");
      setData(await res.json());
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
    void loadDetail();
  }, [params.id, router]);

  async function handleAddDocument(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token || !docFile || !docTitle.trim()) return;

    setUploading(true);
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
      if (!upRes.ok) throw new Error("فشل رفع الملف");
      const media = await upRes.json();

      const res = await fetch(
        `${API_URL}/api/org/showrooms/${params.id}/documents`,
        {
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
        },
      );
      if (!res.ok) throw new Error("فشل حفظ العقد/المستند");
      setDocTitle("");
      setDocFile(null);
      setSuccess("تمت إضافة العقد / المستند للمعرض بنجاح.");
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل رفع المستند");
    } finally {
      setUploading(false);
    }
  }

  async function handleDeleteDoc() {
    const token = getStoredToken();
    if (!token || !deleteDocId) return;
    setDeletingDoc(true);
    try {
      const res = await fetch(
        `${API_URL}/api/org/showrooms/${params.id}/documents/${deleteDocId}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!res.ok) throw new Error("فشل حذف المستند");
      setDeleteDocId(null);
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حذف المستند");
      setDeleteDocId(null);
    } finally {
      setDeletingDoc(false);
    }
  }

  if (loading) {
    return (
      <main className="max-w-4xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
        جاري تحميل تفاصيل المعرض...
      </main>
    );
  }

  if (!data) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-16 space-y-4">
        <AlertBanner type="error" message={error || "المعرض غير موجود"} />
        <Link href="/management/showrooms" className="text-sm font-bold text-amber-600">
          ← العودة للمعارض
        </Link>
      </main>
    );
  }

  const { showroom, documents, employees } = data;

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            🏢 {showroom.name}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            📍 {showroom.address}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/management/showrooms"
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
          >
            ← المعارض
          </Link>
          <Link
            href={`/management/showrooms/${showroom.id}/edit`}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
          >
            تعديل البيانات
          </Link>
        </div>
      </div>

      {error && <AlertBanner type="error" message={error} />}
      {success && <AlertBanner type="success" message={success} />}

      {/* Details Card */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">رقم الهاتف الأساسي</div>
          <div className="font-bold text-slate-900 dark:text-white mt-1">
            {showroom.phone || "غير مسجل"}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">هاتف إضافي</div>
          <div className="font-bold text-slate-900 dark:text-white mt-1">
            {showroom.secondaryPhone || "غير مسجل"}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">الموظفون بالمعرض</div>
          <div className="font-bold text-amber-600 dark:text-amber-400 mt-1">
            {showroom.employeesCount} موظف
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">اللوكيشن</div>
          <div className="mt-1">
            {showroom.locationUrl ? (
              <a
                href={showroom.locationUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
              >
                🗺️ فتح على الخريطة ↗
              </a>
            ) : (
              <span className="text-xs text-slate-400">غير مضاف</span>
            )}
          </div>
        </div>
      </section>

      {showroom.notes && (
        <section className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300">
          <div className="text-xs font-bold text-slate-400 mb-1">ملاحظات المعرض</div>
          {showroom.notes}
        </section>
      )}

      {/* Contracts & Documents */}
      <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          عقود ومستندات المعرض ({documents.length})
        </h2>

        <form
          onSubmit={handleAddDocument}
          className="space-y-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              required
              placeholder="اسم العقد أو المستند..."
              className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
            />
            <SearchableSelect
              value={docType}
              onChange={setDocType}
              searchPlaceholder="🔍 ابحث بنوع المستند..."
              options={[
                { value: "عقد معرض", label: "عقد معرض / إيجار" },
                { value: "رخصة", label: "رخصة / تصريح" },
                { value: "مرافق", label: "إيصال مرافق" },
                { value: "أخرى", label: "مستند آخر" },
              ]}
            />
          </div>
          <FileDropzone
            hint="اسحب ملف العقد (PDF أو صورة) هنا"
            accept="image/*,application/pdf"
            file={docFile}
            onFileChange={setDocFile}
            required
            compact
          />
          <button
            type="submit"
            disabled={uploading}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold"
          >
            {uploading ? "جاري الرفع..." : "➕ رفع وإضافة"}
          </button>
        </form>

        {documents.length === 0 ? (
          <p className="text-xs text-slate-400">
            لا توجد عقود أو مستندات مرفوعة لهذا المعرض حتى الآن.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {documents.map((d) => (
              <div
                key={d.id}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    {d.title}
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
                    onClick={() => setDeleteDocId(d.id)}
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

      {/* Showroom Employees */}
      <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          موظفو المعرض ({employees.length})
        </h2>
        {employees.length === 0 ? (
          <p className="text-xs text-slate-400">لا يوجد موظفون مسجلون في هذا المعرض.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {employees.map((e) => (
              <Link
                key={e.id}
                href={`/hr/employees/${e.id}`}
                className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-100 dark:hover:bg-amber-950/50 text-xs font-semibold text-slate-800 dark:text-slate-200 transition"
              >
                {e.fullName} ({e.role})
              </Link>
            ))}
          </div>
        )}
      </section>

      <ConfirmDeleteModal
        open={deleteDocId !== null}
        title="حذف المستند"
        message="هل أنت متأكد من حذف هذا العقد / المستند؟"
        loading={deletingDoc}
        onConfirm={() => void handleDeleteDoc()}
        onCancel={() => setDeleteDocId(null)}
      />
    </main>
  );
}

export default function ShowroomDetailPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-4xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <ShowroomDetailContent />
    </Suspense>
  );
}
