import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Children, type ComponentProps, type ReactNode } from "react";
import { cn, initials } from "@/utils";

export function PageHeader({
  title,
  description,
  actions,
  breadcrumbs,
  meta,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  breadcrumbs?: { label: string; href?: string }[];
  meta?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("mb-7", className)}>
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav aria-label="Breadcrumb" className="mb-2.5">
          <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
            {breadcrumbs.map((b, i) => (
              <li key={i} className="flex items-center gap-1">
                {i > 0 && <ChevronRight className="size-4 text-subtle-foreground" aria-hidden />}
                {b.href ? (
                  <Link href={b.href} className="rounded transition-colors duration-150 hover:text-foreground hover:underline">
                    {b.label}
                  </Link>
                ) : (
                  <span aria-current="page" className="text-foreground">{b.label}</span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      )}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold text-foreground sm:text-[1.75rem] sm:leading-9">{title}</h1>
          {description && <p className="mt-1.5 max-w-3xl text-pretty text-base text-muted-foreground">{description}</p>}
          {meta && <div className="mt-2.5 flex flex-wrap items-center gap-2">{meta}</div>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}

/** A text link, or plain text when there is nowhere to go (for example, a page outside the person's role). */
export function TextLink({ href, children, className }: { href: string | null | false | undefined; children: ReactNode; className?: string }) {
  return href ? <Link href={href} className={cn("text-primary hover:underline", className)}>{children}</Link> : <>{children}</>;
}

/** A bordered surface for grouping related content. */
export function Panel({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
  footer,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  footer?: ReactNode;
}) {
  return (
    <section className={cn("rounded-xl border border-border bg-surface shadow-xs", className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2.5 border-b border-border px-4 py-3.5 sm:px-5">
          {/* A title always has room to be read; actions that don't fit beside it go under it. */}
          <div className={cn("min-w-0 flex-1", description ? "basis-56" : "basis-32")}>
            {title && <h2 className="text-base font-semibold text-foreground">{title}</h2>}
            {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
          </div>
          {actions && <div data-panel-actions className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={bodyClassName ?? "px-4 py-4 sm:px-5 sm:py-5"}>{children}</div>
      {footer && <div className="border-t border-border px-4 py-3.5 sm:px-5">{footer}</div>}
    </section>
  );
}

/** What a list or panel shows when there is nothing in it: what's missing, and what to do next. */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      {icon && <div className="mb-3 text-subtle-foreground [&_svg]:size-7 [&_svg]:stroke-[1.5]" aria-hidden>{icon}</div>}
      <p className="text-base font-semibold text-foreground">{title}</p>
      {description && <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("shimmer rounded-md bg-surface-sunken", className)}
      aria-hidden
      {...props}
    />
  );
}

/**
 * Round profile picture. The initials sit underneath the photo, so they show
 * while it loads and if it ever fails, with no client-side code.
 */
export function Avatar({
  name,
  src,
  size = "md",
  className,
}: {
  name: string;
  src?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  const s = { sm: "size-8 text-2xs", md: "size-9 text-xs", lg: "size-12 text-sm", xl: "size-24 text-2xl" }[size];
  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary-soft font-semibold text-primary-soft-foreground",
        s,
        className,
      )}
      aria-hidden
    >
      {initials(name)}
      {src && (
        // eslint-disable-next-line @next/next/no-img-element -- small, already-optimised square image
        <img src={src} alt="" decoding="async" className="absolute inset-0 size-full rounded-full object-cover" />
      )}
    </span>
  );
}

/** Facts about a record, two to a row on phones. One without a value is left out. */
export function DescriptionList({ items, columns = 2, className }: {
  items: { label: string; value: ReactNode; wide?: boolean }[];
  columns?: 1 | 2 | 3;
  className?: string;
}) {
  const cols = { 1: "", 2: "grid-cols-2", 3: "grid-cols-2 lg:grid-cols-3" }[columns];
  const known = items.filter(({ value }) => value !== null && value !== undefined && value !== "" && value !== "—");
  return (
    <dl className={cn("grid gap-x-6 gap-y-5", cols, className)}>
      {known.map((item) => (
        <div key={item.label} className={cn("min-w-0", item.wide && "col-span-full")}>
          <dt className="text-xs font-medium text-muted-foreground">{item.label}</dt>
          <dd className="mt-1 break-words text-sm text-foreground">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ProgressBar({ value, tone = "primary", className, label }: { value: number; tone?: "primary" | "warning" | "danger"; className?: string; label?: string }) {
  const pct = Math.max(0, Math.min(100, value * 100));
  const fill = { primary: "bg-primary", warning: "bg-warning", danger: "bg-danger" }[tone];
  return (
    <div
      className={cn("h-2 w-full overflow-hidden rounded-full bg-surface-sunken", className)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      aria-label={label}
    >
      <div className={cn("h-full rounded-full transition-[width] duration-500 ease-out", fill)} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** A labelled figure (dataviz stat-tile contract: label, value, optional context). */
export function Stat({ label, value, hint, href, className }: { label: string; value: ReactNode; hint?: ReactNode; href?: string; className?: string }) {
  const body = (
    <>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="font-display mt-1.5 text-[1.75rem] font-semibold leading-8 text-foreground">{value}</dd>
      {hint && <dd className="mt-1 text-xs text-muted-foreground">{hint}</dd>}
    </>
  );
  const cell = "min-w-0 border-b border-r border-border px-4 py-4 sm:px-5";
  return href ? (
    <Link href={href} className={cn(cell, "group block transition-colors duration-150 hover:bg-surface-muted", className)}>
      <dl>{body}</dl>
    </Link>
  ) : (
    <dl className={cn(cell, className)}>{body}</dl>
  );
}

const STRIP_COLUMNS = {
  2: "grid-cols-2",
  3: "grid-cols-2 max-sm:[&>:last-child:nth-child(odd)]:col-span-2 sm:grid-cols-3",
  4: "grid-cols-2 lg:grid-cols-4",
  5: "grid-cols-2 max-sm:[&>:last-child:nth-child(odd)]:col-span-2 sm:grid-cols-3 xl:grid-cols-5",
  6: "grid-cols-2 sm:grid-cols-3 xl:grid-cols-6",
} as const;

/**
 * A grid of stats separated by hairlines instead of a row of cards: one row on wide screens unless
 * `columns` says otherwise. Each cell draws its right and bottom border; the frame clips the outer
 * ones. Where two share a row, the last of an odd number gets a whole one.
 */
export function StatStrip({ children, className, columns }: { children: ReactNode; className?: string; columns?: keyof typeof STRIP_COLUMNS }) {
  columns ??= Math.min(6, Math.max(2, Children.toArray(children).length)) as keyof typeof STRIP_COLUMNS;
  return (
    <div className={cn("overflow-hidden rounded-xl border border-border bg-surface shadow-xs", className)}>
      <div className={cn("-mb-px -mr-px grid", STRIP_COLUMNS[columns])}>{children}</div>
    </div>
  );
}
