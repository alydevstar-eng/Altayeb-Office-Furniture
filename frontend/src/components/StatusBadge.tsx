"use client";

/** شارات الحالة الموحدة لكل أنواع البيانات في النظام */

/* ─── فواتير ─── */
export const INVOICE_STATUS: Record<string, { label: string; cls: string }> = {
  draft:          { label: "مسودة",         cls: "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300" },
  confirmed:      { label: "مؤكدة",         cls: "bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300" },
  partially_paid: { label: "مدفوعة جزئياً", cls: "bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300" },
  paid:           { label: "مدفوعة",        cls: "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300" },
  delivered:      { label: "مُسلّمة",       cls: "bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300" },
  cancelled:      { label: "ملغاة",         cls: "bg-red-100 dark:bg-red-950 text-red-600 dark:text-red-300" },
};

/* ─── عملاء ─── */
export const CUSTOMER_STATUS: Record<string, { label: string; cls: string }> = {
  "جديد":          { label: "جديد",         cls: "bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300" },
  "قيد المتابعة":  { label: "قيد المتابعة", cls: "bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300" },
  "تم التعاقد":    { label: "تم التعاقد",   cls: "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300" },
  "مؤجل":          { label: "مؤجل",         cls: "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400" },
  "ملغي":          { label: "ملغي",         cls: "bg-red-100 dark:bg-red-950 text-red-600 dark:text-red-300" },
};

/* ─── مخزون ─── */
export const STOCK_STATUS: Record<string, { label: string; cls: string }> = {
  "متوفر": { label: "متوفر", cls: "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300" },
  "عجز":   { label: "منخفض", cls: "bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300" },
  "نفد":   { label: "نفد",   cls: "bg-red-100 dark:bg-red-950 text-red-600 dark:text-red-300" },
};

/* ─── تحويلات المخزن ─── */
export const TRANSFER_STATUS: Record<string, { label: string; cls: string }> = {
  pending:    { label: "قيد الانتظار", cls: "bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300" },
  dispatched: { label: "تم الإرسال",  cls: "bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300" },
  received:   { label: "تم الاستلام", cls: "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300" },
  cancelled:  { label: "ملغي",        cls: "bg-red-100 dark:bg-red-950 text-red-600 dark:text-red-300" },
};

/* ─── مكوّن Badge عام ─── */
interface StatusBadgeProps {
  label: string;
  cls: string;
  size?: "xs" | "sm";
  dot?: boolean;
}

export function StatusBadge({ label, cls, size = "xs", dot = false }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full font-bold ${
        size === "xs" ? "px-2.5 py-0.5 text-[11px]" : "px-3 py-1 text-xs"
      } ${cls}`}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70 shrink-0" />}
      {label}
    </span>
  );
}

/* ─── Badge مريح جاهز لكل نوع ─── */
export function InvoiceStatusBadge({ status }: { status: string }) {
  const s = INVOICE_STATUS[status] ?? { label: status, cls: "bg-slate-100 text-slate-600" };
  return <StatusBadge label={s.label} cls={s.cls} dot />;
}

export function CustomerStatusBadge({ status }: { status: string }) {
  const s = CUSTOMER_STATUS[status] ?? { label: status, cls: "bg-slate-100 text-slate-600" };
  return <StatusBadge label={s.label} cls={s.cls} dot />;
}

export function StockStatusBadge({ status }: { status: string }) {
  const s = STOCK_STATUS[status] ?? { label: status, cls: "bg-slate-100 text-slate-600" };
  return <StatusBadge label={s.label} cls={s.cls} dot />;
}

export function TransferStatusBadge({ status }: { status: string }) {
  const s = TRANSFER_STATUS[status] ?? { label: status, cls: "bg-slate-100 text-slate-600" };
  return <StatusBadge label={s.label} cls={s.cls} dot />;
}
