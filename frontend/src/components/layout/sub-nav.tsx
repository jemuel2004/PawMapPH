"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import { useEffect, useId, useRef } from "react";
import { cn } from "@/utils";
import { formatNumber } from "@pawmap/shared/format";

type Item = {
  href: string;
  label: string;
  exact?: boolean;
  count?: number;
  /** Whether this tab is open, when the page knows better than its address does. */
  active?: boolean;
};

/**
 * Underlined tab navigation between sibling pages. Tabs may differ only by a
 * query parameter (e.g. ?tab=applications); those parameters are compared too.
 */
export function SubNav({ items, className }: { items: Item[]; className?: string }) {
  const pathname = usePathname();
  const search = useSearchParams();
  const underline = useId();
  const parsed = items.map((i) => {
    const [path, query = ""] = i.href.split("?");
    return { ...i, path, params: new URLSearchParams(query) };
  });

  const isActive = (item: (typeof parsed)[number]) => {
    const pathMatch = item.exact ? pathname === item.path : pathname === item.path || pathname.startsWith(`${item.path}/`);
    if (!pathMatch) return false;
    // Keys that distinguish tabs sharing this path.
    const keys = new Set(parsed.filter((o) => o.path === item.path).flatMap((o) => [...o.params.keys()]));
    for (const key of keys) {
      if ((search.get(key) ?? null) !== (item.params.get(key) ?? null)) {
        // The first tab without the key counts as the default when the key is absent.
        if (!(item.params.get(key) === null && search.get(key) === null)) return false;
      }
    }
    return true;
  };

  // Where the tabs are wider than a phone, the open one is scrolled into view.
  const row = useRef<HTMLElement>(null);
  useEffect(() => {
    const open = row.current?.querySelector<HTMLElement>("[aria-current=page]");
    if (open) row.current!.scrollLeft = open.offsetLeft - (row.current!.clientWidth - open.offsetWidth) / 2;
  }, [pathname, search]);

  return (
    <nav ref={row} className={cn("edge-fade relative -mb-px flex gap-1 overflow-x-auto overflow-y-hidden", className)} aria-label="Section">
      {parsed.map((item) => {
        const active = item.active ?? isActive(item);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex shrink-0 items-center gap-2 px-3 pb-3.5 pt-3 md:px-2.5 lg:px-3.5 text-sm font-medium transition-colors duration-150",
              active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {item.label}
            {item.count ? (
              <span className={cn("tabular rounded-full px-1.5 text-2xs font-semibold leading-5", active ? "bg-primary-soft text-primary-soft-foreground" : "bg-surface-sunken text-muted-foreground")}>
                {formatNumber(item.count)}
              </span>
            ) : null}
            {active && (
              <motion.span
                layoutId={underline}
                className="absolute inset-x-2 bottom-0 h-[3px] rounded-t-full bg-primary"
                transition={{ type: "spring", stiffness: 480, damping: 38 }}
              />
            )}
          </Link>
        );
      })}
    </nav>
  );
}
