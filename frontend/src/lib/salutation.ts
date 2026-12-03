export type CustomerGender = "male" | "female" | null | undefined;

export function formatCustomerDisplayName(
  name: string,
  gender?: CustomerGender,
): string {
  const trimmed = (name || "").trim();
  if (!trimmed) return "";
  if (gender === "female") return `أستاذة / ${trimmed}`;
  if (gender === "male") return `أستاذ / ${trimmed}`;
  return trimmed;
}

export function getCustomerGenderLabel(gender?: CustomerGender): {
  label: string;
  icon: string;
  badgeCls: string;
} | null {
  if (gender === "female") {
    return {
      label: "أنثى",
      icon: "👩",
      badgeCls:
        "bg-pink-50 text-pink-700 border-pink-200 dark:bg-pink-950/50 dark:text-pink-300 dark:border-pink-800/60",
    };
  }
  if (gender === "male") {
    return {
      label: "ذكر",
      icon: "👨",
      badgeCls:
        "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/60",
    };
  }
  return null;
}

export function getCustomerSignatureLabel(gender?: CustomerGender): string {
  return gender === "female" ? "توقيع العميلة بالاستلام" : "توقيع العميل بالاستلام";
}

export function getCustomerGreeting(
  name: string,
  gender?: CustomerGender,
): string {
  const display = formatCustomerDisplayName(name, gender);
  if (gender === "female") {
    return `نتشرف بخدمتكِ ${display}، ونسعد دائماً بثقتكِ في شركة الطيب للأثاث المكتبي.`;
  }
  if (gender === "male") {
    return `نتشرف بخدمتك ${display}، ونسعد دائماً بثقتك في شركة الطيب للأثاث المكتبي.`;
  }
  return `نتشرف بخدمتكم، ونسعد دائماً بثقتكم في شركة الطيب للأثاث المكتبي.`;
}
