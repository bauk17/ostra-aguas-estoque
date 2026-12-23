import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { StatusBadge } from '../../../components/ui/StatusBadge';

interface StatusMenuProps<Status extends string> {
  status: string;
  options: readonly Status[];
  onSelect: (status: Status) => void;
}

const OPTION_HEIGHT = 44;

export function StatusMenu<Status extends string>({
  status,
  options,
  onSelect,
}: StatusMenuProps<Status>) {
  const [isOpen, setIsOpen] = useState(false);
  const [opensUpward, setOpensUpward] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const closeOnOutsideClick = (event: MouseEvent) => {
      const clickedElement = event.target as Node;

      if (!containerRef.current?.contains(clickedElement)) {
        setIsOpen(false);
      }
    };

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);

    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isOpen]);

  const toggleMenu = () => {
    const container = containerRef.current;

    if (container) {
      const menuHeight = options.length * OPTION_HEIGHT;
      const spaceBelow = window.innerHeight - container.getBoundingClientRect().bottom;
      setOpensUpward(spaceBelow < menuHeight);
    }

    setIsOpen((current) => !current);
  };

  const handleSelect = (option: Status) => {
    setIsOpen(false);
    onSelect(option);
  };

  return (
    <div ref={containerRef} className="relative w-fit">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={toggleMenu}
        className="flex h-10 items-center gap-1"
      >
        <StatusBadge status={status} />
        <ChevronDown size={15} className="text-muted" />
      </button>

      {isOpen && (
        <div
          className={`absolute left-0 z-40 w-40 overflow-hidden rounded-[10px] border border-line bg-panel shadow-lg ${
            opensUpward ? 'bottom-full' : 'top-full'
          }`}
        >
          {options.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => handleSelect(option)}
              className={`flex h-11 w-full items-center px-4 hover:bg-tint ${
                option === status ? 'bg-tint' : ''
              }`}
            >
              <StatusBadge status={option} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
