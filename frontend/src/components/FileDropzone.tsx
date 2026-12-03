"use client";

import { type ChangeEvent, type DragEvent, useEffect, useId, useState } from "react";
import { ImageLightbox } from "./ImageLightbox";

interface FileDropzoneProps {
  label?: string;
  hint?: string;
  accept?: string;
  file: File | null;
  onFileChange: (file: File | null) => void;
  existingUrl?: string | null;
  externalUrl?: string;
  onExternalUrlChange?: (url: string) => void;
  compact?: boolean;
  required?: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isImageFile(file: File | null, url?: string | null): boolean {
  if (file) return file.type.startsWith("image/");
  if (url) return /\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i.test(url) || url.startsWith("http");
  return false;
}

function isVideoUrl(url?: string | null): boolean {
  if (!url) return false;
  return /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(url);
}

export function FileDropzone({
  label,
  hint,
  accept = "image/*,application/pdf",
  file,
  onFileChange,
  existingUrl,
  externalUrl = "",
  onExternalUrlChange,
  compact = false,
  required = false,
}: FileDropzoneProps) {
  const inputId = useId();
  const [dragging, setDragging] = useState(false);
  const [mode, setMode] = useState<"upload" | "url">(externalUrl ? "url" : "upload");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  useEffect(() => {
    if (!file || !file.type.startsWith("image/")) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function handleDragOver(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    e.stopPropagation();
    setDragging(true);
  }

  function handleDragLeave(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
  }

  function handleDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      if (onExternalUrlChange) onExternalUrlChange("");
      onFileChange(dropped);
    }
  }

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0] ?? null;
    if (picked && onExternalUrlChange) onExternalUrlChange("");
    onFileChange(picked);
  }

  const activeImageSrc = previewUrl || (externalUrl && !isVideoUrl(externalUrl) ? externalUrl : null) || existingUrl || null;
  const showImagePreview = isImageFile(file, activeImageSrc) && Boolean(activeImageSrc);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {label ? (
          <label
            htmlFor={inputId}
            className="block text-xs font-bold text-slate-700 dark:text-slate-300"
          >
            {label}
            {required && <span className="text-red-500 mr-1">*</span>}
          </label>
        ) : (
          <span />
        )}

        {onExternalUrlChange && (
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setMode("upload")}
              className={`px-2.5 py-1 rounded-lg transition ${
                mode === "upload"
                  ? "bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-2xs"
                  : "text-slate-500"
              }`}
            >
              📤 رفع ملف
            </button>
            <button
              type="button"
              onClick={() => setMode("url")}
              className={`px-2.5 py-1 rounded-lg transition ${
                mode === "url"
                  ? "bg-white dark:bg-slate-950 text-indigo-600 dark:text-indigo-400 shadow-2xs"
                  : "text-slate-500"
              }`}
            >
              🔗 رابط خارجي
            </button>
          </div>
        )}
      </div>

      {mode === "url" && onExternalUrlChange ? (
        <div className="rounded-2xl border-2 border-dashed border-indigo-300 dark:border-indigo-800 bg-indigo-50/30 dark:bg-slate-900/60 p-3.5 space-y-2.5">
          <div className="flex items-center gap-2">
            <input
              type="url"
              value={externalUrl}
              onChange={(e) => {
                if (file) onFileChange(null);
                onExternalUrlChange(e.target.value);
              }}
              placeholder="https://example.com/image-or-video..."
              className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
            {externalUrl && (
              <button
                type="button"
                onClick={() => onExternalUrlChange("")}
                className="px-2.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 text-xs font-bold"
              >
                ✕
              </button>
            )}
          </div>
          {externalUrl && isVideoUrl(externalUrl) ? (
            <video src={externalUrl} controls className="w-full h-32 rounded-xl bg-black" />
          ) : externalUrl ? (
            <div className="flex items-center gap-3">
              <img
                src={externalUrl}
                alt="معاينة الرابط"
                onClick={() => setLightboxSrc(externalUrl)}
                className="h-14 w-14 rounded-xl object-cover border border-slate-200 dark:border-slate-700 cursor-zoom-in"
              />
              <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 truncate">
                ✅ رابط خارجي جاهز للحفظ في المكتبة
              </span>
            </div>
          ) : (
            <div className="text-[11px] text-slate-500">
              الصق رابطاً مباشراً لصورة أو فيديو أو مستند ليتم ربطه وحفظه في مكتبة الوسائط.
            </div>
          )}
        </div>
      ) : (
        <label
          htmlFor={inputId}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`group relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed transition-all cursor-pointer select-none ${
            compact ? "p-3.5" : "p-5"
          } ${
            dragging
              ? "border-amber-500 bg-amber-50/70 dark:bg-amber-950/30 scale-[1.01]"
              : file
                ? "border-emerald-400 dark:border-emerald-700 bg-emerald-50/40 dark:bg-emerald-950/20"
                : "border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 hover:border-amber-400 dark:hover:border-amber-600"
          }`}
        >
          <input
            id={inputId}
            type="file"
            accept={accept}
            required={required && !existingUrl && !externalUrl}
            onChange={handleChange}
            className="sr-only"
          />

          {file || existingUrl ? (
            <div className="w-full flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {showImagePreview && activeImageSrc ? (
                  <img
                    src={activeImageSrc}
                    alt="معاينة"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setLightboxSrc(activeImageSrc);
                    }}
                    className="h-12 w-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0 cursor-zoom-in"
                  />
                ) : (
                  <div className="h-12 w-12 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center text-xl shrink-0">
                    📄
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {file ? file.name : "ملف مرفوع مسبقاً"}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {file ? formatBytes(file.size) : "اضغط أو اسحب ملفاً جديداً للاستبدال"}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="px-2.5 py-1 rounded-lg bg-slate-200/80 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                  تغيير
                </span>
                {file && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onFileChange(null);
                    }}
                    className="px-2 py-1 rounded-lg bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400 text-[11px] font-bold hover:bg-red-200 dark:hover:bg-red-900/60"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center text-center gap-1.5 py-1">
              <div
                className={`h-10 w-10 rounded-xl flex items-center justify-center text-lg transition-transform ${
                  dragging
                    ? "bg-amber-500 text-slate-950 scale-110"
                    : "bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                }`}
              >
                {accept.includes("pdf") ? "📎" : accept.includes("video") ? "🎬" : "🖼️"}
              </div>
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                {dragging ? "أفلت الملف هنا الآن" : "اسحب الملف وأفلته هنا أو اضغط للاختيار"}
              </div>
              {hint && <div className="text-[11px] text-slate-400">{hint}</div>}
            </div>
          )}
        </label>
      )}

      <ImageLightbox
        src={lightboxSrc}
        alt={label || "معاينة الصورة"}
        onClose={() => setLightboxSrc(null)}
      />
    </div>
  );
}
