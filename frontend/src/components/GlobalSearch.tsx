"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { API_URL, getStoredToken } from "@/lib/api";

interface SearchResult {
  type: "customer" | "invoice" | "product" | "employee";
  id: number;
  title: string;
  subtitle: string;
  href: string;
  icon: string;
  badge?: string;
  badgeCls?: string;
}

export function GlobalSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // فتح بـ Ctrl+Shift+S (آمن — Ctrl+K محجوز في Chrome)
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === "KeyS") {
        e.preventDefault();
        setOpen((v) => !v);
      }
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Focus على input عند الفتح
  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 50);
      setQuery("");
      setResults([]);
      setSelected(0);
    }
  }, [open]);

  const search = useCallback(async (q: string) => {
    if (q.trim().length < 2) {
      setResults([]);
      return;
    }
    const token = getStoredToken();
    if (!token) return;
    setLoading(true);
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const encoded = encodeURIComponent(q.trim());

      const [custRes, invRes, prodRes] = await Promise.allSettled([
        fetch(`${API_URL}/api/customers?search=${encoded}`, { headers }),
        fetch(`${API_URL}/api/invoices?search=${encoded}`, { headers }),
        fetch(`${API_URL}/api/products?search=${encoded}`, { headers }),
      ]);

      const all: SearchResult[] = [];

      if (custRes.status === "fulfilled" && custRes.value.ok) {
        const data = await custRes.value.json();
        (Array.isArray(data) ? data : []).slice(0, 4).forEach(
          (c: { id: number; fullName?: string; name?: string; phone?: string; salesRepName?: string; status?: string }) => {
            all.push({
              type: "customer",
              id: c.id,
              title: c.fullName || c.name || "",
              subtitle: c.phone ? `📞 ${c.phone}` : (c.salesRepName ? `👤 ${c.salesRepName}` : "عميل"),
              href: `/crm/customers/${c.id}`,
              icon: "👥",
              badge: c.status,
              badgeCls: "bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300",
            });
          }
        );
      }

      if (invRes.status === "fulfilled" && invRes.value.ok) {
        const data = await invRes.value.json();
        (Array.isArray(data) ? data : []).slice(0, 4).forEach(
          (inv: { id: number; invoiceNumber?: string; customerName?: string; totalAmount?: number; status?: string }) => {
            all.push({
              type: "invoice",
              id: inv.id,
              title: inv.invoiceNumber || `فاتورة #${inv.id}`,
              subtitle: inv.customerName ? `${inv.customerName} — ${Number(inv.totalAmount || 0).toLocaleString()} ج.م` : "",
              href: `/crm/invoices/${inv.id}`,
              icon: "🧾",
              badge: inv.status === "paid" ? "مدفوعة" : inv.status === "draft" ? "مسودة" : inv.status === "partially_paid" ? "جزئي" : inv.status,
              badgeCls: inv.status === "paid"
                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                : inv.status === "partially_paid"
                  ? "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                  : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
            });
          }
        );
      }

      if (prodRes.status === "fulfilled" && prodRes.value.ok) {
        const data = await prodRes.value.json();
        (Array.isArray(data) ? data : []).slice(0, 3).forEach(
          (p: { id: number; name?: string; categoryName?: string; basePrice?: number }) => {
            all.push({
              type: "product",
              id: p.id,
              title: p.name || `منتج #${p.id}`,
              subtitle: p.categoryName ? `📦 ${p.categoryName}${p.basePrice ? ` — ${Number(p.basePrice).toLocaleString()} ج.م` : ""}` : "",
              href: `/catalog/products/${p.id}`,
              icon: "🪑",
            });
          }
        );
      }

      setResults(all);
      setSelected(0);
    } finally {
      setLoading(false);
    }
  }, []);

  function handleQueryChange(val: string) {
    setQuery(val);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => void search(val), 280);
  }

  function navigate(href: string) {
    setOpen(false);
    router.push(href);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelected((s) => Math.min(s + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelected((s) => Math.max(s - 1, 0));
    } else if (e.key === "Enter" && results[selected]) {
      navigate(results[selected].href);
    }
  }

  const quickLinks = [
    { href: "/crm/invoices/new", label: "فاتورة جديدة", icon: "🧾" },
    { href: "/crm/customers/new", label: "عميل جديد", icon: "👥" },
    { href: "/catalog/products", label: "كتالوج المنتجات", icon: "🪑" },
    { href: "/inventory", label: "المخازن", icon: "🏭" },
  ];

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[200] flex items-start justify-center pt-[8vh] px-4" onClick={() => setOpen(false)}>
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />

      {/* Modal */}
      <div
        className="relative z-10 w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Input */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200 dark:border-slate-700">
          <span className="text-lg shrink-0">{loading ? "⏳" : "🔍"}</span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="ابحث في العملاء، الفواتير، المنتجات..."
            className="flex-1 bg-transparent text-slate-900 dark:text-white text-sm font-medium outline-none placeholder:text-slate-400"
          />
          <kbd
            onClick={() => setOpen(false)}
            className="cursor-pointer px-1.5 py-0.5 rounded text-[10px] bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 font-mono"
          >
            Esc
          </kbd>
        </div>

        {/* Results */}
        {results.length > 0 ? (
          <ul className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {results.map((r, i) => (
              <li key={`${r.type}-${r.id}`}>
                <button
                  type="button"
                  onClick={() => navigate(r.href)}
                  className={`w-full flex items-center gap-3 px-4 py-3 text-right transition ${
                    i === selected
                      ? "bg-amber-50 dark:bg-amber-950/40"
                      : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  }`}
                >
                  <span className="text-xl shrink-0">{r.icon}</span>
                  <div className="flex-1 min-w-0 text-right">
                    <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {r.title}
                    </div>
                    {r.subtitle && (
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {r.subtitle}
                      </div>
                    )}
                  </div>
                  {r.badge && (
                    <span className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold ${r.badgeCls}`}>
                      {r.badge}
                    </span>
                  )}
                  <span className="text-slate-300 dark:text-slate-600 text-xs shrink-0">←</span>
                </button>
              </li>
            ))}
          </ul>
        ) : query.length >= 2 && !loading ? (
          <div className="px-4 py-8 text-center text-sm text-slate-400">
            لا توجد نتائج لـ &quot;{query}&quot;
          </div>
        ) : (
          /* Quick Links عند عدم وجود بحث */
          <div className="px-4 py-3">
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wide mb-2">
              وصول سريع
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {quickLinks.map((l) => (
                <button
                  key={l.href}
                  type="button"
                  onClick={() => navigate(l.href)}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-slate-700 dark:text-slate-200 text-xs font-semibold transition text-right"
                >
                  <span>{l.icon}</span>
                  <span>{l.label}</span>
                </button>
              ))}
            </div>
            <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-3 text-[11px] text-slate-400">
              <span><kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono">↑↓</kbd> تنقل</span>
              <span><kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono">↵</kbd> فتح</span>
              <span><kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono">Esc</kbd> إغلاق</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
