interface FilterOption<Value extends string> {
  value: Value;
  label: string;
  count?: number;
}

interface FilterTabsProps<Value extends string> {
  label: string;
  options: readonly FilterOption<Value>[];
  value: Value;
  onChange: (value: Value) => void;
}

export function FilterTabs<Value extends string>({
  label,
  options,
  value,
  onChange,
}: FilterTabsProps<Value>) {
  return (
    <div role="group" aria-label={label} className="flex gap-6">
      {options.map((option) => {
        const isSelected = option.value === value;

        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onChange(option.value)}
            className={`relative h-11 whitespace-nowrap border-b-2 font-semibold transition-colors ${
              isSelected
                ? 'border-accent text-ink'
                : 'border-transparent text-muted hover:text-ink'
            }`}
          >
            {option.label}
            {Boolean(option.count) && (
              <span className="absolute -top-1 left-full -ml-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-xs font-semibold leading-none text-on-accent">
                {option.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
