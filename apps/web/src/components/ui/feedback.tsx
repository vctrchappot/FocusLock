import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

const tones = {
  info: 'bg-primary-soft text-foreground',
  warning: 'bg-warning-soft text-foreground',
  danger: 'bg-danger-soft text-foreground',
  success: 'bg-muted text-foreground',
} as const;

export function Alert({ tone = 'info', children, role }: { tone?: keyof typeof tones; children: ReactNode; role?: 'alert' | 'status' }) {
  return (
    <div role={role ?? (tone === 'danger' ? 'alert' : 'status')} className={cn('rounded-control px-3 py-2 text-sm', tones[tone])}>
      {children}
    </div>
  );
}

const badgeTones = {
  neutral: 'bg-muted text-muted-foreground',
  primary: 'bg-primary-soft text-primary',
  success: 'bg-muted text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
} as const;

export function Badge({ tone = 'neutral', children }: { tone?: keyof typeof badgeTones; children: ReactNode }) {
  return <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', badgeTones[tone])}>{children}</span>;
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-panel border border-dashed border-border-strong px-6 py-10 text-center">
      <p className="text-sm font-medium">{title}</p>
      {children ? <div className="mt-1 text-sm text-muted-foreground">{children}</div> : null}
    </div>
  );
}
