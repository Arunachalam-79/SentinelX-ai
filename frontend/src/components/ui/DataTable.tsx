import clsx from "clsx";
import type { ReactNode } from "react";
import { EmptyState } from ".";

export interface Col<T> { key: string; header: string; cell: (r: T) => ReactNode; className?: string; hideBelow?: "md" | "lg" }
export function DataTable<T>({ cols, rows, rowKey, onRowClick, empty, minWidth = 760, rowClass, label }: { cols: Col<T>[]; rows: T[]; rowKey: (r: T) => string; onRowClick?: (r: T) => void; empty?: ReactNode; minWidth?: number; rowClass?: (r: T) => string | undefined; label: string }) {
  if (!rows.length) return <>{empty ?? <EmptyState title="Nothing here yet" body="No records match the current filters." />}</>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-[13px]" style={{ minWidth }} aria-label={label}>
        <thead><tr className="border-b border-line">{cols.map((c) => <th key={c.key} scope="col" className={clsx("th", c.hideBelow === "md" && "hidden md:table-cell", c.hideBelow === "lg" && "hidden lg:table-cell", c.className)}>{c.header}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)} tabIndex={onRowClick ? 0 : undefined} onClick={() => onRowClick?.(r)} onKeyDown={(e) => { if (onRowClick && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onRowClick(r); } }}
              className={clsx("border-b border-line/60 transition-colors last:border-0", onRowClick && "cursor-pointer hover:bg-hover/70 focus-visible:bg-hover", rowClass?.(r))}>
              {cols.map((c) => <td key={c.key} className={clsx("td", c.hideBelow === "md" && "hidden md:table-cell", c.hideBelow === "lg" && "hidden lg:table-cell", c.className)}>{c.cell(r)}</td>)}
            </tr>))}
        </tbody>
      </table>
    </div>
  );
}
