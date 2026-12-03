export function exportToExcelCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>,
): void {
  if (typeof window === "undefined") return;

  const escapeCell = (val: string | number | boolean | null | undefined): string => {
    if (val === null || val === undefined) return "";
    const str = String(val).replace(/\r?\n/g, " ");
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    headers.map(escapeCell).join(","),
    ...rows.map((r) => r.map(escapeCell).join(",")),
  ];

  // UTF-8 BOM ensures Arabic text renders properly in Microsoft Excel
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const safeName = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  link.href = url;
  link.setAttribute("download", safeName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const DELIVERY_LABELS: Record<string, string> = {
  pending: "قيد الانتظار",
  preparing: "جاري التجهيز",
  shipped: "تم الشحن",
  out_for_delivery: "خرج للتوصيل",
  delivered: "تم التسليم",
  cancelled: "ملغي التوصيل",
};

export function normalizeWhatsAppPhone(phone?: string | null): string | null {
  if (!phone) return null;
  let digits = phone.replace(/[^\d]/g, "");
  if (!digits) return null;
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else if (digits.startsWith("0") && digits.length === 11) {
    // Egyptian local mobile format e.g. 010xxxxxxxx -> 2010xxxxxxxx
    digits = `2${digits}`;
  }
  return digits.length >= 8 ? digits : null;
}

export function buildWhatsAppInvoiceUrl(params: {
  phone?: string | null;
  customerName: string;
  customerGender?: "male" | "female" | null;
  invoiceNumber: string;
  totalAmount: number;
  remainingAmount?: number;
  deliveryStatus?: string | null;
  publicUrl?: string | null;
}): string {
  const normalizedPhone = normalizeWhatsAppPhone(params.phone);
  const deliveryText = params.deliveryStatus
    ? DELIVERY_LABELS[params.deliveryStatus] || params.deliveryStatus
    : null;
  const isFemale = params.customerGender === "female";
  const prefix = isFemale ? "أستاذة" : params.customerGender === "male" ? "أستاذ" : "أ/";

  const lines = [
    `أهلاً بحضرتك${isFemale ? "ِ" : ""} ${prefix} ${params.customerName} 🌿`,
    `نتشرف في *شركة الطيب للأثاث المكتبي* بمشاركة تفاصيل فاتورتك${isFemale ? "ِ" : ""}:`,
    `• رقم الفاتورة: *${params.invoiceNumber}*`,
    `• الإجمالي: *${Number(params.totalAmount || 0).toLocaleString("en-US")} ج.م*`,
  ];

  if (params.remainingAmount !== undefined && Number(params.remainingAmount) > 0) {
    lines.push(
      `• المتبقي: *${Number(params.remainingAmount).toLocaleString("en-US")} ج.م*`,
    );
  }
  if (deliveryText) {
    lines.push(`• حالة التوصيل الحالية: *${deliveryText}*`);
  }
  if (params.publicUrl) {
    lines.push(
      ``,
      `يمكنك استعراض الفاتورة، متابعة حالة التوصيل، وتقييم الخدمة من خلال الرابط التالي:`,
      params.publicUrl,
    );
  }

  const text = encodeURIComponent(lines.join("\n"));
  return normalizedPhone
    ? `https://wa.me/${normalizedPhone}?text=${text}`
    : `https://wa.me/?text=${text}`;
}

export function parseCsvText(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === "," || ch === ";") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && next === "\n") i++;
      row.push(cell.trim());
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c !== "")) rows.push(row);
  return rows;
}
