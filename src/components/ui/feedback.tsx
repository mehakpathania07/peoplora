import * as React from 'react';
import { AlertCircle } from 'lucide-react';
import { cn } from '../../lib/utils.ts';

interface EmptyStateProps {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}

export function EmptyState({ title, description, action, icon, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center py-12 px-6',
        className
      )}
    >
      {icon && (
        <div className="mb-3 h-11 w-11 rounded-xl bg-[#F2C9D8]/35 dark:bg-[#29101F] flex items-center justify-center text-[#29101F] dark:text-[#F2C9D8]">
          {icon}
        </div>
      )}
      <h4 className="font-display text-sm font-semibold text-[#100B13] dark:text-white">{title}</h4>
      <p className="text-xs text-[#29101F]/65 dark:text-[#F2C9D8]/65 mt-1 max-w-sm leading-relaxed">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function TableSkeleton({ rows = 5, columns = 5 }: { rows?: number; columns?: number }) {
  return (
    <div className="divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10">
      {Array.from({ length: rows }).map((_, rIdx) => (
        <div key={rIdx} className="flex items-center gap-4 px-5 py-3.5 animate-pulse">
          {Array.from({ length: columns }).map((__, cIdx) => (
            <div
              key={cIdx}
              className="h-3.5 rounded bg-[#29101F]/8 dark:bg-white/10"
              style={{ flex: cIdx === 0 ? 1.6 : 1 }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

export function ErrorBanner({ message, className }: { message: string; className?: string }) {
  return (
    <div
      role="alert"
      className={cn(
        'flex items-start gap-2.5 rounded-lg border border-rose-600/25 bg-rose-500/8 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200',
        className
      )}
    >
      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
      <span>{message}</span>
    </div>
  );
}

/* Zero-pill clean typographic status indicator (color + explicit word, no pill capsule or dot) */
const statusToneMap: Record<string, string> = {
  active: 'text-emerald-700 dark:text-emerald-400',
  present: 'text-emerald-700 dark:text-emerald-400',
  approved: 'text-emerald-700 dark:text-emerald-400',
  paid: 'text-emerald-700 dark:text-emerald-400',
  hired: 'text-emerald-700 dark:text-emerald-400',
  open: 'text-[#007BA7] dark:text-[#5cc2e6]',
  verified: 'text-[#007BA7] dark:text-[#5cc2e6]',
  screening: 'text-[#007BA7] dark:text-[#5cc2e6]',
  interview: 'text-[#007BA7] dark:text-[#5cc2e6]',
  offered: 'text-[#007BA7] dark:text-[#5cc2e6]',
  pending: 'text-amber-700 dark:text-amber-400',
  late: 'text-amber-700 dark:text-amber-400',
  half_day: 'text-amber-700 dark:text-amber-400',
  paused: 'text-amber-700 dark:text-amber-400',
  draft: 'text-[#29101F]/65 dark:text-[#F2C9D8]/65',
  applied: 'text-[#29101F]/75 dark:text-[#F2C9D8]/80',
  on_leave: 'text-[#007BA7] dark:text-[#5cc2e6]',
  inactive: 'text-rose-700 dark:text-rose-400',
  absent: 'text-rose-700 dark:text-rose-400',
  rejected: 'text-rose-700 dark:text-rose-400',
  cancelled: 'text-[#29101F]/55 dark:text-[#F2C9D8]/50',
  closed: 'text-[#29101F]/55 dark:text-[#F2C9D8]/50',
};

export function StatusText({ status, label }: { status: string; label?: string }) {
  const display = label || status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  const tone = statusToneMap[status.toLowerCase()] || 'text-[#29101F]/75 dark:text-[#F2C9D8]/80';
  return <span className={cn('text-xs font-medium whitespace-nowrap', tone)}>{display}</span>;
}
