import type { ComponentProps } from "react";
import { cn } from "@/utils";

export function Table({ className, children, ...props }: ComponentProps<"table">) {
  return (
    // relative: keeps absolutely positioned content (e.g. sr-only labels) inside the scroll area.
    <div className="relative w-full overflow-x-auto">
      <table className={cn("data-table w-full border-collapse text-sm", className)} {...props}>
        {children}
      </table>
    </div>
  );
}

export function THead({ className, ...props }: ComponentProps<"thead">) {
  return <thead className={cn("border-b border-border bg-surface-muted/70", className)} {...props} />;
}

export function TH({ className, ...props }: ComponentProps<"th">) {
  return <th scope="col" className={cn("whitespace-nowrap px-4 py-3 text-left text-xs font-semibold text-muted-foreground", className)} {...props} />;
}

export function TR({ className, ...props }: ComponentProps<"tr">) {
  return <tr className={cn("border-b border-border transition-colors duration-150 last:border-0 hover:bg-surface-muted/60", className)} {...props} />;
}

export function TD({ className, ...props }: ComponentProps<"td">) {
  return <td className={cn("px-4 py-3 align-middle", className)} {...props} />;
}
