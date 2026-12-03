"use client";

import { useEffect, useMemo, useState } from "react";
import { API_URL, getStoredToken } from "@/lib/api";

interface ImageLightboxProps {
  src: string | null;
  alt?: string;
  fileName?: string;
  onClose: () => void;
}

interface CustomerOption {
  id: number;
  full_name: string;
  phone: string;
  company_name?: string | null;
}

function detectKind(src: string): "pdf" | "video" | "image" {
  const clean = src.split("?")[0].toLowerCase();
  if (clean.endsWith(".pdf") || src.startsWith("data:application/pdf")) {
    return "pdf";
  }
  if (
    clean.endsWith(".mp4") ||
    clean.endsWith(".webm") ||
    clean.endsWith(".mov") ||
    src.startsWith("data:video/")
  ) {
    return "video";
  }
  return "image";
}

function resolveAbsoluteUrl(src: string): string {
  if (/^https?:\/\//i.test(src) || src.startsWith("data:") || src.startsWith("blob:")) {
    return src;
  }
  if (typeof window !== "undefined") {
    return `${window.location.origin}${src.startsWith("/") ? "" : "/"}${src}`;
  }
  return src;
}

async function copyTextSafe(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fall through to execCommand fallback
    }
  }
  if (typeof document !== "undefined") {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
  return false;
}

