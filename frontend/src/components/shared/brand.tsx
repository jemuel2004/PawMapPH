import Link from "next/link";
import { cn } from "@/utils";

/**
 * The AniMap mark: a map pin with a heart in it and a little bird perched on top, for every animal and
 * not only pets. The same drawing is in app/icon.svg and scripts/make-app-icons.mjs.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7", className)} aria-hidden>
      <g fill="var(--primary)">
        <path d="M16 8.1c-4.9 0-8.8 3.9-8.8 8.8 0 6.1 7.4 12.8 8.1 13.5a1 1 0 0 0 1.4 0c.7-.7 8.1-7.4 8.1-13.5 0-4.9-3.9-8.8-8.8-8.8Z" />
        <circle cx="17.6" cy="3.35" r="1.9" />
        <ellipse cx="15" cy="5.2" rx="3.35" ry="2.25" transform="rotate(-16 15 5.2)" />
        <path d="m12.6 4.25-2.25-1.85c-.3-.25-.65 0-.5.35l1.85 3.2Zm6.7-1.45 1.6.75-1.6.65Z" />
      </g>
      <g fill="var(--primary-foreground)">
        <path d="M16 21.67c-.26 0-.51-.09-.7-.27-3.26-2.86-5-4.52-5-6.63 0-1.7 1.33-3.04 2.99-3.04 1.1 0 2.08.57 2.71 1.49.64-.92 1.61-1.49 2.71-1.49 1.66 0 2.99 1.34 2.99 3.04 0 2.12-1.75 3.77-5 6.63-.19.18-.44.27-.7.27Z" />
        <circle cx="18.15" cy="3" r=".45" />
      </g>
    </svg>
  );
}

/** The uploaded round logo when an admin has set one, otherwise the built-in pin. */
export function BrandMark({ src, className }: { src?: string | null; className?: string }) {
  if (!src) return <LogoMark className={className} />;
  // eslint-disable-next-line @next/next/no-img-element -- small, already-optimised square image
  return <img src={src} alt="" decoding="async" className={cn("size-7 shrink-0 rounded-full object-cover ring-1 ring-border", className)} />;
}

export function Logo({ href = "/", className, markClassName, subtitle, src, onClick }: { href?: string; className?: string; markClassName?: string; subtitle?: string; src?: string | null; onClick?: () => void }) {
  return (
    <Link href={href} onClick={onClick} className={cn("flex items-center gap-2.5 rounded-md", className)}>
      <BrandMark src={src} className={cn("size-8", markClassName)} />
      <span className="flex flex-col leading-none">
        <span className="whitespace-nowrap font-display text-xl font-bold leading-none text-foreground">
          AniMap<span className="text-xs font-semibold text-primary"> PH</span>
        </span>
        {subtitle && <span className="mt-1 whitespace-nowrap text-2xs font-medium text-muted-foreground">{subtitle}</span>}
        <span className="sr-only"> home</span>
      </span>
    </Link>
  );
}
