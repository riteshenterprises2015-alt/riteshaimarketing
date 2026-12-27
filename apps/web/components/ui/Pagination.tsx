'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Shared pagination footer for list pages. Keeps counts, buttons and disabled
 * states consistent across Content Items and Leads.
 */
export default function Pagination({
  page,
  totalPages,
  total,
  limit,
  itemLabel = 'items',
  onPageChange,
  disabled = false,
}: {
  page: number;
  totalPages: number;
  total: number;
  limit: number;
  itemLabel?: string;
  onPageChange: (nextPage: number) => void;
  disabled?: boolean;
}) {
  if (total <= 0) return null;

  const pages = Math.max(1, totalPages);
  const current = Math.min(Math.max(1, page), pages);
  const start = (current - 1) * limit + 1;
  const end = Math.min(total, current * limit);
  const atStart = current <= 1 || disabled;
  const atEnd = current >= pages || disabled;

  const buttonClass =
    'inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white transition';

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50/60">
      <p className="text-xs text-slate-500">
        Showing <span className="font-medium text-slate-700">{start}</span>
        {'–'}
        <span className="font-medium text-slate-700">{end}</span> of{' '}
        <span className="font-medium text-slate-700">{total}</span> {itemLabel}
      </p>
      {pages > 1 && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onPageChange(current - 1)}
            disabled={atStart}
            className={buttonClass}
            aria-label="Previous page"
          >
            <ChevronLeft className="w-4 h-4" /> Previous
          </button>
          <span className="text-xs text-slate-500 px-1" aria-live="polite">
            Page {current} of {pages}
          </span>
          <button
            type="button"
            onClick={() => onPageChange(current + 1)}
            disabled={atEnd}
            className={buttonClass}
            aria-label="Next page"
          >
            Next <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
