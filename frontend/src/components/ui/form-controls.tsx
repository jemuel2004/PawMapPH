import { useId, type ComponentProps, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/utils";

const control =
  "w-full rounded-lg border border-border-strong bg-surface text-sm text-foreground shadow-xs transition-[border-color,box-shadow] duration-150 " +
  "placeholder:text-subtle-foreground hover:border-[color-mix(in_srgb,var(--border-strong)_70%,var(--foreground))] " +
  "focus:border-focus focus:outline-none focus:ring-3 focus:ring-[color-mix(in_srgb,var(--focus)_20%,transparent)] " +
  "disabled:cursor-not-allowed disabled:bg-surface-muted disabled:opacity-70 " +
  "aria-invalid:animate-shake aria-invalid:border-danger aria-invalid:focus:ring-[color-mix(in_srgb,var(--danger)_20%,transparent)]";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(control, "h-10 px-3.5", className)} {...props} />;
}

export function Textarea({ className, rows = 4, ...props }: ComponentProps<"textarea">) {
  return <textarea rows={rows} className={cn(control, "min-h-24 px-3.5 py-2.5 leading-relaxed", className)} {...props} />;
}

/** Native select: keyboard, mobile pickers and form submission all work for free. */
export function Select({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <div className={cn("relative", className)}>
      <select className={cn(control, "h-10 appearance-none pl-3.5 pr-9")} {...props}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" aria-hidden />
    </div>
  );
}

export function Checkbox({ className, label, description, ...props }: ComponentProps<"input"> & { label: ReactNode; description?: ReactNode }) {
  const id = useId();
  return (
    <div className={cn("flex items-start gap-2.5", className)}>
      <input
        id={props.id ?? id}
        type="checkbox"
        className="mt-0.5 size-[18px] shrink-0 rounded border-border-strong accent-[var(--primary)]"
        {...props}
      />
      <label htmlFor={props.id ?? id} className="text-sm leading-snug">
        <span className="text-foreground">{label}</span>
        {description && <span className="mt-0.5 block text-xs text-muted-foreground">{description}</span>}
      </label>
    </div>
  );
}

export function Radio({ className, label, description, ...props }: ComponentProps<"input"> & { label: ReactNode; description?: ReactNode }) {
  const id = useId();
  return (
    <div className={cn("flex items-start gap-2.5", className)}>
      <input id={props.id ?? id} type="radio" className="mt-0.5 size-[18px] shrink-0 accent-[var(--primary)]" {...props} />
      <label htmlFor={props.id ?? id} className="text-sm leading-snug">
        <span className="text-foreground">{label}</span>
        {description && <span className="mt-0.5 block text-xs text-muted-foreground">{description}</span>}
      </label>
    </div>
  );
}

/** Label + control + hint + error, wired with aria attributes. */
export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  optional,
  className,
  children,
}: {
  label: ReactNode;
  htmlFor?: string;
  hint?: ReactNode;
  error?: string | null;
  required?: boolean;
  optional?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("space-y-2", className)}>
      <label htmlFor={htmlFor} className="flex items-baseline gap-1.5 text-sm font-medium text-foreground">
        {label}
        {required && <span className="text-danger" aria-hidden>*</span>}
        {optional && <span className="text-xs font-normal text-subtle-foreground">Optional</span>}
      </label>
      {children}
      {error ? (
        <p id={htmlFor ? `${htmlFor}-error` : undefined} className="animate-fade-up text-xs font-medium text-danger-foreground" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={htmlFor ? `${htmlFor}-hint` : undefined} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/**
 * A titled section of a form. The title sits beside the fields when the form
 * is wide enough for both (56rem), and above them otherwise, so fields never
 * get squeezed inside cards and dialogs.
 */
export function FieldGroup({ title, description, children, className }: { title: string; description?: string; children: ReactNode; className?: string }) {
  return (
    <fieldset className={cn("@container min-w-0 border-t border-border pt-8 first:border-t-0 first:pt-0", className)}>
      <div className="grid gap-x-10 gap-y-4 @4xl:grid-cols-[230px_1fr]">
        <div>
          <legend className="text-base font-semibold text-foreground">{title}</legend>
          {description && <p className="mt-1 max-w-prose text-sm text-muted-foreground">{description}</p>}
        </div>
        <div className="min-w-0 space-y-5">{children}</div>
      </div>
    </fieldset>
  );
}
