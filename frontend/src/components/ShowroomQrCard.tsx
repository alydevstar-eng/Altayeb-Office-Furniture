"use client";

import Link from "next/link";
import QRCode from "qrcode";
import { useEffect, useState } from "react";

interface QrVariantOption {
  sku: string | null;
  label: string;
  price: number;
}

export function ShowroomQrCard({
  entityType,
  title,
  code,
  basePrice,
  publicToken,
  qrScanCount = 0,
  variants = [],
}: {
  entityType: "product" | "bundle";
  title: string;
  code: string | null;
  basePrice: number | null;
  publicToken?: string;
  qrScanCount?: number;
  variants?: QrVariantOption[];
}) {
  const [selectedSku, setSelectedSku] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const selectedVariant = variants.find((v) => v.sku && v.sku === selectedSku);
  const displayPrice = selectedVariant?.price ?? basePrice ?? 0;
  const displayCode = selectedVariant?.sku || code || "";

  const relativePath = publicToken
    ? `/show/${entityType}/${publicToken}${
        selectedSku ? `?v=${encodeURIComponent(selectedSku)}` : ""
      }`
    : "";

  useEffect(() => {
    if (!relativePath || typeof window === "undefined") return;
    const fullUrl = `${window.location.origin}${relativePath}`;
    QRCode.toDataURL(fullUrl, {
      width: 320,
      margin: 2,
      color: { dark: "#0f172a", light: "#ffffff" },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(null));
  }, [relativePath]);

  if (!publicToken) return null;

  function handleCopy() {
    if (typeof window === "undefined") return;
    navigator.clipboard.writeText(`${window.location.origin}${relativePath}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleDownloadPng() {
    if (!qrDataUrl) return;
    const link = document.createElement("a");
    link.href = qrDataUrl;
    link.download = `qr-${displayCode || entityType}.png`;
    link.click();
  }

  function handlePrintTag() {
    if (!qrDataUrl || typeof window === "undefined") return;
    const win = window.open("", "_blank", "width=460,height=600");
    if (!win) return;
    win.document.write(`
      <!doctype html>
      <html lang="ar" dir="rtl">
      <head>
        <meta charset="utf-8" />
        <title>بطاقة عرض — ${title}</title>
        <style>
          body { font-family: Tahoma, Arial, sans-serif; margin: 0; padding: 20px; background: #fff; color: #0f172a; }
          .tag { border: 2px solid #0f172a; border-radius: 16px; padding: 20px; text-align: center; max-width: 340px; margin: 0 auto; }
          .brand { font-size: 13px; font-weight: bold; color: #b45309; margin-bottom: 6px; }
          .title { font-size: 20px; font-weight: 900; margin: 6px 0; }
          .sub { font-size: 12px; color: #475569; margin-bottom: 10px; }
          .price { font-size: 24px; font-weight: 900; background: #0f172a; color: #fbbf24; padding: 8px 14px; border-radius: 10px; display: inline-block; margin: 10px 0; }
          .qr { width: 190px; height: 190px; margin: 10px auto; display: block; }
          .hint { font-size: 11px; color: #64748b; margin-top: 6px; }
          @media print { body { padding: 0; } }
        </style>
      </head>
      <body>
        <div class="tag">
          <div class="brand">شركة الطيب للأثاث المكتبي</div>
          <div class="title">${title}</div>
          <div class="sub">${selectedVariant ? `${selectedVariant.label} • ` : ""}${displayCode}</div>
          <div class="price">${Number(displayPrice).toLocaleString("en-US")} ج.م</div>
          <img class="qr" src="${qrDataUrl}" alt="QR" />
          <div class="hint">امسح الكود بكاميرا الموبايل لمشاهدة كل الألوان والمقاسات والتفاصيل</div>
        </div>
        <script>window.onload = function(){ window.print(); };</script>
      </body>
      </html>
    `);
    win.document.close();
  }

  return (
    <section className="no-print bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col md:flex-row items-center justify-between gap-5">
      <div className="space-y-3 flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
            📱 رمز QR للمعرض والكتالوج
          </h2>
          <span className="px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-xs font-bold">
            👁️ {qrScanCount} مسحة حقيقية
          </span>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          عند مسح الكود يفتح للعميل صفحة عرض تفاعلية بالأسعار والمتغيرات وروابط الواتساب والمعارض.
        </p>

        {variants.length > 0 && (
          <div className="max-w-xs">
            <label className="block text-[11px] font-bold text-slate-500 mb-1">
              تخصيص QR لمتغير محدد (اختياري):
            </label>
            <select
              value={selectedSku}
              onChange={(e) => setSelectedSku(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold"
            >
              <option value="">الرابط العام (يعرض كل المتغيرات)</option>
              {variants
                .filter((v) => v.sku)
                .map((v, idx) => (
                  <option key={`${v.sku}-${idx}`} value={v.sku!}>
                    {v.label} ({v.sku}) — {v.price.toLocaleString("en-US")} ج.م
                  </option>
                ))}
            </select>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={handlePrintTag}
            className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-black shadow-xs hover:opacity-90 transition"
          >
            🖨️ طباعة بطاقة المعرض (Price Tag)
          </button>
          <button
            type="button"
            onClick={handleDownloadPng}
            className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold hover:bg-slate-200 dark:hover:bg-slate-700 transition"
          >
            📥 تحميل QR (PNG)
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="px-3.5 py-2 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-xs font-bold"
          >
            {copied ? "✅ تم النسخ" : "🔗 نسخ الرابط"}
          </button>
          <Link
            href={relativePath}
            target="_blank"
            className="px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold"
          >
            🌐 معاينة صفحة العميل
          </Link>
        </div>
      </div>

      {qrDataUrl && (
        <div className="shrink-0 p-3 rounded-2xl bg-white border border-slate-200 shadow-xs text-center">
          <img src={qrDataUrl} alt="QR Code" className="h-32 w-32" />
          <div className="text-[10px] font-mono font-bold text-slate-600 mt-1">
            {displayCode || "QR"}
          </div>
        </div>
      )}
    </section>
  );
}
