import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

export interface PaginationResult<T> {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
  pageItems: T[];
}

export function paginateItems<T>(
  items: readonly T[],
  requestedPage: number,
  pageSize = 10
): PaginationResult<T> {
  const safeSize = Math.max(1, Math.floor(pageSize) || 10);
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const page = Math.min(Math.max(1, Math.floor(requestedPage) || 1), totalPages);

  if (totalItems === 0) {
    return {
      page: 1,
      pageSize: safeSize,
      totalItems: 0,
      totalPages: 1,
      startIndex: 0,
      endIndex: 0,
      pageItems: [],
    };
  }

  const zeroStart = (page - 1) * safeSize;
  const pageItems = items.slice(zeroStart, zeroStart + safeSize);
  return {
    page,
    pageSize: safeSize,
    totalItems,
    totalPages,
    startIndex: zeroStart + 1,
    endIndex: zeroStart + pageItems.length,
    pageItems,
  };
}

export function getVisiblePageNumbers(
  currentPage: number,
  totalPages: number
): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const pages: Array<number | 'ellipsis'> = [1];
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);

  if (left > 2) pages.push('ellipsis');
  for (let p = left; p <= right; p += 1) {
    pages.push(p);
  }
  if (right < totalPages - 1) pages.push('ellipsis');
  pages.push(totalPages);

  return pages;
}

export function usePagination<T>(
  items: readonly T[],
  pageSize = 10,
  resetKey?: string | number
) {
  const [rawPage, setRawPage] = useState(1);

  useEffect(() => {
    setRawPage(1);
  }, [resetKey]);

  const result = useMemo(
    () => paginateItems(items, rawPage, pageSize),
    [items, rawPage, pageSize]
  );

  return {
    ...result,
    setPage: setRawPage,
  };
}

interface TablePaginationProps {
  page: number;
  totalPages: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
  onPageChange: (page: number) => void;
  itemLabel?: string;
  hideWhenSinglePage?: boolean;
  className?: string;
}

export function TablePagination({
  page,
  totalPages,
  totalItems,
  startIndex,
  endIndex,
  onPageChange,
  itemLabel = 'registros',
  hideWhenSinglePage = false,
  className = '',
}: TablePaginationProps) {
  if (totalItems === 0) return null;
  if (hideWhenSinglePage && totalPages <= 1) return null;

  const visiblePages = getVisiblePageNumbers(page, totalPages);

  return (
    <nav
      aria-label="Paginación de tabla"
      className={`border-t border-[#E5E2DC] bg-[#FAF9F7] px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#57534E] ${className}`}
    >
      <span className="tabular-nums">
        Mostrando{' '}
        <strong className="font-semibold text-[#18181B]">
          {startIndex}–{endIndex}
        </strong>{' '}
        de{' '}
        <strong className="font-semibold text-[#18181B]">{totalItems}</strong>{' '}
        {itemLabel}
      </span>

      <div className="flex items-center gap-1 self-end sm:self-auto">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
          aria-label="Página anterior"
          className="inline-flex items-center justify-center h-7 px-2 rounded-md border border-[#E5E2DC] bg-white text-[#18181B] hover:bg-[#F1EFEA] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
        </button>

        {visiblePages.map((entry, idx) =>
          entry === 'ellipsis' ? (
            <span
              key={`ellipsis-${idx}`}
              className="px-1.5 text-[#9CA3AF] select-none"
              aria-hidden="true"
            >
              …
            </span>
          ) : (
            <button
              key={entry}
              type="button"
              onClick={() => onPageChange(entry)}
              aria-label={`Página ${entry}`}
              aria-current={entry === page ? 'page' : undefined}
              className={`min-w-7 h-7 px-2 rounded-md border text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                entry === page
                  ? 'bg-[#18181B] text-white border-[#18181B]'
                  : 'bg-white text-[#57534E] border-[#E5E2DC] hover:bg-[#F1EFEA] hover:text-[#18181B]'
              }`}
            >
              {entry}
            </button>
          )
        )}

        <button
          type="button"
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
          aria-label="Página siguiente"
          className="inline-flex items-center justify-center h-7 px-2 rounded-md border border-[#E5E2DC] bg-white text-[#18181B] hover:bg-[#F1EFEA] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
