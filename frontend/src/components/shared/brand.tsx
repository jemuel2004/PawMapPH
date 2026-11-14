import Link from "next/link";
import { cn } from "@/utils";

/** Map pin with a paw in the negative space. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7", className)} aria-hidden>
      <path
        d="M16 2C9.9 2 5 6.8 5 12.8c0 7.6 9.2 16 10.2 16.9a1.2 1.2 0 0 0 1.6 0C17.8 28.8 27 20.4 27 12.8 27 6.8 22.1 2 16 2Z"
        fill="var(--primary)"
      />
      <g fill="var(--primary-foreground)">
        <ellipse cx="16" cy="15.6" rx="3.9" ry="3.2" />
        <ellipse cx="11.2" cy="11.6" rx="1.55" ry="2" transform="rotate(-18 11.2 11.6)" />
        <ellipse cx="14.3" cy="9.2" rx="1.55" ry="2.05" transform="rotate(-6 14.3 9.2)" />
        <ellipse cx="17.7" cy="9.2" rx="1.55" ry="2.05" transform="rotate(6 17.7 9.2)" />
        <ellipse cx="20.8" cy="11.6" rx="1.55" ry="2" transform="rotate(18 20.8 11.6)" />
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

export function Logo({ href = "/", className, subtitle, src, onClick }: { href?: string; className?: string; subtitle?: string; src?: string | null; onClick?: () => void }) {
  return (
    <Link href={href} onClick={onClick} className={cn("group flex items-center gap-2.5 rounded-md", className)} aria-label="PawMap PH home">
      <BrandMark src={src} className="size-8 transition-transform duration-300 ease-out group-hover:-rotate-6 group-hover:scale-105" />
      <span className="flex flex-col leading-none">
        <span className="font-display text-xl font-bold leading-none text-foreground">
          PawMap<span className="ml-0.5 text-xs font-semibold text-primary">PH</span>
        </span>
        {subtitle && <span className="mt-1 text-2xs font-medium text-muted-foreground">{subtitle}</span>}
      </span>
    </Link>
  );
}
