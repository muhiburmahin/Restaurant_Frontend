"use client";
import {
  flexRender, getCoreRowModel, getFilteredRowModel, getPaginationRowModel,
  getSortedRowModel, useReactTable, type ColumnDef, type SortingState, type VisibilityState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, Search } from "lucide-react";
import { useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { BoundButton } from "@/components/ui/bound-button";
import { TextInput } from "@/components/ui/field";
import { cn } from "@/lib/utils";

/**
 * TanStack Table wrapper for dashboard tables: sorting, global search,
 * pagination, column visibility. Server pagination/filter/sort plugs in
 * via manual* options when the backend list endpoints are connected;
 * demo data paginates client-side. Mobile: labelled cards, no h-scroll.
 */
export interface DataTableProps<T> {
  data: T[];
  /** Heterogeneous columns: row type T is exact; cell values vary per
   *  column, hence ColumnDef's value parameter is unknown (never any). */
  columns: ColumnDef<T, unknown>[];
  searchLabel: string;
  searchPlaceholder?: string;
  getRowId?: (row: T) => string;
}
export function DataTable<T>({
  data, columns, searchLabel, searchPlaceholder, getRowId,
}: DataTableProps<T>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  // TanStack Table v8 API is not React-Compiler memoizable; component opts out safely.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data, columns, state: { sorting, globalFilter, columnVisibility },
    onSortingChange: setSorting, onGlobalFilterChange: setGlobalFilter,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(), getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 10 } },
    getRowId,
  });
  const rows = table.getRowModel().rows;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-56 flex-1">
          <span className="sr-only">{searchLabel}</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-ink-muted" aria-hidden />
          <TextInput type="search" autoComplete="off" aria-label={searchLabel} value={globalFilter} onChange={(e) => setGlobalFilter(e.target.value)}
            placeholder={searchPlaceholder ?? searchLabel} className="pl-10" />
        </label>
        <details className="relative">
          <summary className="flex min-h-11 cursor-pointer items-center rounded-full border border-line px-4 font-semibold">Columns</summary>
          <div className="absolute right-0 z-10 mt-2 w-48 rounded-md border border-line bg-background p-3 shadow-lg">
            {table.getAllLeafColumns().filter((c) => c.getCanHide()).map((column) => (
              <label key={column.id} className="flex min-h-11 items-center gap-2 text-sm font-medium capitalize">
                <input type="checkbox" checked={column.getIsVisible()} onChange={column.getToggleVisibilityHandler()} className="size-5" />
                {column.id}
              </label>
            ))}
          </div>
        </details>
      </div>

      <div className="mt-4 hidden overflow-x-auto rounded-lg border border-line md:block">
        <table className="w-full border-collapse text-[15px]">
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id} className="border-b border-line">
                {hg.headers.map((header) => (
                  <th key={header.id} scope="col" className="bg-surface px-4 py-3 text-left text-[12.5px] font-semibold uppercase tracking-[0.06em] text-ink-muted"
                    aria-sort={header.column.getIsSorted() === "asc" ? "ascending" : header.column.getIsSorted() === "desc" ? "descending" : undefined}>
                    {header.column.getCanSort() ? (
                      <button onClick={header.column.getToggleSortingHandler()} className="flex min-h-11 items-center gap-1 uppercase">
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        {header.column.getIsSorted() === "asc" && <ArrowUp className="size-3.5" aria-hidden />}
                        {header.column.getIsSorted() === "desc" && <ArrowDown className="size-3.5" aria-hidden />}
                      </button>
                    ) : flexRender(header.column.columnDef.header, header.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-line/60 hover:bg-surface/60">
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="px-4 py-3 align-top">{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="px-4 py-8 text-center text-ink-muted">Nothing matches &ldquo;{globalFilter}&rdquo;. Clear the search to see everything.</p>}
      </div>

      <div className="mt-4 space-y-3 md:hidden">
        {rows.map((row) => (
          <div key={row.id} className="rounded-lg border border-line bg-surface/40 p-4">
            {row.getVisibleCells().map((cell) => (
              <div key={cell.id} className="flex items-start justify-between gap-4 py-1">
                <span className="text-[12.5px] font-semibold uppercase tracking-wide text-ink-muted">{cell.column.id}</span>
                <span className="min-w-0 text-right">{flexRender(cell.column.columnDef.cell, cell.getContext())}</span>
              </div>
            ))}
          </div>
        ))}
        {rows.length === 0 && <p className="py-6 text-center text-ink-muted">Nothing matches &ldquo;{globalFilter}&rdquo;.</p>}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
        <p className="text-ink-muted" role="status">
          Showing {rows.length} of {table.getFilteredRowModel().rows.length} · Page {table.getState().pagination.pageIndex + 1} of {Math.max(1, table.getPageCount())}
        </p>
        <div className="flex gap-2">
          <BoundButton className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "aria-disabled:opacity-60")} atBound={!table.getCanPreviousPage()} onClick={() => table.previousPage()}>Previous</BoundButton>
          <BoundButton className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "aria-disabled:opacity-60")} atBound={!table.getCanNextPage()} onClick={() => table.nextPage()}>Next</BoundButton>
        </div>
      </div>
    </div>
  );
}
export { cn };
