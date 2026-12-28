import type { ButtonHTMLAttributes, Ref } from "react";

const VARIANTS = {
  solid: "bg-ink text-surface border-ink hover:bg-ink-2 hover:border-ink-2",
  outline: "border-edge text-ink hover:border-ink hover:bg-raised",
  quiet: "border-transparent text-ink-2 hover:text-ink hover:bg-raised",
} as const;

export const buttonClass = (variant: keyof typeof VARIANTS = "outline") =>
  `inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-control border px-3.5 text-sm font-semibold transition-colors duration-(--duration-quick) disabled:pointer-events-none disabled:opacity-40 ${VARIANTS[variant]}`;

export function Button({
  variant,
  className = "",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof VARIANTS;
  ref?: Ref<HTMLButtonElement>;
}) {
  return <button type={type} className={`${buttonClass(variant)} ${className}`} {...props} />;
}
