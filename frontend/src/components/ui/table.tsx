import type { ComponentProps } from "react";
import { cn } from "@/utils";

/**
 * Where the columns don't fit side by side, as on phones and tablets, the rows are cards
 * (.table-cards in globals.css): the first cell names the row and the others follow it. `fits` is
 * the room the columns need: 40rem (sm), 54rem (md), 58rem (lg) or 74rem (xl). Browsers forget what
 * a table element is once its display changes, so the roles say it.
 */
export function Table({ fits = "sm", className, children, ...props }: ComponentProps<"table"> & { fits?: "sm" | "md" | "lg" | "xl" }) {
  return (
    // relative: keeps absolutely positioned content (e.g. sr-only labels) inside the scroll area.
    <div data-fits={fits} className="table-frame relative w-full overflow-x-auto">
      <table role="table" className={cn("table-cards w-full border-collapse text-sm", className)} {...props}>
        {children}
      </table>
    </div>
  );
}

export function THead({ className, ...props }: ComponentProps<"thead">) {
  return <thead role="rowgroup" className={cn("border-b border-border bg-surface-muted/70", className)} {...props} />;
}

export function TH({ className, ...props }: ComponentProps<"th">) {
  return <th scope="col" role="columnheader" className={cn("whitespace-nowrap px-4 py-3 text-left text-xs font-semibold text-muted-foreground", className)} {...props} />;
}

export function TR({ className, ...props }: ComponentProps<"tr">) {
  return <tr role="row" className={cn("border-b border-border transition-colors duration-150 last:border-0 hover:bg-surface-muted/60", className)} {...props} />;
}

/**
 * `label` says what a bare number or date is on a card, where the column headers aren't in sight.
 * data-names-row marks the cell that names the row when that isn't the first; data-empty hides a
 * cell on cards, as it does by itself for "—".
 */
export function TD({ label, className, children, ...props }: ComponentProps<"td"> & { label?: string }) {
  return (
    <td role="cell" data-empty={children === "—" || undefined} className={cn("px-4 py-3 align-middle", className)} {...props}>
      {label && <span className="hidden font-sans text-xs text-subtle-foreground as-cards:inline" aria-hidden>{label} </span>}
      {children}
    </td>
  );
}
