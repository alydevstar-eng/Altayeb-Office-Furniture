"use client";

import { useState } from "react";
import { API_URL, getStoredToken } from "@/lib/api";
import { exportToExcelCsv, parseCsvText } from "@/lib/export";

export function BulkImportModal({
  type,
  open,
  onClose,
  onSuccess,
}: {
  type: "products" | "customers";
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [fileName, setFileName] = useState("");
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    importedCount: number;
    skippedCount: number;
    errors: { row: number; reason: string }[];
  } | null>(null);

  if (!open) return null;

  const isProducts = type === "products";

  function handleDownloadTemplate() {
    if (isProducts) {
      exportToExcelCsv(
        "products-import-template",
        ["اسم المنتج", "القسم", "سعر البيع", "سعر التكلفة", "ملاحظات"],
        [
          ["مكتب مدير تنفيذي 180 سم", "مكاتب", "14500", "9800", "خشب MDF مستورد"],
          ["كرسي شبكة طبي مريح", "كراسي", "4200", "2700", "ضمان سنة"],
        ],
      );
    } else {
      exportToExcelCsv(
        "customers-import-template",
        ["الاسم", "الهاتف", "الشركة", "البريد الإلكتروني", "العنوان", "الحالة"],
        [
          ["أحمد محمود", "01012345678", "شركة النور للتجارة", "ahmed@example.com", "المقطم - القاهرة", "جديد"],
        ],
      );
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setResult(null);
    setFileName(file.name);

    const text = await file.text();
    const matrix = parseCsvText(text);
    if (matrix.length < 2) {
      setError("الملف يجب أن يحتوي على صف العناوين وصف بيانات واحد على الأقل.");
      setRows([]);
      return;
    }

    const body = matrix.slice(1);
    const mapped: Record<string, string>[] = body.map((cols): Record<string, string> =>
      isProducts
        ? {
            name: cols[0] || "",
            category: cols[1] || "",
            basePrice: cols[2] || "",
            costPrice: cols[3] || "",
            notes: cols[4] || "",
          }
        : {
            fullName: cols[0] || "",
            phone: cols[1] || "",
            companyName: cols[2] || "",
            email: cols[3] || "",
            address: cols[4] || "",
            status: cols[5] || "جديد",
          },
    );
    setRows(mapped);
  }

  async function handleImport() {
    const token = getStoredToken();
    if (!token || rows.length === 0) return;
    setImporting(true);
    setError(null);
    try {
      const endpoint = isProducts
        ? `${API_URL}/api/products/bulk-import`
        : `${API_URL}/api/customers/bulk-import`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ rows }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || "فشل الاستيراد");
      setResult(body);
      if (body.importedCount > 0) onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل الاستيراد");
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-xl w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-black">
            {isProducts ? "📤 استيراد المنتجات من Excel (CSV)" : "📤 استيراد العملاء من Excel (CSV)"}
          </h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600">
            ✕
          </button>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          قم بتحميل النموذج الجاهز، املأه في Excel واحفظه بصيغة <span className="font-bold">CSV UTF-8</span> ثم ارفعه هنا.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="px-4 py-2 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-xs font-bold"
          >
            📥 تحميل نموذج Excel الجاهز
          </button>
          <label className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black cursor-pointer">
            📂 اختيار ملف CSV
            <input type="file" accept=".csv,text/csv" onChange={handleFileSelect} className="hidden" />
          </label>
          {fileName && <span className="text-xs font-bold text-slate-500">{fileName}</span>}
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs font-bold">
            {error}
          </div>
        )}

        {rows.length > 0 && (
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs space-y-2">
            <div className="font-bold">
              تمت قراءة {rows.length} سطر جاهز للاستيراد (معاينة أول 3):
            </div>
            {rows.slice(0, 3).map((r, idx) => (
              <div key={idx} className="text-[11px] text-slate-500 truncate">
                {idx + 1}. {Object.values(r).filter(Boolean).join(" — ")}
              </div>
            ))}
          </div>
        )}

        {result && (
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 text-xs space-y-1.5">
            <div className="font-black text-emerald-700 dark:text-emerald-300">
              ✅ تم استيراد {result.importedCount} سجل بنجاح
              {result.skippedCount > 0 ? ` • تم تخطي ${result.skippedCount}` : ""}
            </div>
            {result.errors.map((er, idx) => (
              <div key={idx} className="text-[11px] text-rose-600 dark:text-rose-400">
                • سطر {er.row}: {er.reason}
              </div>
            ))}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
          >
            إغلاق
          </button>
          <button
            type="button"
            disabled={importing || rows.length === 0}
            onClick={handleImport}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black disabled:opacity-50"
          >
            {importing ? "جاري الاستيراد..." : `✓ استيراد (${rows.length})`}
          </button>
        </div>
      </div>
    </div>
  );
}
