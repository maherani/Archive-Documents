import React from "react";

import type { PaginationMeta } from "../api/client";
import { toPersianDigits } from "../utils/persian";

export interface TableColumn<T> {
  key: string;
  header: string;
  render: (row: T) => React.ReactNode;
  className?: string;
}

interface TabularDataGridProps<T> {
  columns: readonly TableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  emptyMessage?: string;
  pagination?: PaginationMeta;
  onPageChange?: (nextPage: number) => void;
  ariaLabel?: string;
}

export function TabularDataGrid<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  emptyMessage = "موردی برای نمایش وجود ندارد.",
  pagination,
  onPageChange,
  ariaLabel,
}: TabularDataGridProps<T>): React.ReactElement {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table aria-label={ariaLabel} className="w-full border-collapse text-right text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              {columns.map((col) => (
                <th key={col.key} scope="col" className={`px-4 py-3 ${col.className ?? ""}`}>
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-8 text-center text-slate-500">
                  در حال بارگذاری اطلاعات...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-8 text-center text-slate-500">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={rowKey(row)} className="border-b border-slate-100 hover:bg-slate-50/70">
                  {columns.map((col) => (
                    <td key={col.key} className={`px-4 py-3 align-top ${col.className ?? ""}`}>
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {pagination && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-600">
          <div>
            مجموع موارد مجاز:{" "}
            <span className="font-semibold text-slate-900">
              {toPersianDigits(pagination.total_items)}
            </span>{" "}
            — صفحه {toPersianDigits(pagination.page)} از{" "}
            {toPersianDigits(Math.max(pagination.total_pages, 1))}
          </div>
          {onPageChange && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => onPageChange(pagination.page - 1)}
                className="rounded-md border border-slate-300 bg-white px-3 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                صفحه قبل
              </button>
              <button
                type="button"
                disabled={pagination.page >= Math.max(pagination.total_pages, 1)}
                onClick={() => onPageChange(pagination.page + 1)}
                className="rounded-md border border-slate-300 bg-white px-3 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                صفحه بعد
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
