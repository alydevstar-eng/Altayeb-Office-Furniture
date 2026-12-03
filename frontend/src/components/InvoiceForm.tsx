"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { SearchableSelect } from "@/components/SearchableSelect";
import {
  API_URL,
  type CurrentRateResponse,
  type Employee,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";
import CurrencySelector from "@/components/CurrencySelector";

export interface CustomBundleComponent {
  productId: number;
  variantId?: number | null;
  productName: string;
  variantSku?: string | null;
  color?: string | null;
  leatherColor?: string | null;
  dimensions?: string | null;
  quantity: number;
}

export interface InvoiceLineItem {
  itemType: "product" | "bundle";
  productId?: number | null;
  variantId?: number | null;
  bundleId?: number | null;
  bundleVariantId?: number | null;
  itemTitle: string;
  itemSku?: string | null;
  quantity: number;
  unitPrice: number;
  baseEgpPrice?: number;
  isCustomBundle?: boolean;
  customComponents?: CustomBundleComponent[];
}

export interface InvoiceInitialData {
  id: number;
  customerId: number;
  employeeId: number | null;
  warehouseId?: number | null;
  deductedFromStock?: boolean;
  invoiceDate: string;
  deliveryDate: string | null;
  status: string;
  discountType: "amount" | "percent";
  discountValue: number;
  taxRate: number;
  deliveryFee: number;
  paidAmount: number;
  notes: string | null;
  deliveryStatus?: string;
  deliveryNotes?: string | null;
  deliveryAttachments?: {
    url: string;
    publicId?: string | null;
    caption?: string | null;
  }[];
  currency?: "EGP" | "USD";
  rateSnapshot?: number | null;
  items: (InvoiceLineItem & { components?: CustomBundleComponent[] })[];
}

interface CustomerOption {
  id: number;
  fullName: string;
  phone: string;
  companyName: string | null;
}

interface WarehouseOption {
  id: number;
  code: string | null;
  name: string;
}

interface ProductSummary {
  id: number;
  name: string;
  productCode: string | null;
  basePrice: number | null;
}

interface ProductVariantOption {
  id: number;
  sku: string | null;
  color: string | null;
  leatherColor: string | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  price: number;
}

interface BundleSummary {
  id: number;
  name: string;
  bundleCode: string | null;
  bundlePrice: number;
}

interface BundleVariantOption {
  id: number;
  sku: string | null;
  title: string;
  bundlePrice: number;
  items?: {
    productId: number;
    variantId: number | null;
    productName: string;
    variantSku: string | null;
    color: string | null;
    leatherColor: string | null;
    lengthCm: number | null;
    widthCm: number | null;
    heightCm: number | null;
    quantity: number;
  }[];
}

export function InvoiceForm({
  mode,
  documentMode = "invoice",
  initialData,
}: {
  mode: "create" | "edit";
  documentMode?: "invoice" | "quotation";
  initialData?: InvoiceInitialData;
}) {
  const isQuotation = documentMode === "quotation";
  const router = useRouter();
  const searchParams = useSearchParams();
  const preselectedCustomerId = searchParams.get("customerId");
  const [me, setMe] = useState<Employee | null>(null);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [bundles, setBundles] = useState<BundleSummary[]>([]);

  const [customerId, setCustomerId] = useState(
    initialData ? String(initialData.customerId) : "",
  );
  const [employeeId, setEmployeeId] = useState(
    initialData?.employeeId ? String(initialData.employeeId) : "",
  );
  const [warehouseId, setWarehouseId] = useState(
    initialData?.warehouseId ? String(initialData.warehouseId) : "",
  );
  const [deductStock, setDeductStock] = useState(false);
  const [invoiceDate, setInvoiceDate] = useState(
    initialData?.invoiceDate || "",
  );
  const [deliveryDate, setDeliveryDate] = useState(
    initialData?.deliveryDate || "",
  );
  const [status, setStatus] = useState(
    initialData?.status || (isQuotation ? "sent" : "confirmed"),
  );
  const [discountType, setDiscountType] = useState<"amount" | "percent">(
    initialData?.discountType || "amount",
  );
  const [discountValue, setDiscountValue] = useState(
    String(initialData?.discountValue ?? 0),
  );
  const [taxRate, setTaxRate] = useState(String(initialData?.taxRate ?? 0));
  const [deliveryFee, setDeliveryFee] = useState(
    String(initialData?.deliveryFee ?? 0),
  );
  const [paidAmount, setPaidAmount] = useState(
    String(initialData?.paidAmount ?? 0),
  );
  const [notes, setNotes] = useState(initialData?.notes || "");
  const [deliveryStatus, setDeliveryStatus] = useState(
    initialData?.deliveryStatus || "pending",
  );
  const [deliveryNotes, setDeliveryNotes] = useState(
    initialData?.deliveryNotes || "",
  );
  const [deliveryAttachments, setDeliveryAttachments] = useState<
    { url: string; publicId?: string | null; caption?: string | null }[]
  >(initialData?.deliveryAttachments || []);
  const [uploadingDeliveryPhoto, setUploadingDeliveryPhoto] = useState(false);
  const [items, setItems] = useState<InvoiceLineItem[]>(() =>
    (initialData?.items || []).map((it) => ({
      ...it,
      customComponents: it.customComponents || it.components || [],
    })),
  );

  // Quick Add Product / Bundle / Custom Set Picker
  const [pickerTab, setPickerTab] = useState<"product" | "bundle">("product");
  const [selProductId, setSelProductId] = useState("");
  const [prodVariants, setProdVariants] = useState<ProductVariantOption[]>([]);
  const [selProdVariantId, setSelProdVariantId] = useState("");

  const [selBundleId, setSelBundleId] = useState("");
  const [bundleVariants, setBundleVariants] = useState<BundleVariantOption[]>(
    [],
  );
  const [selBundleVariantId, setSelBundleVariantId] = useState("");
  const [addQty, setAddQty] = useState("1");

  // Inline Custom Set Editor state
  const [editingCustomIdx, setEditingCustomIdx] = useState<number | null>(null);
  const [compProdId, setCompProdId] = useState("");
  const [compVariants, setCompVariants] = useState<ProductVariantOption[]>([]);
  const [compVarId, setCompVarId] = useState("");
  const [compQty, setCompQty] = useState("1");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currency, setCurrency] = useState<"EGP" | "USD">(
    initialData?.currency || "EGP",
  );
  const [currentRateData, setCurrentRateData] = useState<CurrentRateResponse | null>(null);
  const [itemsCurrency, setItemsCurrency] = useState<"EGP" | "USD">(
    initialData?.currency || "EGP",
  );

  function handleCurrencyChange(
    cur: "EGP" | "USD",
    rateData: CurrentRateResponse | null,
  ) {
    setCurrency(cur);
    setCurrentRateData(rateData);

    if (cur === "USD" && rateData && itemsCurrency !== "USD") {
      const rate = rateData.record.adjustedRate;
      setItems((prev) =>
        prev.map((it) => {
          const baseEgp = it.baseEgpPrice ?? it.unitPrice;
          return {
            ...it,
            baseEgpPrice: baseEgp,
            unitPrice: Math.ceil(baseEgp / rate),
          };
        }),
      );
      setItemsCurrency("USD");
    } else if (cur === "EGP" && itemsCurrency !== "EGP") {
      const lastRate = currentRateData?.record.adjustedRate || 1;
      setItems((prev) =>
        prev.map((it) => ({
          ...it,
          unitPrice:
            it.baseEgpPrice !== undefined
              ? it.baseEgpPrice
              : Math.round(it.unitPrice * lastRate),
        })),
      );
      setItemsCurrency("EGP");
    }
  }

  const isManagerOrGm = me?.roleKey === "gm" || me?.roleKey === "sales_manager";

  useEffect(() => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    setMe(user);
    if (!initialData && preselectedCustomerId && !customerId) {
      setCustomerId(preselectedCustomerId);
    }
    if (!initialData && !employeeId) {
      setEmployeeId(String(user.id));
    }
    if (!initialData && !invoiceDate) {
      setInvoiceDate(new Date().toISOString().slice(0, 10));
    }

    Promise.all([
      fetch(`${API_URL}/api/customers`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      fetch(`${API_URL}/api/products`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      fetch(`${API_URL}/api/products/bundles`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      fetch(`${API_URL}/api/inventory/warehouses`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      user.roleKey === "gm" || user.roleKey === "sales_manager"
        ? fetch(`${API_URL}/api/employees`, {
            headers: { Authorization: `Bearer ${token}` },
          })
        : Promise.resolve(null),
    ]).then(async ([custRes, prodRes, bunRes, whRes, empRes]) => {
      if (custRes.ok) setCustomers(await custRes.json());
      if (prodRes.ok) setProducts(await prodRes.json());
      if (bunRes.ok) setBundles(await bunRes.json());
      if (whRes.ok) setWarehouses(await whRes.json());
      if (empRes && empRes.ok) setEmployees(await empRes.json());
    });
  }, [employeeId, initialData, invoiceDate, router]);

  async function fetchProductVariants(pid: string) {
    if (!pid) return [];
    const token = getStoredToken();
    if (!token) return [];
    const res = await fetch(`${API_URL}/api/products/${pid}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return [];
    const json = await res.json();
    return (json.variants || []) as ProductVariantOption[];
  }

  async function handleSelectProduct(pid: string) {
    setSelProductId(pid);
    setSelProdVariantId("");
    setProdVariants(await fetchProductVariants(pid));
  }

  async function handleSelectCompProduct(pid: string) {
    setCompProdId(pid);
    setCompVarId("");
    setCompVariants(await fetchProductVariants(pid));
  }

  async function handleSelectBundle(bid: string) {
    setSelBundleId(bid);
    setSelBundleVariantId("");
    setBundleVariants([]);
    if (!bid) return;
    const token = getStoredToken();
    if (!token) return;
    const res = await fetch(`${API_URL}/api/products/bundles/${bid}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const json = await res.json();
      setBundleVariants(json.variants || []);
    }
  }

  function handleAddLineItem() {
    const qty = Math.max(1, Math.round(Number(addQty || 1)));
    if (pickerTab === "product") {
      const prod = products.find((p) => String(p.id) === selProductId);
      if (!prod) {
        setError("يرجى اختيار منتج أولاً");
        return;
      }
      if (prodVariants.length > 0 && !selProdVariantId) {
        setError("يرجى اختيار متغير المنتج");
        return;
      }
      const v = prodVariants.find((vr) => String(vr.id) === selProdVariantId);
      const vLabel = v
        ? [
            v.color ? `اللون: ${v.color}` : null,
            v.leatherColor ? `الجلد: ${v.leatherColor}` : null,
            v.lengthCm || v.widthCm || v.heightCm
              ? `المقاس: ${v.lengthCm ?? "-"}×${v.widthCm ?? "-"}×${v.heightCm ?? "-"} سم`
              : null,
          ]
            .filter(Boolean)
            .join(" • ")
        : "";
      const egpPrice = Number(v ? v.price : prod.basePrice ?? 0);
      const unitPrice =
        currency === "USD" && currentRateData
          ? Math.ceil(egpPrice / currentRateData.record.adjustedRate)
          : egpPrice;
      setItems((prev) => [
        ...prev,
        {
          itemType: "product",
          productId: prod.id,
          variantId: v ? v.id : null,
          itemTitle: vLabel ? `${prod.name} (${vLabel})` : prod.name,
          itemSku: v?.sku || prod.productCode,
          quantity: qty,
          unitPrice,
          baseEgpPrice: egpPrice,
        },
      ]);
      setSelProductId("");
      setSelProdVariantId("");
      setProdVariants([]);
      setAddQty("1");
    } else {
      const bun = bundles.find((b) => String(b.id) === selBundleId);
      if (!bun) {
        setError("يرجى اختيار طقم أولاً");
        return;
      }
      if (bundleVariants.length > 0 && !selBundleVariantId) {
        setError("يرجى اختيار متغير الطقم");
        return;
      }
      const bv = bundleVariants.find(
        (vr) => String(vr.id) === selBundleVariantId,
      );
      const defaultComps: CustomBundleComponent[] = (bv?.items || []).map(
        (ci) => ({
          productId: ci.productId,
          variantId: ci.variantId,
          productName: ci.productName,
          variantSku: ci.variantSku,
          color: ci.color,
          leatherColor: ci.leatherColor,
          dimensions:
            ci.lengthCm || ci.widthCm || ci.heightCm
              ? `${ci.lengthCm ?? "-"}×${ci.widthCm ?? "-"}×${ci.heightCm ?? "-"} سم`
              : null,
          quantity: ci.quantity,
        }),
      );
      const egpPrice = Number(bv ? bv.bundlePrice : bun.bundlePrice ?? 0);
      const unitPrice =
        currency === "USD" && currentRateData
          ? Math.ceil(egpPrice / currentRateData.record.adjustedRate)
          : egpPrice;
      setItems((prev) => [
        ...prev,
        {
          itemType: "bundle",
          bundleId: bun.id,
          bundleVariantId: bv ? bv.id : null,
          itemTitle: bv ? `${bun.name} — ${bv.title}` : bun.name,
          itemSku: bv?.sku || bun.bundleCode,
          quantity: qty,
          unitPrice,
          baseEgpPrice: egpPrice,
          isCustomBundle: false,
          customComponents: defaultComps,
        },
      ]);
      setSelBundleId("");
      setSelBundleVariantId("");
      setBundleVariants([]);
      setAddQty("1");
    }
    setError(null);
  }

  function handleAddEmptyCustomSet() {
    setItems((prev) => {
      const nextIdx = prev.length;
      setEditingCustomIdx(nextIdx);
      return [
        ...prev,
        {
          itemType: "bundle",
          bundleId: null,
          bundleVariantId: null,
          itemTitle: "طقم مكتبي مخصص",
          itemSku: `CUSTOM-${Date.now().toString().slice(-4)}`,
          quantity: 1,
          unitPrice: 0,
          isCustomBundle: true,
          customComponents: [],
        },
      ];
    });
  }

  async function openCustomEditor(idx: number) {
    if (editingCustomIdx === idx) {
      setEditingCustomIdx(null);
      return;
    }
    const target = items[idx];
    if (
      target.itemType === "bundle" &&
      (!target.customComponents || target.customComponents.length === 0) &&
      target.bundleId
    ) {
      const token = getStoredToken();
      if (token) {
        const res = await fetch(
          `${API_URL}/api/products/bundles/${target.bundleId}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (res.ok) {
          const json = await res.json();
          const bv = (json.variants || []).find(
            (v: BundleVariantOption) => v.id === target.bundleVariantId,
          );
          if (bv?.items) {
            const comps: CustomBundleComponent[] = bv.items.map((ci: any) => ({
              productId: ci.productId,
              variantId: ci.variantId,
              productName: ci.productName,
              variantSku: ci.variantSku,
              color: ci.color,
              leatherColor: ci.leatherColor,
              dimensions:
                ci.lengthCm || ci.widthCm || ci.heightCm
                  ? `${ci.lengthCm ?? "-"}×${ci.widthCm ?? "-"}×${ci.heightCm ?? "-"} سم`
                  : null,
              quantity: ci.quantity,
            }));
            setItems((prev) =>
              prev.map((row, i) =>
                i === idx ? { ...row, customComponents: comps } : row,
              ),
            );
          }
        }
      }
    }
    setEditingCustomIdx(idx);
  }

  function markAsCustomSet(
    idx: number,
    updater: (comps: CustomBundleComponent[]) => CustomBundleComponent[],
  ) {
    setItems((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const nextComps = updater(row.customComponents || []);
        const baseSku = row.itemSku?.replace(/^CUSTOM-/, "") || "SET";
        const nextTitle = row.itemTitle.includes("(مخصص)")
          ? row.itemTitle
          : `${row.itemTitle} (مخصص)`;
        return {
          ...row,
          isCustomBundle: true,
          itemTitle: nextTitle,
          itemSku: `CUSTOM-${baseSku}`,
          customComponents: nextComps,
        };
      }),
    );
  }

  function handleAddCustomComponent(idx: number) {
    const prod = products.find((p) => String(p.id) === compProdId);
    if (!prod) return;
    if (compVariants.length > 0 && !compVarId) {
      setError("يرجى اختيار متغير المكون");
      return;
    }
    const v = compVariants.find((vr) => String(vr.id) === compVarId);
    const qty = Math.max(1, Math.round(Number(compQty || 1)));
    const newComp: CustomBundleComponent = {
      productId: prod.id,
      variantId: v ? v.id : null,
      productName: prod.name,
      variantSku: v?.sku || prod.productCode,
      color: v?.color || null,
      leatherColor: v?.leatherColor || null,
      dimensions:
        v && (v.lengthCm || v.widthCm || v.heightCm)
          ? `${v.lengthCm ?? "-"}×${v.widthCm ?? "-"}×${v.heightCm ?? "-"} سم`
          : null,
      quantity: qty,
    };
    markAsCustomSet(idx, (comps) => [...comps, newComp]);
    setCompProdId("");
    setCompVarId("");
    setCompVariants([]);
    setCompQty("1");
    setError(null);
  }

  const calc = useMemo(() => {
    const subtotal = items.reduce(
      (s, it) => s + Number(it.quantity || 0) * Number(it.unitPrice || 0),
      0,
    );
    const dv = Math.max(0, Number(discountValue || 0));
    const rawDiscount =
      discountType === "percent" ? (subtotal * Math.min(100, dv)) / 100 : dv;
    const discountAmount = Math.min(subtotal, rawDiscount);
    const afterDiscount = Math.max(0, subtotal - discountAmount);
    const tr = Math.max(0, Math.min(100, Number(taxRate || 0)));
    const taxAmount = (afterDiscount * tr) / 100;
    const deliv = Math.max(0, Number(deliveryFee || 0));
    const totalAmount = afterDiscount + taxAmount + deliv;
    const paid = Math.max(0, Math.min(totalAmount, Number(paidAmount || 0)));
    const remainingAmount = Math.max(0, totalAmount - paid);
    return {
      subtotal,
      discountAmount,
      taxAmount,
      deliv,
      totalAmount,
      paid,
      remainingAmount,
    };
  }, [items, discountType, discountValue, taxRate, deliveryFee, paidAmount]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    if (!customerId) {
      setError("يرجى اختيار العميل");
      return;
    }
    if (items.length === 0) {
      setError("يرجى إضافة منتج أو طقم واحد على الأقل");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const endpoint = isQuotation ? "quotations" : "invoices";
      const url =
        mode === "create"
          ? `${API_URL}/api/${endpoint}`
          : `${API_URL}/api/${endpoint}/${initialData!.id}`;
      const payload = isQuotation
        ? {
            customerId: Number(customerId),
            employeeId: employeeId ? Number(employeeId) : undefined,
            warehouseId: warehouseId ? Number(warehouseId) : null,
            quotationDate: invoiceDate || undefined,
            validUntil: deliveryDate || null,
            status,
            discountType,
            discountValue: Number(discountValue || 0),
            taxRate: Number(taxRate || 0),
            deliveryFee: Number(deliveryFee || 0),
            notes,
            items,
            currency,
          }
        : {
            customerId: Number(customerId),
            employeeId: employeeId ? Number(employeeId) : undefined,
            warehouseId: warehouseId ? Number(warehouseId) : null,
            deductStock: Boolean(warehouseId && deductStock),
            invoiceDate,
            deliveryDate: deliveryDate || null,
            status,
            discountType,
            discountValue: Number(discountValue || 0),
            taxRate: Number(taxRate || 0),
            deliveryFee: Number(deliveryFee || 0),
            paidAmount: Number(paidAmount || 0),
            notes,
            deliveryStatus,
            deliveryNotes,
            deliveryAttachments,
            items,
            currency,
          };
      const res = await fetch(url, {
        method: mode === "create" ? "POST" : "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok)
        throw new Error(
          body.message || (isQuotation ? "فشل حفظ عرض السعر" : "فشل حفظ الفاتورة"),
        );
      const savedId = isQuotation
        ? body.quotation?.id || initialData?.id
        : body.invoice?.id || initialData?.id;
      router.push(isQuotation ? `/crm/quotations/${savedId}` : `/crm/invoices/${savedId}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isQuotation
            ? "فشل حفظ عرض السعر"
            : "فشل حفظ الفاتورة",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      {/* Currency selector — on create mode; read-only badge on edit mode */}
      {mode === "create" ? (
        <section className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <h2 className="text-base font-black text-slate-900 dark:text-white mb-4">
            0. عملة {isQuotation ? "عرض السعر" : "الفاتورة"}
          </h2>
          <CurrencySelector
            value={currency}
            onChange={handleCurrencyChange}
            disabled={saving}
          />
          {currency === "USD" && currentRateData && (
            <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
              ⚠️ الأسعار المُدخلة بالدولار — سيتم تحويل الإجمالي إلى الجنيه تلقائياً عند الحفظ بمعدل{" "}
              <strong>{currentRateData.record.adjustedRate.toFixed(2)} ج.م / $</strong>
            </p>
          )}
        </section>
      ) : (
        <section className="bg-white dark:bg-slate-900 px-5 py-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-500">عملة المستند:</span>
            {currency === "USD" ? (
              <span className="font-black bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 px-2.5 py-1 rounded-full">
                🇺🇸 دولار أمريكي (USD)
              </span>
            ) : (
              <span className="font-black bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-2.5 py-1 rounded-full">
                🇪🇬 جنيه مصري (EGP)
              </span>
            )}
          </div>
          {currency === "USD" && initialData?.rateSnapshot && (
            <span className="text-amber-600 dark:text-amber-400 font-bold">
              💱 سعر الصرف المثبّت: {Number(initialData.rateSnapshot).toFixed(2)} ج.م / $
            </span>
          )}
        </section>
      )}

      {/* Customer, Employee, Warehouse & Dates */}
      <section className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
        <h2 className="text-base font-black text-slate-900 dark:text-white">
          1. بيانات العميل والمخزن والتواريخ
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
              العميل *
            </label>
            <SearchableSelect
              value={customerId}
              onChange={setCustomerId}
              options={customers.map((c) => ({
                value: String(c.id),
                label: c.fullName,
                subLabel: [c.phone, c.companyName].filter(Boolean).join(" • "),
              }))}
              placeholder="ابحث واختر العميل..."
            />
          </div>

          {isManagerOrGm && (
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                موظف المبيعات المسؤول
              </label>
              <SearchableSelect
                value={employeeId}
                onChange={setEmployeeId}
                options={employees.map((e) => ({
                  value: String(e.id),
                  label: e.fullName,
                  subLabel: e.role,
                }))}
                placeholder="اختر الموظف..."
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
              المخزن المصروف منه (اختياري)
            </label>
            <SearchableSelect
              value={warehouseId}
              onChange={setWarehouseId}
              options={[
                { value: "", label: "بدون ربط بمخزن محدد" },
                ...warehouses.map((w) => ({
                  value: String(w.id),
                  label: w.name,
                  subLabel: w.code || undefined,
                })),
              ]}
              placeholder="اختر المخزن..."
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
              {isQuotation ? "حالة عرض السعر" : "حالة الفاتورة"}
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-bold text-slate-900 dark:text-white"
            >
              {isQuotation ? (
                <>
                  <option value="draft">📝 مسودة</option>
                  <option value="sent">📤 مرسل للعميل</option>
                  <option value="approved">✅ موافق عليه</option>
                  <option value="rejected">⛔ مرفوض</option>
                  <option value="expired">⌛ منتهي الصلاحية</option>
                </>
              ) : (
                <>
                  <option value="draft">📝 مسودة</option>
                  <option value="confirmed">✅ مؤكدة</option>
                  <option value="partially_paid">💵 مدفوعة جزئياً</option>
                  <option value="paid">💎 مدفوعة بالكامل</option>
                  <option value="delivered">🚚 تم التسليم</option>
                  <option value="cancelled">⛔ ملغاة</option>
                </>
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
              {isQuotation
                ? "تاريخ عرض السعر *"
                : "تاريخ إنشاء الفاتورة (قابل للتعديل) *"}
            </label>
            <input
              type="date"
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
              {isQuotation
                ? "صالح حتى (تاريخ الانتهاء)"
                : "تاريخ التوصيل المتوقع"}
            </label>
            <input
              type="date"
              value={deliveryDate}
              onChange={(e) => setDeliveryDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>
        </div>

        {!isQuotation && warehouseId && (
          <div className="pt-2">
            {initialData?.deductedFromStock ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                ✅ تم صرف كميات هذه الفاتورة من المخزن مسبقاً
              </span>
            ) : (
              <label className="inline-flex items-center gap-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={deductStock}
                  onChange={(e) => setDeductStock(e.target.checked)}
                  className="h-4 w-4 accent-emerald-600"
                />
                <span>
                  خصم كميات المنتجات ومكونات الأطقم تلقائياً من المخزن المختار عند الحفظ
                </span>
              </label>
            )}
          </div>
        )}
      </section>

      {/* Line Items Builder */}
      <section className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-black text-slate-900 dark:text-white">
            2. بنود الفاتورة (منتجات وأطقم مخصصة)
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPickerTab("product")}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition ${
                pickerTab === "product"
                  ? "bg-amber-500 text-slate-950"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              }`}
            >
              🪑 إضافة منتج
            </button>
            <button
              type="button"
              onClick={() => setPickerTab("bundle")}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition ${
                pickerTab === "bundle"
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              }`}
            >
              🎁 إضافة طقم
            </button>
            <button
              type="button"
              onClick={handleAddEmptyCustomSet}
              className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition"
            >
              🛠️ تجميع طقم مخصص جديد
            </button>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          {pickerTab === "product" ? (
            <>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">
                  المنتج
                </label>
                <SearchableSelect
                  value={selProductId}
                  onChange={(v) => void handleSelectProduct(v)}
                  options={products.map((p) => ({
                    value: String(p.id),
                    label: p.name,
                    subLabel: p.productCode || undefined,
                  }))}
                  placeholder="اختر المنتج..."
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">
                  المتغير
                </label>
                <SearchableSelect
                  value={selProdVariantId}
                  onChange={setSelProdVariantId}
                  options={prodVariants.map((v) => ({
                    value: String(v.id),
                    label:
                      [v.color, v.leatherColor].filter(Boolean).join(" / ") ||
                      `متغير #${v.id}`,
                    subLabel: `${Number(v.price).toLocaleString()} ج.م`,
                  }))}
                  placeholder={
                    prodVariants.length > 0
                      ? "اختر المتغير..."
                      : "بدون متغيرات"
                  }
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">
                  الطقم
                </label>
                <SearchableSelect
                  value={selBundleId}
                  onChange={(v) => void handleSelectBundle(v)}
                  options={bundles.map((b) => ({
                    value: String(b.id),
                    label: b.name,
                    subLabel: b.bundleCode || undefined,
                  }))}
                  placeholder="اختر الطقم..."
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">
                  متغير الطقم
                </label>
                <SearchableSelect
                  value={selBundleVariantId}
                  onChange={setSelBundleVariantId}
                  options={bundleVariants.map((bv) => ({
                    value: String(bv.id),
                    label: bv.title,
                    subLabel: `${Number(bv.bundlePrice).toLocaleString()} ج.م`,
                  }))}
                  placeholder="اختر متغير الطقم..."
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">
              الكمية
            </label>
            <input
              type="number"
              min={1}
              value={addQty}
              onChange={(e) => setAddQty(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-bold text-slate-900 dark:text-white"
            />
          </div>

          <button
            type="button"
            onClick={handleAddLineItem}
            className="py-2.5 px-4 rounded-xl bg-slate-900 dark:bg-amber-500 hover:bg-slate-800 dark:hover:bg-amber-400 text-white dark:text-slate-950 font-black text-xs sm:text-sm transition"
          >
            ➕ إدراج للفاتورة
          </button>
        </div>

        {items.length === 0 ? (
          <div className="p-6 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
            لم يتم إضافة أي بنود للفاتورة بعد.
          </div>
        ) : (
          <div className="space-y-3">
            {items.map((it, idx) => (
              <div
                key={idx}
                className="p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-3"
              >
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                  <div className="md:col-span-5 space-y-1">
                    {it.itemType === "bundle" ? (
                      <input
                        type="text"
                        value={it.itemTitle}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, itemTitle: e.target.value } : row,
                            ),
                          )
                        }
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-bold"
                      />
                    ) : (
                      <div className="font-bold text-sm text-slate-900 dark:text-white">
                        {it.itemTitle}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold ${
                          it.isCustomBundle
                            ? "bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300"
                            : it.itemType === "bundle"
                              ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                              : "bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300"
                        }`}
                      >
                        {it.isCustomBundle
                          ? "طقم مخصص"
                          : it.itemType === "bundle"
                            ? "طقم"
                            : "منتج"}
                      </span>
                      {it.itemSku && (
                        <span className="font-mono text-slate-400">
                          {it.itemSku}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-[10px] text-slate-400 mb-0.5">
                      الكمية
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={it.quantity}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? {
                                  ...row,
                                  quantity: Math.max(1, Number(e.target.value || 1)),
                                }
                              : row,
                          ),
                        )
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-[10px] text-slate-400 mb-0.5">
                      سعر الوحدة ({currency === "USD" ? "$" : "ج.م"})
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={it.unitPrice}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? {
                                  ...row,
                                  unitPrice: Math.max(0, Number(e.target.value || 0)),
                                  baseEgpPrice:
                                    currency === "EGP"
                                      ? Math.max(0, Number(e.target.value || 0))
                                      : row.baseEgpPrice,
                                }
                              : row,
                          ),
                        )
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
                    />
                  </div>

                  <div className="md:col-span-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="font-black text-sm text-emerald-600 dark:text-emerald-400">
                      {(it.quantity * it.unitPrice).toLocaleString()} {currency === "USD" ? "$" : "ج.م"}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {it.itemType === "bundle" && (
                        <button
                          type="button"
                          onClick={() => void openCustomEditor(idx)}
                          className="px-2.5 py-1.5 rounded-lg bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 text-xs font-bold hover:bg-purple-200 transition"
                        >
                          🛠️ تخصيص المكونات
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setItems((prev) => prev.filter((_, i) => i !== idx));
                          if (editingCustomIdx === idx) setEditingCustomIdx(null);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 text-xs font-bold"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                </div>

                {/* Inline Custom Set Component Editor */}
                {it.itemType === "bundle" && editingCustomIdx === idx && (
                  <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-purple-300 dark:border-purple-800 space-y-3">
                    <div className="text-xs font-black text-purple-700 dark:text-purple-300">
                      🛠️ تخصيص مكونات الطقم (حذف / تعديل كمية / إضافة بديل):
                    </div>

                    {(it.customComponents || []).length === 0 ? (
                      <p className="text-xs text-slate-400">
                        لا توجد مكونات مضافة لهذا الطقم المخصص بعد.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {(it.customComponents || []).map((comp, cIdx) => (
                          <div
                            key={cIdx}
                            className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div className="font-bold text-slate-800 dark:text-slate-200">
                              {comp.productName}{" "}
                              <span className="text-[11px] font-normal text-slate-500">
                                {[comp.color, comp.leatherColor, comp.dimensions]
                                  .filter(Boolean)
                                  .join(" • ")}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                min={1}
                                value={comp.quantity}
                                onChange={(e) =>
                                  markAsCustomSet(idx, (comps) =>
                                    comps.map((c, j) =>
                                      j === cIdx
                                        ? {
                                            ...c,
                                            quantity: Math.max(
                                              1,
                                              Number(e.target.value || 1),
                                            ),
                                          }
                                        : c,
                                    ),
                                  )
                                }
                                className="w-16 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  markAsCustomSet(idx, (comps) =>
                                    comps.filter((_, j) => j !== cIdx),
                                  )
                                }
                                className="px-2 py-1 rounded-lg bg-red-50 dark:bg-red-950/50 text-red-600 text-xs font-bold"
                              >
                                حذف
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Add replacement / extra component */}
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-400 mb-1">
                          إضافة / استبدال بمنتج
                        </label>
                        <SearchableSelect
                          value={compProdId}
                          onChange={(v) => void handleSelectCompProduct(v)}
                          options={products.map((p) => ({
                            value: String(p.id),
                            label: p.name,
                            subLabel: p.productCode || undefined,
                          }))}
                          placeholder="اختر منتج..."
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-400 mb-1">
                          متغير المكون
                        </label>
                        <SearchableSelect
                          value={compVarId}
                          onChange={setCompVarId}
                          options={compVariants.map((v) => ({
                            value: String(v.id),
                            label:
                              [v.color, v.leatherColor].filter(Boolean).join(" / ") ||
                              `متغير #${v.id}`,
                          }))}
                          placeholder={
                            compVariants.length > 0 ? "اختر المتغير..." : "بدون متغيرات"
                          }
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-400 mb-1">
                          الكمية للطقم
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={compQty}
                          onChange={(e) => setCompQty(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-bold"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddCustomComponent(idx)}
                        className="py-2 px-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold"
                      >
                        ➕ إضافة مكون
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Financials: Discount (Amount or %), Tax, Delivery, Deposit & Remaining */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
          <h2 className="text-base font-black text-slate-900 dark:text-white">
            3. الخصم والتوصيل والضريبة والمقدم
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                نوع الخصم
              </label>
              <select
                value={discountType}
                onChange={(e) =>
                  setDiscountType(e.target.value as "amount" | "percent")
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-bold"
              >
                <option value="amount">مبلغ ثابت ({currency === "USD" ? "$" : "ج.م"})</option>
                <option value="percent">نسبة مئوية (%)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                قيمة الخصم ({discountType === "percent" ? "%" : currency === "USD" ? "$" : "ج.م"})
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                الضريبة (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                مصاريف التوصيل والشحن ({currency === "USD" ? "$" : "ج.م"})
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={deliveryFee}
                onChange={(e) => setDeliveryFee(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-bold"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                المقدم / المدفوع ({currency === "USD" ? "$" : "ج.م"})
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-black text-emerald-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
              ملاحظات وشروط الفاتورة
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ملاحظات التوصيل أو الضمان أو طريقة السداد..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          {!isQuotation && (
            <div className="p-4 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-900/60 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-black text-indigo-800 dark:text-indigo-300">
                  🚚 مرفقات وملاحظات قسم التسليمات
                </h3>
                <select
                  value={deliveryStatus}
                  onChange={(e) => setDeliveryStatus(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 text-[11px] font-bold"
                >
                  <option value="pending">قيد الانتظار</option>
                  <option value="preparing">جاري التجهيز</option>
                  <option value="ready">جاهز للتسليم</option>
                </select>
              </div>

              <textarea
                rows={2}
                value={deliveryNotes}
                onChange={(e) => setDeliveryNotes(e.target.value)}
                placeholder="ملاحظات خاصة بقسم التسليمات (العنوان التفصيلي، الدور، تعليمات التركيب، مواعيد العميل...)"
                className="w-full px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-950 text-xs"
              />

              <div className="space-y-2">
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer transition">
                  <span>{uploadingDeliveryPhoto ? "⏳ جاري الرفع..." : "📷 إرفاق صور للفاتورة / التسليم"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={uploadingDeliveryPhoto}
                    className="hidden"
                    onChange={async (e) => {
                      const files = Array.from(e.target.files || []);
                      if (files.length === 0) return;
                      const token = getStoredToken();
                      if (!token) return;
                      setUploadingDeliveryPhoto(true);
                      try {
                        for (const file of files) {
                          const fd = new FormData();
                          fd.append("file", file);
                          const upRes = await fetch(`${API_URL}/api/media/upload`, {
                            method: "POST",
                            headers: { Authorization: `Bearer ${token}` },
                            body: fd,
                          });
                          if (upRes.ok) {
                            const media = await upRes.json();
                            setDeliveryAttachments((prev) => [
                              ...prev,
                              { url: media.url, publicId: media.public_id, caption: file.name },
                            ]);
                          }
                        }
                      } finally {
                        setUploadingDeliveryPhoto(false);
                        e.target.value = "";
                      }
                    }}
                  />
                </label>

                {deliveryAttachments.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                    {deliveryAttachments.map((att, idx) => (
                      <div
                        key={idx}
                        className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 space-y-1"
                      >
                        <img
                          src={att.url}
                          alt={att.caption || "مرفق"}
                          className="w-full h-20 object-cover rounded-lg"
                        />
                        <input
                          type="text"
                          value={att.caption || ""}
                          onChange={(e) =>
                            setDeliveryAttachments((prev) =>
                              prev.map((a, i) => (i === idx ? { ...a, caption: e.target.value } : a)),
                            )
                          }
                          placeholder="وصف الصورة..."
                          className="w-full px-2 py-1 text-[10px] rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDeliveryAttachments((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="absolute top-2 left-2 w-5 h-5 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center shadow"
                          title="حذف الصورة"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Live Totals Summary */}
        <div className="bg-slate-900 text-white p-6 rounded-3xl border border-slate-800 shadow-lg flex flex-col justify-between space-y-5">
          <div className="space-y-3">
            <h2 className="text-base font-black text-amber-400">
              ملخص الحسابات المالية
              {currency === "USD" && (
                <span className="mr-2 text-xs font-normal text-amber-300">🇺🇸 بالدولار</span>
              )}
            </h2>
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-300">إجمالي البنود:</span>
                <span className="font-bold">
                  {calc.subtotal.toLocaleString()} {currency === "USD" ? "$" : "ج.م"}
                </span>
              </div>
              <div className="flex justify-between text-rose-300">
                <span>
                  الخصم ({discountType === "percent" ? `${discountValue}%` : "مبلغ"}):
                </span>
                <span className="font-bold">
                  - {calc.discountAmount.toLocaleString()} {currency === "USD" ? "$" : "ج.م"}
                </span>
              </div>
              <div className="flex justify-between text-sky-300">
                <span>الضريبة ({taxRate || 0}%):</span>
                <span className="font-bold">
                  + {calc.taxAmount.toLocaleString()} {currency === "USD" ? "$" : "ج.م"}
                </span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>التوصيل والشحن:</span>
                <span className="font-bold">
                  + {calc.deliv.toLocaleString()} {currency === "USD" ? "$" : "ج.م"}
                </span>
              </div>
              <div className="pt-3 border-t border-slate-700 flex justify-between text-lg font-black">
                <span>الإجمالي النهائي:</span>
                <span className="text-amber-400">
                  {calc.totalAmount.toLocaleString()} {currency === "USD" ? "$" : "ج.م"}
                  {currency === "USD" && currentRateData && (
                    <span className="block text-xs font-normal text-amber-300 mt-0.5">
                      ≈ {(calc.totalAmount * currentRateData.record.adjustedRate).toLocaleString(undefined, { maximumFractionDigits: 0 })} ج.م
                    </span>
                  )}
                </span>
              </div>
              {!isQuotation && (
                <>
                  <div className="flex justify-between text-emerald-400 font-bold">
                    <span>المقدم المدفوع:</span>
                    <span>{calc.paid.toLocaleString()} {currency === "USD" ? "$" : "ج.م"}</span>
                  </div>
                  <div className="flex justify-between text-amber-200 font-black text-base">
                    <span>المتبقي على العميل:</span>
                    <span>{calc.remainingAmount.toLocaleString()} {currency === "USD" ? "$" : "ج.م"}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-3 px-6 rounded-2xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-sm shadow-md transition"
            >
              {saving
                ? "جاري الحفظ..."
                : isQuotation
                  ? mode === "create"
                    ? "💾 حفظ وإصدار عرض السعر"
                    : "💾 حفظ تعديلات عرض السعر"
                  : mode === "create"
                    ? "💾 حفظ وإصدار الفاتورة"
                    : "💾 حفظ تعديلات الفاتورة"}
            </button>
            <Link
              href={isQuotation ? "/crm/quotations" : "/crm/invoices"}
              className="py-3 px-5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white text-sm font-bold"
            >
              إلغاء
            </Link>
          </div>
        </div>
      </section>
    </form>
  );
}
