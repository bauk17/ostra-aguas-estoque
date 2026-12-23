interface BottleIconProps {
  size?: number;
  className?: string;
}

export function BottleIcon({ size = 24, className }: BottleIconProps) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M9.5 2.5h5V6c2.5.8 4 2.3 4 4.5v11h-13v-11C5.5 8.3 7 6.8 9.5 6z" />
      <path d="M5.5 14c2.2-1.4 4.3-1.4 6.5 0s4.3 1.4 6.5 0" />
    </svg>
  );
}
