// Adapted from BoardUI (MIT), components/application/data-table/data-table.tsx and components/base/table/table.tsx. See ./LICENSE-BoardUI.
import { useState, type ReactNode } from 'react';
import { Cell, Column, Row, Table, TableBody, TableHeader, type SortDescriptor } from 'react-aria-components';
import { Icon } from '@/shared/components/icons';

export interface Col<T> {
  id: string;
  label: string;
  cell: (row: T) => ReactNode;
  /** Ascending comparator; a column with one gets a sort button in its header. */
  sort?: (a: T, b: T) => number;
  className?: string;
  end?: boolean;
  /** The column that names the row for screen readers (one per table). */
  rowHeader?: boolean;
}

/**
 * Sortable table on react-aria's Table: real <table> markup, arrow-key row navigation, Enter opens a row.
 * Sorting is a plain comparator per column (no tanstack); every row renders (no pagination).
 */
export function DataTable<T extends { id: string }>({ label, title, toolbar, columns, rows, initialSort, onOpen, canOpen, empty }: {
  label: string;
  title?: ReactNode;
  toolbar?: ReactNode;
  columns: Col<T>[];
  rows: T[];
  initialSort: SortDescriptor;
  onOpen?: (row: T) => void;
  /** Rows that onOpen ignores (no hover, no pointer). */
  canOpen?: (row: T) => boolean;
  empty: ReactNode;
}) {
  const [sort, setSort] = useState<SortDescriptor>(initialSort);
  const by = columns.find((c) => c.id === sort.column)?.sort;
  const sorted = by ? [...rows].sort((a, b) => (sort.direction === 'ascending' ? by(a, b) : by(b, a))) : rows;
  // Numbers right-aligned in tabular figures, so digits line up down the column
  const cellCls = (c: Col<T>) => `${c.end ? 'text-right tabular-nums' : 'text-left'} ${c.className ?? ''}`;

  return (
    <section className="flex w-full flex-col rounded-xl bg-surface pt-2">
      {(title || toolbar) && (
        <div className="flex w-full items-center justify-between gap-3 px-3 pb-2 pt-1">
          <div className="text-sm text-muted">{title}</div>
          <div className="flex flex-wrap items-center justify-end gap-2">{toolbar}</div>
        </div>
      )}
      <div className="w-full overflow-x-auto">
        <Table
          aria-label={label}
          sortDescriptor={sort}
          onSortChange={setSort}
          onRowAction={onOpen ? (key) => { const r = rows.find((x) => x.id === key); if (r) onOpen(r); } : undefined}
          className="w-full border-collapse text-left"
        >
          <TableHeader>
            {columns.map((c) => (
              <Column
                key={c.id}
                id={c.id}
                isRowHeader={!!c.rowHeader}
                allowsSorting={!!c.sort}
                className={`whitespace-nowrap bg-surface px-3 py-2.5 align-middle text-[13px] font-medium text-muted outline-none data-[focus-visible]:ring-2 data-[focus-visible]:ring-inset data-[focus-visible]:ring-brand ${cellCls(c)}`}
              >
                {({ sortDirection }) => (
                  <span className={`inline-flex items-center gap-0.5 ${c.sort ? 'cursor-pointer hover:text-ink' : ''}`}>
                    {c.label}
                    {c.sort && (
                      <span className={`inline-flex transition-transform duration-150 ${sortDirection === 'ascending' ? 'rotate-180' : ''} ${sortDirection ? '' : 'opacity-40'}`}>
                        <Icon name="chevron-down" size={14} />
                      </span>
                    )}
                  </span>
                )}
              </Column>
            ))}
          </TableHeader>
          <TableBody renderEmptyState={() => <div className="py-4">{empty}</div>}>
            {sorted.map((r) => (
              <Row
                key={r.id}
                id={r.id}
                className={`outline-none transition-colors duration-150 data-[focus-visible]:ring-2 data-[focus-visible]:ring-inset data-[focus-visible]:ring-brand ${onOpen && (canOpen?.(r) ?? true) ? 'cursor-pointer hover:bg-surface-2' : ''}`}
              >
                {columns.map((c) => (
                  <Cell key={c.id} className={`px-3 py-2.5 align-middle text-sm text-ink outline-none ${cellCls(c)}`}>{c.cell(r)}</Cell>
                ))}
              </Row>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

/** Native <select> styled as a toolbar control (filters). */
export function Select<V extends string>({ label, value, onChange, options }: {
  label: string; value: V; onChange: (v: V) => void; options: { value: V; label: string }[];
}) {
  return (
    // The browser's own arrow sits at an uneven inset, so it's replaced: text 12px from the left, and the chevron's
    // visible edge 12px from the right (its 16px box carries ~2px of empty space, hence right-2.5)
    <span className="relative inline-flex">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value as V)}
        className="h-9 cursor-pointer appearance-none rounded-lg border border-line bg-surface pl-3 pr-8 text-sm text-ink outline-none transition-colors hover:bg-surface-2 focus:border-brand focus:ring-2 focus:ring-brand/25"
      >
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <span aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 flex -translate-y-1/2"><Icon name="chevron-down" size={16} /></span>
    </span>
  );
}
