import { useMemo, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  className?: string;
  hideOnMobile?: boolean;
}

interface DataTableProps<T> {
  data: T[];
  columns: Column<T>[];
  loading?: boolean;
  search?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  toolbar?: ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  pageSize?: number;
  rowKey: (row: T) => string;
}

export function DataTable<T>({
  data, columns, loading, search, onSearchChange, searchPlaceholder = 'Buscar…',
  toolbar, emptyTitle = 'No hay registros', emptyDescription = 'Aún no se han creado registros en esta sección.',
  pageSize = 10, rowKey,
}: DataTableProps<T>) {
  const [page, setPage] = useState(0);
  const totalPages = Math.max(1, Math.ceil(data.length / pageSize));
  const current = Math.min(page, totalPages - 1);
  const rows = useMemo(() => data.slice(current * pageSize, (current + 1) * pageSize), [data, current, pageSize]);

  return (
    <div className="card overflow-hidden">
      {(onSearchChange || toolbar) && (
        <div className="flex flex-col gap-3 border-b border-ink-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          {onSearchChange && (
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <input className="input pl-9" placeholder={searchPlaceholder} value={search ?? ''} onChange={(event) => { setPage(0); onSearchChange(event.target.value); }} />
            </div>
          )}
          {toolbar && <div className="flex flex-wrap items-center gap-2">{toolbar}</div>}
        </div>
      )}
      <div className="table-wrap">
        <table className="table">
          <thead><tr>{columns.map((column) => <th key={column.key} className={cn(column.hideOnMobile && 'hidden md:table-cell', column.className)}>{column.header}</th>)}</tr></thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={columns.length} className="py-12 text-center"><div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" /><p className="mt-3 text-sm text-ink-500">Cargando…</p></td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={columns.length} className="py-14 text-center"><p className="font-semibold text-ink-800">{emptyTitle}</p><p className="mt-1 text-sm text-ink-500">{emptyDescription}</p></td></tr>
            ) : rows.map((row) => (
              <tr key={rowKey(row)}>{columns.map((column) => <td key={column.key} className={cn(column.hideOnMobile && 'hidden md:table-cell', column.className)}>{column.render(row)}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.length > pageSize && (
        <div className="flex items-center justify-between border-t border-ink-100 px-4 py-3 text-sm text-ink-500">
          <span>Mostrando {current * pageSize + 1}–{Math.min((current + 1) * pageSize, data.length)} de {data.length}</span>
          <div className="flex items-center gap-2">
            <button className="btn-secondary btn-sm btn-icon" disabled={current === 0} onClick={() => setPage(current - 1)} aria-label="Anterior"><ChevronLeft className="h-4 w-4" /></button>
            <span className="px-1">{current + 1} / {totalPages}</span>
            <button className="btn-secondary btn-sm btn-icon" disabled={current >= totalPages - 1} onClick={() => setPage(current + 1)} aria-label="Siguiente"><ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
      )}
    </div>
  );
}
