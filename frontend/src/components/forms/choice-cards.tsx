"use client";

import { Check } from "lucide-react";
import { useId, type ComponentType, type ReactNode } from "react";
import { cn } from "@/utils";

/** Radio group rendered as selectable tiles (keyboard: arrows move, space selects). */
export function ChoiceCards<T extends string>({
  name,
  options,
  value,
  onChange,
  columns = 3,
  error,
  ariaLabel,
}: {
  name: string;
  options: { value: T; label: string; description?: ReactNode; icon?: ComponentType<{ className?: string }> }[];
  value: T | "";
  onChange: (v: T) => void;
  columns?: 2 | 3 | 4 | 6;
  error?: string;
  ariaLabel: string;
}) {
  const id = useId();
  // Counted by the width of the form, which is narrower than the screen next to a menu or inside a card.
  const cols = { 2: "grid-cols-2", 3: "grid-cols-2 @md:grid-cols-3", 4: "grid-cols-2 @[42rem]:grid-cols-4", 6: "grid-cols-2 @[17rem]:grid-cols-3 @[38rem]:grid-cols-6" }[columns];
  return (
    <div className="@container">
      <div role="radiogroup" aria-label={ariaLabel} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} data-field={name} className={cn("grid", columns === 6 ? "gap-2 @[20rem]:gap-2.5" : "gap-2.5", cols)}>
        {options.map((o) => {
          const checked = value === o.value;
          return (
            <label
              key={o.value}
              htmlFor={`${id}-${o.value}`}
              className={cn(
                "relative flex cursor-pointer flex-col rounded-xl border bg-surface py-3 transition-[border-color,background-color,box-shadow,scale] duration-150 active:scale-[0.98]",
                columns === 6 ? "px-2.5 @[20rem]:px-3.5" : "px-3.5",
                "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus",
                checked ? "border-primary bg-primary-soft shadow-[inset_0_0_0_1px_var(--primary)]" : "border-border-strong hover:border-subtle-foreground hover:shadow-sm",
                error && !checked && "border-danger/60",
              )}
            >
              <input
                id={`${id}-${o.value}`}
                type="radio"
                name={name}
                value={o.value}
                checked={checked}
                onChange={() => onChange(o.value)}
                className="sr-only"
              />
              {checked && (
                <span className="absolute right-2 top-2 flex size-[18px] animate-pop items-center justify-center rounded-full bg-primary text-primary-foreground" aria-hidden>
                  <Check className="size-3" strokeWidth={3.5} />
                </span>
              )}
              {o.icon && <o.icon className={cn("mb-2 size-6 transition-colors duration-150", checked ? "text-primary" : "text-muted-foreground")} />}
              <span className={cn("text-sm font-medium", checked && "text-primary-soft-foreground")}>{o.label}</span>
              {o.description && <span className="mt-0.5 text-xs leading-snug text-muted-foreground">{o.description}</span>}
            </label>
          );
        })}
      </div>
      {error && <p id={`${id}-error`} className="mt-2 animate-fade-up text-xs font-medium text-danger-foreground" role="alert">{error}</p>}
    </div>
  );
}
