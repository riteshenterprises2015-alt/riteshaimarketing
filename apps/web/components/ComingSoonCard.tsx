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
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 ${className}`}
    >
      <Clock className="h-3 w-3" />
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
    <div id={id} className={`card p-5 sm:p-6 ${className}`}>
      <div className="flex items-start gap-3.5">
        {Icon ? (
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50 to-orange-50 text-amber-700">
            <Icon className="h-5 w-5" />
          </div>
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-base font-bold text-slate-900">{title}</h2>
            <ComingSoonBadge />
          </div>
          <div className="mt-1.5 space-y-1.5 text-sm leading-relaxed text-slate-600">{description}</div>
          {children}
        </div>
      </div>
    </div>
  );
}
