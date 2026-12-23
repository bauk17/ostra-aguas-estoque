import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { Button } from './Button';

interface ModalProps {
  title: string;
  description?: string;
  onClose: () => void;
  isDismissible?: boolean;
  children: ReactNode;
}

export function Modal({
  title,
  description,
  onClose,
  isDismissible = false,
  children,
}: ModalProps) {
  useEffect(() => {
    if (!isDismissible) {
      return;
    }

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [isDismissible, onClose]);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/50"
        onClick={isDismissible ? onClose : undefined}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative flex max-h-[92vh] w-full max-w-xl flex-col rounded-2xl bg-canvas shadow-xl"
      >
        <div className="flex items-start justify-between gap-4 px-7 pb-4 pt-6">
          <div>
            <h2 className="text-[22px] font-semibold leading-tight">{title}</h2>
            {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
          </div>
          <Button variant="icon" aria-label="Fechar" onClick={onClose} className="-mr-2 -mt-1">
            <X size={20} />
          </Button>
        </div>

        {children}
      </div>
    </div>
  );
}

export function ModalBody({ children }: { children: ReactNode }) {
  return <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-7 pb-6 pt-1">{children}</div>;
}

export function ModalFooter({ children }: { children: ReactNode }) {
  return <div className="flex justify-end gap-2 border-t border-line px-7 py-4">{children}</div>;
}
