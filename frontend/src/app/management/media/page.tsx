"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { ImageLightbox } from "@/components/ImageLightbox";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  getMediaViewUrl,
  getStoredToken,
} from "@/lib/api";

interface MediaAsset {
  id: number;
  public_id: string;
  url: string;
  resource_type: string;
  format: string | null;
  bytes: number | null;
  created_at: string;
  usage_type?: string | null;
  employee_id?: number | null;
  employee_name?: string | null;
  employee_username?: string | null;
}

function formatBytes(bytes: number | null): string {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function MediaManagementPage() {
  const router = useRouter();
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MediaAsset | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [extUrl, setExtUrl] = useState("");
  const [extType, setExtType] = useState<"auto" | "image" | "video" | "raw">("auto");
  const [addingExt, setAddingExt] = useState(false);

  const loadMedia = useCallback(async () => {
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
      if (meRes.ok) {
        const me: Employee = await meRes.json();
        if (me.roleKey !== "gm") {
          router.replace("/workspace");
          return;
        }
      }

      const res = await fetch(`${API_URL}/api/media`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        throw new Error("تعذر تحميل قائمة الوسائط من Cloudinary");
      }
      setAssets(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ في الاتصال");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadMedia();
  }, [loadMedia]);

  async function handleConfirmDelete() {
    const token = getStoredToken();
    if (!token || !deleteTarget) return;

    setDeleting(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(
        `${API_URL}/api/media?publicId=${encodeURIComponent(deleteTarget.public_id)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || "فشل حذف الملف من Cloudinary");
      }
      setSuccess(`تم حذف الملف "${deleteTarget.public_id}" نهائياً من Cloudinary وقاعدة البيانات.`);
      setDeleteTarget(null);
      await loadMedia();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حذف الملف");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-block px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 mb-2">
            صلاحيات المدير العام فقط (GM)
          </span>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            إدارة الوسائط والملفات (Cloudinary)
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            استعراض جميع الصور والملفات المرفوعة والتحكم في حذفها نهائياً
          </p>
        </div>
        <button
          onClick={() => void loadMedia()}
          className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-bold transition"
        >
          تحديث القائمة
        </button>
      </div>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />
      <AlertBanner type="success" message={success} onDismiss={() => setSuccess(null)} />

      {/* Add External Link to Media Library */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const token = getStoredToken();
          if (!token || !extUrl.trim()) return;
          setAddingExt(true);
          setError(null);
          setSuccess(null);
          try {
            const res = await fetch(`${API_URL}/api/media/external`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                url: extUrl.trim(),
                resourceType: extType === "auto" ? undefined : extType,
              }),
            });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(d.message || "تعذر إضافة الرابط الخارجي");
            setExtUrl("");
            setSuccess("تمت إضافة الرابط الخارجي إلى مكتبة الوسائط بنجاح");
            await loadMedia();
          } catch (err) {
            setError(err instanceof Error ? err.message : "خطأ");
          } finally {
            setAddingExt(false);
          }
        }}
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center gap-2.5"
      >
        <input
          type="url"
          required
          value={extUrl}
          onChange={(e) => setExtUrl(e.target.value)}
          placeholder="🔗 أضف رابط صورة أو فيديو أو مستند خارجي (https://...) لحفظه في مكتبة الوسائط"
          className="flex-1 min-w-[240px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
        />
        <select
          value={extType}
          onChange={(e) => setExtType(e.target.value as "auto" | "image" | "video" | "raw")}
          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-bold"
        >
          <option value="auto">تلقائي</option>
          <option value="image">صورة</option>
          <option value="video">فيديو</option>
          <option value="raw">مستند / PDF</option>
        </select>
        <button
          type="submit"
          disabled={addingExt}
          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black disabled:opacity-60"
        >
          {addingExt ? "جاري الحفظ..." : "➕ إضافة للمكتبة"}
        </button>
      </form>

      {loading ? (
        <div className="bg-white dark:bg-slate-900 p-10 rounded-2xl border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500 dark:text-slate-400">
          جاري تحميل الوسائط...
        </div>
      ) : assets.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 p-10 rounded-2xl border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500 dark:text-slate-400">
          لا توجد وسائط مرفوعة على Cloudinary حتى الآن.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {assets.map((asset) => {
            const isImage = asset.resource_type === "image" && asset.format !== "pdf";
            return (
              <div
                key={asset.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden flex flex-col justify-between"
              >
                <div className="h-44 bg-slate-100 dark:bg-slate-950 flex items-center justify-center overflow-hidden border-b border-slate-200 dark:border-slate-800">
                  {isImage ? (
                    <button
                      type="button"
                      onClick={() => setLightboxSrc(asset.url)}
                      className="w-full h-full group relative"
                      title="اضغط للتكبير"
                    >
                      <img
                        src={asset.url}
                        alt={asset.public_id}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                      <span className="absolute bottom-2 left-2 px-2 py-1 rounded-lg bg-black/70 text-white text-[10px] font-bold">
                        🔍 تكبير
                      </span>
                    </button>
                  ) : (
                    <div className="text-center space-y-2 p-4">
                      <div className="text-3xl">📄</div>
                      <div className="text-xs font-bold uppercase text-slate-600 dark:text-slate-300">
                        {asset.format || asset.resource_type}
                      </div>
                    </div>
                  )}
                </div>

                <div className="p-4 space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                        {asset.usage_type || "مرفق"}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatBytes(asset.bytes)}
                      </span>
                    </div>

                    {asset.employee_id && asset.employee_name ? (
                      <Link
                        href={`/hr/employees/${asset.employee_id}`}
                        className="block text-xs font-bold text-slate-800 dark:text-slate-100 hover:text-amber-600 dark:hover:text-amber-400 transition"
                      >
                        👤 {asset.employee_name} (@{asset.employee_username})
                      </Link>
                    ) : (
                      <div className="text-xs text-slate-400">
                        غير مرتبط بموظف حالياً
                      </div>
                    )}

                    <div
                      className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate"
                      title={asset.public_id}
                    >
                      {asset.public_id}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <a
                      href={getMediaViewUrl(asset.url)}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold transition"
                    >
                      فتح / معاينة ↗
                    </a>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(asset)}
                      className="px-3 py-1.5 rounded-lg bg-red-600/10 hover:bg-red-600 text-red-600 dark:text-red-400 hover:text-white text-xs font-bold transition"
                    >
                      حذف نهائي
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ImageLightbox src={lightboxSrc} onClose={() => setLightboxSrc(null)} />
      <ConfirmDeleteModal
        open={deleteTarget !== null}
        title="حذف الملف نهائياً من Cloudinary"
        message={
          deleteTarget
            ? `سيتم حذف "${deleteTarget.public_id}" نهائياً من Cloudinary وإزالته من أي موظف مرتبط به. هل تريد المتابعة؟`
            : ""
        }
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </main>
  );
}
