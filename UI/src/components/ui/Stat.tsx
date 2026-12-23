import type { ReactNode } from 'react';

type StatTone = 'default' | 'success' | 'warning' | 'danger';

interface StatProps {
  label: string;
  value: ReactNode;
  icon?: ReactNode;
  note?: ReactNode;
  tone?: StatTone;
}

const TONE_CLASSES: Record<StatTone, string> = {
  default: 'text-accent',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
};

export function StatRow({ children }: { children: ReactNode }) {
  return <section className="mb-7 flex flex-wrap gap-x-6 xl:gap-x-7 gap-y-5">{children}</section>;
}

export function Stat({ label, value, icon, note, tone = 'default' }: StatProps) {
  return (
    <div>
      <p className="flex items-center gap-1.5 text-sm text-muted">
        {icon && <span className={TONE_CLASSES[tone]}>{icon}</span>}
        {label}
      </p>
      <p className="mt-0.5 text-2xl xl:text-[28px] font-semibold leading-tight tracking-tight">{value}</p>
      {note && <div className="text-sm text-muted">{note}</div>}
    </div>
  );
}
