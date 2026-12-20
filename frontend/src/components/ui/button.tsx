import { Slot } from "radix-ui";
import { LoaderCircle } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/utils";

const variants = {
  primary: "bg-primary text-primary-foreground hover:bg-primary-hover shadow-xs",
  accent: "bg-accent text-accent-foreground hover:bg-accent-hover shadow-xs",
  secondary: "bg-surface text-foreground border border-border-strong hover:bg-surface-muted hover:border-subtle-foreground shadow-xs",
  ghost: "text-foreground hover:bg-surface-muted",
  subtle: "bg-surface-muted text-foreground hover:bg-surface-sunken",
  danger: "bg-danger text-white hover:bg-[color-mix(in_srgb,var(--danger)_88%,black)] shadow-xs",
  "danger-ghost": "text-danger-foreground hover:bg-danger-soft",
  link: "text-primary underline-offset-4 hover:underline px-0 h-auto active:scale-100",
} as const;

/** The small ones are larger on touch screens, where a finger has to hit them. */
const sizes = {
  xs: "h-7 px-2 text-xs gap-1 rounded-md pointer-coarse:h-9 pointer-coarse:px-3",
  sm: "h-9 px-3 text-sm gap-1.5 rounded-lg pointer-coarse:h-10",
  md: "h-10 px-4 text-sm gap-2 rounded-lg",
  lg: "h-12 px-6 text-base gap-2 rounded-xl",
  icon: "size-10 rounded-lg",
  "icon-sm": "size-9 rounded-lg pointer-coarse:size-10",
} as const;

export type ButtonProps = ComponentProps<"button"> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  loading?: boolean;
  asChild?: boolean;
};

export function buttonClass(variant: keyof typeof variants = "primary", size: keyof typeof sizes = "md", className?: string) {
  return cn(
    "inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap font-medium",
    "transition-[background-color,color,border-color,opacity,scale] duration-150 ease-out",
    "active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-[1.125em] [&_svg]:shrink-0",
    variants[variant],
    sizes[size],
    className,
  );
}

export function Button({ variant = "primary", size = "md", loading, asChild, className, children, disabled, ...props }: ButtonProps) {
  if (asChild) {
    return (
      <Slot.Root className={buttonClass(variant, size, className)} {...(props as ComponentProps<typeof Slot.Root>)}>
        {children}
      </Slot.Root>
    );
  }
  return (
    <button
      type="button"
      className={buttonClass(variant, size, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && <LoaderCircle className="animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
