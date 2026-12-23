import { CircleCheck, CircleDashed, CircleX, Clock, Truck, type LucideIcon } from 'lucide-react';

interface StatusStyle {
  icon: LucideIcon;
  className: string;
}

const STATUS_STYLES: Record<string, StatusStyle> = {
  Pendente: { icon: Clock, className: 'text-warning' },
  'Em Rota': { icon: Truck, className: 'text-accent' },
  Entregue: { icon: CircleCheck, className: 'text-success' },
  Cancelado: { icon: CircleX, className: 'text-danger' },
};

const UNKNOWN_STATUS: StatusStyle = { icon: CircleDashed, className: 'text-muted' };

export function StatusBadge({ status }: { status: string }) {
  const { icon: Icon, className } = STATUS_STYLES[status] ?? UNKNOWN_STATUS;

  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap font-semibold ${className}`}>
      <Icon size={17} aria-hidden="true" />
      {status}
    </span>
  );
}
