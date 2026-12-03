"use client";

import { useMemo, useState } from "react";

export interface Column<T> {
  key: keyof T | string;
  label: string;
  sortable?: boolean;
  className?: string;
  headerClassName?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  render?: (row: any, index?: number) => React.ReactNode;
}

interface DataTableProps<T extends object> {
  columns: Column<T>[];
  data: T[];
  keyField?: keyof T;
  pageOptions?: number[];
  defaultPageSize?: number;
  emptyMessage?: string;
  loading?: boolean;
  stickyHeader?: boolean;
  className?: string;
}

type SortDir = "asc" | "desc" | null;

const PAGE_OPTIONS_DEFAULT = [10, 25, 50, 100];

export function DataTable<T extends object>({
  columns,
  data,
  keyField,
  pageOptions = PAGE_OPTIONS_DEFAULT,
  defaultPageSize = 25,
  emptyMessage = "لا توجد بيانات",
  loading = false,
  stickyHeader = false,
  className = "",
}: DataTableProps<T>) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);

  function handleSort(key: string) {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : d === "desc" ? null : "asc"));
      if (sortDir === "desc") setSortKey(null);
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
    setPage(1);
  }

  const sorted = useMemo(() => {
    if (!sortKey || !sortDir) return data;
    return [...data].sort((a, b) => {
      const av = (a as Record<string, unknown>)[sortKey];
      const bv = (b as Record<string, unknown>)[sortKey];
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      const aStr = String(av).toLowerCase();
      const bStr = String(bv).toLowerCase();
      const aNum = Number(av);
      const bNum = Number(bv);
      const isNum = !isNaN(aNum) && !isNaN(bNum);
      let cmp = 0;
      if (isNum) cmp = aNum - bNum;
      else       cmp = aStr.localeCompare(bStr, "ar");
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [data, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage  = Math.min(page, totalPages);
  const start     = (safePage - 1) * pageSize;
  const pageData  = sorted.slice(start, start + pageSize);

  function getKey(row: T, idx: number): string {
    if (keyField) return String((row as Record<string, unknown>)[keyField as string]);
    return String(idx);
  }

  function getValue(row: T, col: Column<T>) {
    return (row as Record<string, unknown>)[col.key as string];
  }

  const sortIcon = (key: string) => {
    if (sortKey !== key) return <span className="text-slate-300 dark:text-slate-700 ml-0.5">⇅</span>;
    return <span className="text-amber-500 ml-0.5">{sortDir === "asc" ? "↑" : "↓"}</span>;
  };

  return (
    <div className={`space-y-3 ${className}`}>
      {/* Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
        <table className="w-full text-sm text-right">
          <thead className={`${stickyHeader ? "sticky top-0 z-10" : ""} bg-slate-50 dark:bg-slate-900`}>
            <tr className="border-b border-slate-200 dark:border-slate-800">
              {columns.map((col) => (
                <th
                  key={String(col.key)}
                  onClick={() => col.sortable !== false && handleSort(String(col.key))}
                  className={`px-4 py-3 text-xs font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap select-none ${
                    col.sortable !== false
                      ? "cursor-pointer hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                      : ""
                  } ${col.headerClassName ?? ""}`}
                >
                  <span className="inline-flex items-center gap-0.5">
                    {col.label}
                    {col.sortable !== false && sortIcon(String(col.key))}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="animate-pulse">
                  {columns.map((col) => (
                    <td key={String(col.key)} className="px-4 py-3">
                      <div className="h-4 rounded bg-slate-100 dark:bg-slate-800" />
                    </td>
                  ))}
                </tr>
              ))
            ) : pageData.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-4 py-12 text-center text-sm text-slate-400"
                >
                  <div className="text-3xl mb-2">📋</div>
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              pageData.map((row, idx) => (
                <tr
                  key={getKey(row, start + idx)}
                  className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition"
                >
                  {columns.map((col) => {
                    const val = getValue(row, col);
                    return (
                      <td
                        key={String(col.key)}
                        className={`px-4 py-3 whitespace-nowrap ${col.className ?? "text-slate-700 dark:text-slate-200"}`}
                      >
                        {col.render ? col.render(row, start + idx) : String(val ?? "—")}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {!loading && sorted.length > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-1">
          {/* عدد الصفوف */}
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>عرض</span>
            <select
              value={pageSize}
              onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-semibold"
            >
              {pageOptions.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <span>
              من أصل <strong className="text-slate-800 dark:text-slate-100">{sorted.length}</strong> صف
              {" "}({start + 1}–{Math.min(start + pageSize, sorted.length)})
            </span>
          </div>

          {/* أزرار الصفحات */}
          {totalPages > 1 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safePage === 1}
                onClick={() => setPage(1)}
                className="h-8 w-8 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-xs font-bold disabled:opacity-40 transition"
              >
                «
              </button>
              <button
                type="button"
                disabled={safePage === 1}
                onClick={() => setPage((p) => p - 1)}
                className="h-8 w-8 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-xs font-bold disabled:opacity-40 transition"
              >
                ‹
              </button>

              {/* أرقام الصفحات — نعرض 5 كحد أقصى */}
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter((p) => {
                  if (totalPages <= 7) return true;
                  if (p === 1 || p === totalPages) return true;
                  if (Math.abs(p - safePage) <= 2) return true;
                  return false;
                })
                .reduce<(number | "…")[]>((acc, p, i, arr) => {
                  if (i > 0 && (p as number) - (arr[i - 1] as number) > 1) acc.push("…");
                  acc.push(p);
                  return acc;
                }, [])
                .map((p, i) =>
                  p === "…" ? (
                    <span key={`ellipsis-${i}`} className="h-8 w-6 flex items-center justify-center text-slate-400 text-xs">
                      …
                    </span>
                  ) : (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPage(p as number)}
                      className={`h-8 min-w-[32px] px-1 rounded-lg text-xs font-bold transition ${
                        safePage === p
                          ? "bg-amber-500 text-slate-950 shadow-sm"
                          : "bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      {p}
                    </button>
                  )
                )}

              <button
                type="button"
                disabled={safePage === totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="h-8 w-8 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-xs font-bold disabled:opacity-40 transition"
              >
                ›
              </button>
              <button
                type="button"
                disabled={safePage === totalPages}
                onClick={() => setPage(totalPages)}
                className="h-8 w-8 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-xs font-bold disabled:opacity-40 transition"
              >
                »
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
