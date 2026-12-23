import { Loader2 } from 'lucide-react';

interface TableMessageProps {
  columns: number;
  message: string;
  isLoading?: boolean;
}

export function TableMessage({ columns, message, isLoading = false }: TableMessageProps) {
  return (
    <tr>
      <td colSpan={columns}>
        <div className="flex items-center justify-center gap-2 py-8 text-muted">
          {isLoading && <Loader2 size={18} className="animate-spin text-accent" />}
          {message}
        </div>
      </td>
    </tr>
  );
}
