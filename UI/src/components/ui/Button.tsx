import type { ButtonHTMLAttributes } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'icon' | 'dangerIcon';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

const LABELED = 'min-h-11 gap-2 px-4 font-semibold';
const ICON_ONLY = 'size-10 text-muted';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: `${LABELED} bg-accent text-on-accent hover:opacity-90`,
  secondary: `${LABELED} bg-tint text-accent hover:opacity-80`,
  icon: `${ICON_ONLY} hover:text-accent`,
  dangerIcon: `${ICON_ONLY} hover:text-danger`,
};

export function Button({
  variant = 'primary',
  type = 'button',
  className = '',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-[10px] transition disabled:cursor-not-allowed disabled:opacity-50 ${VARIANT_CLASSES[variant]} ${className}`}
      {...props}
    />
  );
}
