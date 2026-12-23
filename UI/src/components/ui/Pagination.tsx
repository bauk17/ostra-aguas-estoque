import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './Button';

interface PaginationProps {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
  summary: string;
}

export function Pagination({ page, totalPages, onChange, summary }: PaginationProps) {
  const lastPage = Math.max(totalPages, 1);

  return (
    <div className="mt-3 flex items-center justify-between text-sm text-muted">
      <span>{summary}</span>

      <div className="flex items-center gap-1">
        <Button
          variant="icon"
          aria-label="Página anterior"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
        >
          <ChevronLeft size={18} />
        </Button>
        <span>
          Página {page} de {lastPage}
        </span>
        <Button
          variant="icon"
          aria-label="Próxima página"
          disabled={page >= lastPage}
          onClick={() => onChange(page + 1)}
        >
          <ChevronRight size={18} />
        </Button>
      </div>
    </div>
  );
}
