"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { DataTable, type Column } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { SearchableSelect } from "@/components/SearchableSelect";
import {
  API_URL,
  clearStoredAuth,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";

interface MovementItem {
  id: number;
  warehouseId: number;
  warehouseName: string;
  productName: string;
  productCode: string | null;
  variantSku: string | null;
  movementType: string;
  quantityDelta: number;
  previousQty: number;
  newQty: number;
  notes: string | null;
  authorName: string | null;
  createdAt: string;
}

export default function InventoryMovementsPage() {
  const router = useRouter();
  const [movements, setMovements] = useState<MovementItem[]>([]);
  const [warehouses, setWarehouses] = useState<{ id: number; name: string }[]>(
    [],
  );
  const [warehouseId, setWarehouseId] = useState("");
  const [movementType, setMovementType] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (user.roleKey !== "production" && user.roleKey !== "gm") {
      router.replace("/inventory");
      return;
    }

    Promise.all([
      fetch(`${API_URL}/api/inventory/warehouses`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      fetch(`${API_URL}/api/inventory/movements`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
    ])
      .then(async ([whRes, mRes]) => {
        if (mRes.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return;
        }
        if (mRes.status === 403) {
          router.replace("/workspace");
          return;
        }
        if (whRes.ok) setWarehouses(await whRes.json());
        if (mRes.ok) setMovements(await mRes.json());
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : "خطأ غير متوقع"),
      )
      .finally(() => setLoading(false));
  }, [router]);

  const filtered = movements.filter((m) => {
    if (warehouseId && String(m.warehouseId) !== warehouseId) return false;
    if (movementType && m.movementType !== movementType) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      m.productName.toLowerCase().includes(q) ||
      (m.variantSku || "").toLowerCase().includes(q) ||
      (m.notes || "").toLowerCase().includes(q)
    );
  });

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            سجل حركات المخازن والملاحظات
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            متابعة جميع عمليات الزيادة والعجز والصرف والتسويات مع الملاحظات
          </p>
        </div>
        <Link
          href="/inventory"
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
        >
          ← مركز المخازن
        </Link>
      </div>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="🔍 ابحث بالمنتج أو SKU أو الملاحظة..."
          className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm text-slate-900 dark:text-white"
        />
        <SearchableSelect
          value={warehouseId}
          onChange={setWarehouseId}
          allowClear
          placeholder="كل المخازن"
          options={[
            { value: "", label: "كل المخازن" },
            ...warehouses.map((w) => ({
              value: String(w.id),
              label: w.name,
            })),
          ]}
        />
        <SearchableSelect
          value={movementType}
          onChange={setMovementType}
          allowClear
          placeholder="كل أنواع الحركات"
          options={[
            { value: "", label: "كل أنواع الحركات" },
            { value: "increase", label: "زيادة / توريد" },
            { value: "decrease", label: "عجز / صرف" },
            { value: "adjustment", label: "تسوية رصيد" },
          ]}
        />
      </div>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="📋"
          title="لا توجد حركات مطابقة"
          description="جرب تغيير فلاتر البحث أو نوع الحركة"
          actions={[]}
        />
      ) : (
        (() => {
          const columns: Column<MovementItem>[] = [
            {
              key: "warehouseName",
              label: "المخزن",
              sortable: true,
              render: (m) => (
                <span className="font-bold">{m.warehouseName}</span>
              ),
            },
            {
              key: "productName",
              label: "المنتج / المتغير",
              sortable: true,
              render: (m) => (
                <span>
                  {m.productName}{" "}
                  {m.variantSku && (
                    <span className="font-mono text-xs text-slate-400">
                      ({m.variantSku})
                    </span>
                  )}
                </span>
              ),
            },
            {
              key: "movementType",
              label: "النوع",
              sortable: true,
              render: (m) => {
                const typeMap: Record<string, { label: string; cls: string }> = {
                  increase:     { label: "⬆️ إضافة",       cls: "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300" },
                  decrease:     { label: "⬇️ صرف",         cls: "bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300" },
                  adjustment:   { label: "⚙️ تسوية",       cls: "bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300" },
                  transfer_out: { label: "🚚 تحويل خارج", cls: "bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300" },
                  transfer_in:  { label: "📥 تحويل داخل", cls: "bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300" },
                };
                const t = typeMap[m.movementType] ?? { label: m.movementType, cls: "bg-slate-100 text-slate-600" };
                return (
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${t.cls}`}>
                    {t.label}
                  </span>
                );
              },
            },
            {
              key: "quantityDelta",
              label: "التغيير",
              sortable: true,
              render: (m) => (
                <span className={`font-black ${m.quantityDelta >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                  {m.quantityDelta >= 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                </span>
              ),
            },
            {
              key: "previousQty",
              label: "الرصيد (قبل ← بعد)",
              render: (m) => (
                <span className="font-mono text-slate-500">
                  {m.previousQty} ← {m.newQty}
                </span>
              ),
            },
            {
              key: "notes",
              label: "الملاحظات",
              render: (m) => (
                <span className="text-xs text-slate-500">{m.notes || "—"}</span>
              ),
            },
            {
              key: "authorName",
              label: "بواسطة",
              sortable: true,
              render: (m) => (
                <span className="text-xs text-slate-400">{m.authorName || "—"}</span>
              ),
            },
            {
              key: "createdAt",
              label: "التوقيت",
              sortable: true,
              render: (m) => (
                <span className="text-xs text-slate-400 whitespace-nowrap">
                  {new Date(m.createdAt).toLocaleString("ar-EG")}
                </span>
              ),
            },
          ];
          return (
            <DataTable
              data={filtered}
              columns={columns}
              keyField="id"
              defaultPageSize={25}
              emptyMessage="لا توجد حركات مطابقة"
            />
          );
        })()
      )}
    </main>
  );
}