export function ImageLightbox({
  src,
  alt = "معاينة الملف",
  fileName,
  onClose,
}: ImageLightboxProps) {
  const [zoom, setZoom] = useState(1);
  const [downloading, setDownloading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Internal WhatsApp share panel state
  const [showWaShare, setShowWaShare] = useState(false);
  const [waQuery, setWaQuery] = useState("");
  const [waCustomers, setWaCustomers] = useState<CustomerOption[]>([]);
  const [waPhone, setWaPhone] = useState("");
  const [waCaption, setWaCaption] = useState("");
  const [waSending, setWaSending] = useState(false);

  const kind = useMemo(() => (src ? detectKind(src) : "image"), [src]);

  useEffect(() => {
    setZoom(1);
    setShowWaShare(false);
    setNotice(null);
    setCopied(false);
  }, [src]);

  useEffect(() => {
    if (!src) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [src, onClose]);

  useEffect(() => {
    if (!showWaShare) return;
    const token = getStoredToken();
    if (!token) return;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `${API_URL}/api/whatsapp/customers/search?q=${encodeURIComponent(waQuery.trim())}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (res.ok) {
          const rows = await res.json();
          setWaCustomers(Array.isArray(rows) ? rows : []);
        }
      } catch {
        // ignore search errors
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [showWaShare, waQuery]);

  if (!src) return null;

  const absUrl = resolveAbsoluteUrl(src);
  const resolvedName =
    fileName ||
    src.split("?")[0].split("/").filter(Boolean).pop() ||
    (kind === "pdf" ? "document.pdf" : kind === "video" ? "video.mp4" : "image.png");

  const handleDownload = async () => {
    setDownloading(true);
    setNotice(null);
    try {
      const res = await fetch(absUrl);
      if (!res.ok) throw new Error("fetch_failed");
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = resolvedName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
      setNotice("تم بدء تحميل الملف");
    } catch {
      const a = document.createElement("a");
      a.href = absUrl;
      a.download = resolvedName;
      a.target = "_blank";
      a.rel = "noreferrer";
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyLink = async () => {
    const ok = await copyTextSafe(absUrl);
    if (ok) {
      setCopied(true);
      setNotice("تم نسخ الرابط");
      setTimeout(() => setCopied(false), 2000);
    } else {
      setNotice("تعذر نسخ الرابط");
    }
  };

  const handleSystemShare = async () => {
    setNotice(null);
    if (typeof navigator === "undefined" || !navigator.share) {
      setNotice(
        "المتصفح يمنع قائمة المشاركة على روابط http:// غير المشفرة — افتح النظام عبر https:// أو localhost، أو استخدم زر التحميل / إرسال واتساب",
      );
      return;
    }

    try {
      const res = await fetch(absUrl);
      let blob = await res.blob();
      let outName = resolvedName;
      let outType =
        blob.type ||
        (kind === "pdf"
          ? "application/pdf"
          : kind === "video"
            ? "video/mp4"
            : "image/jpeg");

      // Convert non-JPG/PNG images (e.g. webp/avif) to standard JPEG so Meta Business Suite & Instagram accept them
      if (kind === "image" && outType !== "image/jpeg" && outType !== "image/png") {
        try {
          const bmp = await createImageBitmap(blob);
          const canvas = document.createElement("canvas");
          canvas.width = bmp.width;
          canvas.height = bmp.height;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(bmp, 0, 0);
            const jpgBlob = await new Promise<Blob | null>((resolve) =>
              canvas.toBlob(resolve, "image/jpeg", 0.92),
            );
            if (jpgBlob) {
              blob = jpgBlob;
              outType = "image/jpeg";
              outName = resolvedName.replace(/\.[^.]+$/, "") + ".jpg";
            }
          }
        } catch {
          // keep original blob if canvas conversion fails
        }
      }

      const file = new File([blob], outName, { type: outType });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: alt,
        });
        return;
      }

      // If browser supports Share menu but not files for this type, still open the Share menu with URL
      await navigator.share({
        title: alt,
        text: alt,
        url: absUrl,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      // Fallback: try opening Share menu with URL only if blob fetch failed (e.g. CORS)
      try {
        await navigator.share({
          title: alt,
          text: alt,
          url: absUrl,
        });
      } catch (innerErr) {
        if (innerErr instanceof DOMException && innerErr.name === "AbortError") {
          return;
        }
        setNotice("تعذر فتح قائمة المشاركة في هذا المتصفح");
      }
    }
  };

  const handleShareMeta = async (target: "instagram" | "meta") => {
    const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
    const isAndroid = /Android/i.test(ua);
    const isIOS = /iPhone|iPad|iPod/i.test(ua);

    try {
      if (kind === "image" && navigator.clipboard && "write" in navigator.clipboard && typeof ClipboardItem !== "undefined") {
        try {
          const res = await fetch(absUrl);
          const blob = await res.blob();
          if (blob.type.startsWith("image/png")) {
            await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
          } else {
            await copyTextSafe(absUrl);
          }
        } catch {
          await copyTextSafe(absUrl);
        }
      } else {
        await copyTextSafe(absUrl);
      }
    } catch {
      // ignore clipboard errors
    }

    if (target === "instagram") {
      if (isAndroid) {
        window.location.href =
          "intent://www.instagram.com/#Intent;scheme=https;package=com.instagram.android;S.browser_fallback_url=https%3A%2F%2Fwww.instagram.com%2F;end";
      } else if (isIOS) {
        window.location.href = "instagram://app";
        setTimeout(() => {
          if (!document.hidden) {
            window.open("https://www.instagram.com/", "_blank", "noopener,noreferrer");
          }
        }, 1200);
      } else {
        window.open("https://www.instagram.com/", "_blank", "noopener,noreferrer");
      }
      setNotice("تم نسخ الملف/الرابط وفتح تطبيق Instagram");
      return;
    }

    // Meta Business Suite
    if (isAndroid) {
      window.location.href =
        "intent://business.facebook.com/latest/composer#Intent;scheme=https;package=com.facebook.pages.app;S.browser_fallback_url=https%3A%2F%2Fbusiness.facebook.com%2Flatest%2Fcomposer;end";
    } else if (isIOS) {
      window.location.href = "fb-pma://";
      setTimeout(() => {
        if (!document.hidden) {
          window.open(
            "https://business.facebook.com/latest/composer",
            "_blank",
            "noopener,noreferrer",
          );
        }
      }, 1200);
    } else {
      window.open(
        "https://business.facebook.com/latest/composer",
        "_blank",
        "noopener,noreferrer",
      );
    }
    setNotice("تم نسخ الملف/الرابط وفتح تطبيق Meta Business Suite");
  };

  const handleSendWhatsApp = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) {
      setNotice("سجّل الدخول لإرسال الرسالة عبر واتساب النظام");
      return;
    }
    if (!waPhone.trim()) {
      setNotice("أدخل رقم الهاتف أو اختر عميلاً");
      return;
    }
    setWaSending(true);
    setNotice(null);
    try {
      const res = await fetch(`${API_URL}/api/whatsapp/send`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          phone: waPhone.trim(),
          text: waCaption.trim() || alt,
          mediaUrl: absUrl,
          mediaType: kind === "image" ? "image" : kind === "video" ? "video" : "document",
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || "فشل الإرسال عبر واتساب");
      }
      setNotice("✓ تم إرسال الملف/الصورة عبر واتساب بنجاح");
      setShowWaShare(false);
      setWaCaption("");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "تعذر الإرسال عبر واتساب");
    } finally {
      setWaSending(false);
    }
  };

  return (
    <div
      onClick={onClose}
      dir="rtl"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
    >
      {/* Top Controls Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="mb-3 flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-slate-700 bg-slate-900/95 px-4 py-2 text-xs text-white shadow-xl"
      >
        {kind === "image" && (
          <>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
              className="rounded-full bg-slate-800 px-2.5 py-1 font-bold hover:bg-slate-700"
              title="تصغير"
            >
              −
            </button>
            <span className="min-w-12 text-center font-mono">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
              className="rounded-full bg-slate-800 px-2.5 py-1 font-bold hover:bg-slate-700"
              title="تكبير"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="rounded-full bg-slate-800 px-2.5 py-1 hover:bg-slate-700"
            >
              100%
            </button>
            <span className="mx-1 h-4 w-px bg-slate-700" />
          </>
        )}

        <button
          type="button"
          onClick={handleDownload}
          disabled={downloading}
          className="rounded-full bg-sky-600 px-3 py-1 font-semibold hover:bg-sky-700 disabled:opacity-50"
        >
          {downloading ? "جاري التحميل..." : "⬇️ تحميل"}
        </button>

        <button
          type="button"
          onClick={() => setShowWaShare((v) => !v)}
          className="rounded-full bg-emerald-600 px-3 py-1 font-semibold hover:bg-emerald-700"
        >
          📱 إرسال واتساب
        </button>

        <button
          type="button"
          onClick={() => handleShareMeta("instagram")}
          className="rounded-full bg-pink-600 px-3 py-1 font-semibold hover:bg-pink-700"
        >
          📸 Instagram
        </button>

        <button
          type="button"
          onClick={() => handleShareMeta("meta")}
          className="rounded-full bg-indigo-600 px-3 py-1 font-semibold hover:bg-indigo-700"
        >
          📊 Meta Business
        </button>

        <button
          type="button"
          onClick={handleSystemShare}
          className="rounded-full bg-slate-800 px-3 py-1 hover:bg-slate-700"
        >
          ↗️ مشاركة
        </button>

        <button
          type="button"
          onClick={handleCopyLink}
          className="rounded-full bg-slate-800 px-3 py-1 hover:bg-slate-700"
        >
          {copied ? "✓ تم النسخ" : "🔗 نسخ الرابط"}
        </button>

        <button
          type="button"
          onClick={onClose}
          className="rounded-full bg-red-600 px-3 py-1 font-bold hover:bg-red-700"
        >
          إغلاق ✕
        </button>
      </div>

      {notice && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mb-3 rounded-xl border border-emerald-500/40 bg-emerald-950/90 px-4 py-1.5 text-xs text-emerald-200 shadow"
        >
          {notice}
        </div>
      )}

      {/* Internal WhatsApp Share Drawer */}
      {showWaShare && (
        <form
          onSubmit={handleSendWhatsApp}
          onClick={(e) => e.stopPropagation()}
          className="mb-3 w-full max-w-lg space-y-2.5 rounded-2xl border border-slate-700 bg-slate-900 p-4 text-xs text-white shadow-2xl"
        >
          <div className="flex items-center justify-between font-bold text-emerald-400">
            <span>📱 إرسال الملف / الصورة عبر واتساب النظام</span>
            <button
              type="button"
              onClick={() => setShowWaShare(false)}
              className="text-slate-400 hover:text-white"
            >
              ✕
            </button>
          </div>

          <input
            type="text"
            value={waQuery}
            onChange={(e) => setWaQuery(e.target.value)}
            placeholder="ابحث عن عميل بالاسم أو الرقم..."
            className="w-full rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-white outline-none focus:border-emerald-500"
          />

          {waCustomers.length > 0 && (
            <div className="max-h-28 space-y-1 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 p-1.5">
              {waCustomers.slice(0, 6).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setWaPhone(c.phone)}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-right hover:bg-slate-800 ${
                    waPhone === c.phone ? "bg-emerald-900/50 text-emerald-200" : ""
                  }`}
                >
                  <span>{c.full_name}</span>
                  <span className="font-mono text-[11px] text-slate-400" dir="ltr">
                    {c.phone}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              dir="ltr"
              required
              value={waPhone}
              onChange={(e) => setWaPhone(e.target.value)}
              placeholder="رقم الواتساب (مثال: 2010...)"
              className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-white outline-none focus:border-emerald-500"
            />
            <input
              type="text"
              value={waCaption}
              onChange={(e) => setWaCaption(e.target.value)}
              placeholder="رسالة مرفقة (اختياري)"
              className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-white outline-none focus:border-emerald-500"
            />
          </div>

          <button
            type="submit"
            disabled={waSending}
            className="w-full rounded-xl bg-emerald-600 py-2 font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {waSending ? "جاري الإرسال..." : "إرسال الآن عبر واتساب"}
          </button>
        </form>
      )}

      {/* Preview Container */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[78vh] max-w-[92vw] overflow-auto rounded-2xl border border-slate-700 bg-slate-950/70 p-2"
      >
        {kind === "pdf" ? (
          <iframe
            src={absUrl}
            title={alt}
            className="h-[74vh] w-[85vw] max-w-5xl rounded-xl bg-white"
          />
        ) : kind === "video" ? (
          <video
            src={absUrl}
            controls
            className="max-h-[74vh] w-auto max-w-[88vw] rounded-xl bg-black"
          />
        ) : (
          <img
            src={absUrl}
            alt={alt}
            style={{
              transform: `scale(${zoom})`,
              transformOrigin: "center center",
            }}
            className="max-h-[74vh] w-auto rounded-xl object-contain transition-transform duration-150"
          />
        )}
      </div>
    </div>
  );
}
