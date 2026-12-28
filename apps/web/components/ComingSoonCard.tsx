import { Clock } from 'lucide-react';

export function ComingSoonBadge({
  label = 'Coming Soon',
  className = '',
}: {
  label?: string;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap ${className}`}
    >
      <Clock className="w-3 h-3" />
      {label}
    </span>
  );
}

/**
 * Standard "Coming Soon" panel for features that are not live yet.
 * UI-only: underlying API routes and saved credentials stay untouched.
 */
export default function ComingSoonCard({
  id,
  title,
  icon: Icon,
  description,
  children,
  className = '',
}: {
  id?: string;
  title: string;
  icon?: any;
  description: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div id={id} className={`bg-white rounded-xl border border-slate-200 shadow-sm p-6 ${className}`}>
      <div className="flex items-start gap-3">
        {Icon ? (
          <div className="w-10 h-10 rounded-lg border border-amber-200 bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <Icon className="w-5 h-5" />
          </div>
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            <ComingSoonBadge />
          </div>
          <div className="text-sm text-slate-600 mt-1.5 space-y-1.5">{description}</div>
          {children}
        </div>
      </div>
    </div>
  );
}
