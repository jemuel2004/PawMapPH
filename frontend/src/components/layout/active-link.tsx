"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * A link that knows whether its page is open: it sets aria-current and data-active, so the
 * surrounding markup (rendered on the server) can style the open page. In a row that scrolls
 * sideways (settings on phones), the open page is scrolled into view.
 */
export function ActiveLink({ href, exact, className, children }: { href: string; exact?: boolean; className?: string; children: ReactNode }) {
  const pathname = usePathname();
  const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const row = ref.current?.closest<HTMLElement>("[data-scroll-row]");
    if (active && row && row.scrollWidth > row.clientWidth) ref.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [active]);
  return (
    <Link ref={ref} href={href} aria-current={active ? "page" : undefined} data-active={active} className={className}>
      {children}
    </Link>
  );
}
