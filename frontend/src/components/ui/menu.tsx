"use client";

import { DropdownMenu as M, Tooltip as T, Popover as P } from "radix-ui";
import { cloneElement, isValidElement, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/utils";

export const DropdownMenu = M.Root;
export const DropdownMenuTrigger = M.Trigger;
export const DropdownMenuGroup = M.Group;

export function DropdownMenuContent({ className, align = "end", sideOffset = 6, ...props }: ComponentProps<typeof M.Content>) {
  return (
    <M.Portal>
      <M.Content
        align={align}
        sideOffset={sideOffset}
        collisionPadding={8}
        className={cn(
          "z-50 min-w-48 origin-(--radix-dropdown-menu-content-transform-origin) overflow-hidden rounded-xl border border-border bg-surface p-1 text-sm shadow-lg",
          "data-[state=open]:animate-scale-in data-[state=closed]:animate-scale-out",
          className,
        )}
        {...props}
      />
    </M.Portal>
  );
}

export function DropdownMenuItem({ className, tone, icon, children, asChild, ...props }: ComponentProps<typeof M.Item> & { tone?: "danger"; icon?: ReactNode }) {
  const classes = cn(
    "flex cursor-pointer select-none items-center gap-2 rounded-md px-2.5 py-1.5 outline-none transition-colors duration-150 [&_svg]:size-4 [&_svg]:text-muted-foreground",
    "data-[highlighted]:bg-surface-muted data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
    tone === "danger" && "text-danger-foreground [&_svg]:text-danger-foreground data-[highlighted]:bg-danger-soft",
    className,
  );
  // With asChild, Radix slots onto a single element (e.g. a Link), so the icon goes inside it.
  if (asChild && isValidElement<{ children?: ReactNode }>(children)) {
    return (
      <M.Item asChild className={classes} {...props}>
        {cloneElement(children, undefined, <>{icon}{children.props.children}</>)}
      </M.Item>
    );
  }
  return (
    <M.Item className={classes} {...props}>
      {icon}
      {children}
    </M.Item>
  );
}

export function DropdownMenuLabel({ className, ...props }: ComponentProps<typeof M.Label>) {
  return <M.Label className={cn("px-2.5 pb-1 pt-1.5 text-xs font-medium text-subtle-foreground", className)} {...props} />;
}

export function DropdownMenuSeparator() {
  return <M.Separator className="-mx-1 my-1 h-px bg-border" />;
}

// --- Tooltip ---------------------------------------------------------------

export function TooltipProvider({ children }: { children: ReactNode }) {
  return <T.Provider delayDuration={300} skipDelayDuration={200}>{children}</T.Provider>;
}

export function Tooltip({ content, children, side = "top" }: { content: ReactNode; children: ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content
          side={side}
          sideOffset={6}
          className="z-[60] max-w-64 origin-(--radix-tooltip-content-transform-origin) rounded-md bg-foreground px-2 py-1 text-xs text-background shadow-md data-[state=closed]:animate-fade-out data-[state=delayed-open]:animate-scale-in data-[state=instant-open]:animate-fade-in"
        >
          {content}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}

// --- Popover ---------------------------------------------------------------

export const Popover = P.Root;
export const PopoverTrigger = P.Trigger;
export const PopoverClose = P.Close;

export function PopoverContent({ className, align = "start", sideOffset = 6, ...props }: ComponentProps<typeof P.Content>) {
  return (
    <P.Portal>
      <P.Content
        align={align}
        sideOffset={sideOffset}
        collisionPadding={8}
        className={cn(
          "z-50 origin-(--radix-popover-content-transform-origin) rounded-xl border border-border bg-surface p-3 shadow-lg outline-none",
          "data-[state=open]:animate-scale-in data-[state=closed]:animate-scale-out",
          className,
        )}
        {...props}
      />
    </P.Portal>
  );
}
