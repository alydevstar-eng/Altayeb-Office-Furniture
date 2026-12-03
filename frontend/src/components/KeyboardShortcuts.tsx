"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/*
 * ✅ SAFE SHORTCUTS — verified against Chrome / Windows bindings
 * ─────────────────────────────────────────────────────────────
 * Ctrl+Shift+S    → البحث الشامل       (آمن — Ctrl+K محجوز في Chrome لشريط العنوان)
 * Ctrl+/          → قائمة الاختصارات   (آمن — لا يستخدمه Chrome)
 * Ctrl+Shift+F    → فاتورة جديدة       (آمن — لا يستخدمه Chrome على Windows)
 * Ctrl+Shift+Q    → عرض أسعار         (آمن على Windows — Chrome يستخدمه Mac فقط)
 * Ctrl+Shift+E    → عميل جديد         (آمن — Chrome لا يربطه بشيء)
 *
 * ❌ REMOVED (were dangerous):
 *   مفاتيح مفردة (n, q, c, /, ?) — تُفعَّل أثناء الكتابة
 *   Alt+key — Windows يستخدمها لقائمة المتصفح
 *   Ctrl+K — محجوز في Chrome لتركيز شريط العنوان
 *   Ctrl+N, Ctrl+Q (Mac), Ctrl+E — محجوزة في Chrome
 */

interface Shortcut {
  keys: string[];
  label: string;
  group: string;
  safe?: boolean;
}

export function KeyboardShortcuts() {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    /* custom event from buttons */
    function onCustomOpen() { setOpen(true); }
    window.addEventListener("altayeb-open-shortcuts", onCustomOpen);

    function onKey(e: KeyboardEvent) {
      /* ── Escape → always close ── */
      if (e.key === "Escape" && open) { setOpen(false); return; }

      /* ── Ctrl+/ → toggle shortcuts list (e.code = "Slash") ── */
      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === "Slash") {
        e.preventDefault();
        setOpen((v) => !v);
        return;
      }

      /* ── Ctrl+Shift+S → بحث شامل (GlobalSearch handles its own listener) ── */
      if (e.ctrlKey && e.shiftKey && !e.altKey && e.code === "KeyS") {
        e.preventDefault();
        setOpen(false); // close shortcuts modal if open
        return;
      }

      /* ── Ctrl+Shift+F → فاتورة مبيعات جديدة ── */
      if (e.ctrlKey && e.shiftKey && !e.altKey && e.code === "KeyF") {
        e.preventDefault();
        router.push("/crm/invoices/new");
        return;
      }

      /* ── Ctrl+Shift+Q → عرض أسعار جديد ── */
      if (e.ctrlKey && e.shiftKey && !e.altKey && e.code === "KeyQ") {
        e.preventDefault();
        router.push("/crm/quotations/new");
        return;
      }

      /* ── Ctrl+Shift+E → عميل جديد ── */
      if (e.ctrlKey && e.shiftKey && !e.altKey && e.code === "KeyE") {
        e.preventDefault();
        router.push("/crm/customers/new");
        return;
      }
    }

    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("altayeb-open-shortcuts", onCustomOpen);
      window.removeEventListener("keydown", onKey);
    };
  }, [router, open]);

  if (!open) return null;

  const shortcuts: Shortcut[] = [
    /* بحث */
    {
      group: "بحث وتنقل",
      keys: ["Ctrl", "Shift", "S"],
      label: "البحث الشامل — عملاء، فواتير، منتجات",
      safe: true,
    },
    {
      group: "بحث وتنقل",
      keys: ["Ctrl", "/"],
      label: "فتح / إغلاق قائمة الاختصارات",
      safe: true,
    },
    /* إنشاء */
    {
      group: "إنشاء جديد",
      keys: ["Ctrl", "Shift", "F"],
      label: "فاتورة مبيعات جديدة",
      safe: true,
    },
    {
      group: "إنشاء جديد",
      keys: ["Ctrl", "Shift", "Q"],
      label: "عرض أسعار جديد",
      safe: true,
    },
    {
      group: "إنشاء جديد",
      keys: ["Ctrl", "Shift", "E"],
      label: "إضافة عميل جديد",
      safe: true,
    },
    /* عام */
    {
      group: "عام",
      keys: ["Esc"],
      label: "إغلاق النوافذ / الإلغاء",
      safe: true,
    },
  ];

  const groups = Array.from(new Set(shortcuts.map((s) => s.group)));

  /* Keyboard key pill */
  const Kbd = ({ k }: { k: string }) => (
    <kbd className="inline-flex items-center justify-center min-w-[1.75rem] h-6 px-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200 shadow-sm shadow-black/10">
      {k}
    </kbd>
  );

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden"
        dir="rtl"
      >
        {/* ── Header ── */}
        <div className="flex items-center justify-between px-6 py-4 bg-gradient-to-l from-amber-50/80 to-white dark:from-slate-800/60 dark:to-slate-900 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-amber-500/15 dark:bg-amber-500/20 flex items-center justify-center text-2xl">
              ⌨️
            </div>
            <div>
              <h2 className="font-extrabold text-slate-900 dark:text-white text-base leading-tight">
                اختصارات لوحة المفاتيح
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {shortcuts.length} اختصار — تعمل في أي مكان بالتطبيق
              </p>
            </div>
          </div>
          <button
            onClick={() => setOpen(false)}
            className="h-8 w-8 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-red-100 dark:hover:bg-red-900/40 text-slate-500 hover:text-red-600 dark:hover:text-red-400 flex items-center justify-center text-sm transition"
          >
            ✕
          </button>
        </div>

        {/* ── Shortcuts list ── */}
        <div className="p-5 space-y-5 max-h-[55vh] overflow-y-auto">
          {groups.map((group) => (
            <div key={group}>
              {/* Group label */}
              <div className="flex items-center gap-2 mb-2">
                <span className="text-[11px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                  {group}
                </span>
                <span className="flex-1 h-px bg-slate-100 dark:bg-slate-800" />
              </div>

              {/* Rows */}
              <div className="space-y-1">
                {shortcuts
                  .filter((s) => s.group === group)
                  .map((s, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between gap-4 px-3 py-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/50 transition"
                    >
                      <span className="text-sm text-slate-700 dark:text-slate-300 flex-1">
                        {s.label}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {s.keys.map((k, ki) => (
                          <span key={ki} className="flex items-center gap-1">
                            <Kbd k={k} />
                            {ki < s.keys.length - 1 && (
                              <span className="text-slate-300 dark:text-slate-600 text-xs font-bold">+</span>
                            )}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          ))}
        </div>

        {/* ── Footer ── */}
        <div className="px-6 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 flex items-center gap-2">
          <span className="text-[11px] text-slate-400 flex items-center gap-1.5">
            اضغط
            <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 font-mono text-[10px] border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300">
              Esc
            </kbd>
            أو
            <kbd className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 font-mono text-[10px] border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300">
              Ctrl+/
            </kbd>
            للإغلاق
          </span>
        </div>
      </div>
    </div>
  );
}
