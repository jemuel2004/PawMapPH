"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dialog as D } from "radix-ui";
import { HeartHandshake, House, Map, PawPrint, Phone, Search, Siren, Stethoscope } from "lucide-react";
import { motion } from "motion/react";
import { useState, type ComponentType } from "react";
import { buttonClass } from "@/components/ui/button";
import { cn, telHref } from "@/utils";
import { ThemeSwitcher } from "./theme";

type NavItem = { href: string; label: string; icon: ComponentType<{ className?: string }>; hint: string };

export const SITE_NAV: NavItem[] = [
  { href: "/map", label: "Map", icon: Map, hint: "Rescues, wildlife and services" },
  { href: "/animals", label: "Animals", icon: PawPrint, hint: "Species in the Philippines" },
  { href: "/adopt", label: "Adopt", icon: HeartHandshake, hint: "Pets waiting for a home" },
  { href: "/lost-found", label: "Lost & found", icon: Search, hint: "Missing and found pets" },
  { href: "/services", label: "Vets & shelters", icon: Stethoscope, hint: "Clinics and rescue groups" },
];

const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

// The highlight glides between items instead of jumping.
const GLIDE = { type: "spring", stiffness: 480, damping: 38 } as const;

/** Wide screens: the sections in the header bar, with a highlight that slides to the current one. */
export function SiteNavLinks() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="hidden items-center lg:flex">
      {SITE_NAV.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative whitespace-nowrap rounded-full px-2.5 py-2 xl:px-3.5 text-sm font-medium outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-focus",
              active ? "text-primary" : "text-muted-foreground hover:bg-surface-muted hover:text-foreground",
            )}
          >
            {active && <motion.span layoutId="site-nav-pill" className="absolute inset-0 rounded-full bg-primary-soft" transition={GLIDE} />}
            <span className="relative">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function Tab({ href, label, icon: Icon, active, onClick }: { href: string; label: string; icon: NavItem["icon"]; active: boolean; onClick: () => void }) {
  return (
    <Link
      href={href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-2xs font-medium outline-none transition-[color,scale] duration-150 focus-visible:ring-2 focus-visible:ring-focus active:scale-95",
        active ? "text-primary" : "text-muted-foreground",
      )}
    >
      <span className="relative flex h-7 w-12 items-center justify-center">
        {active && <motion.span layoutId="site-tab-pill" className="absolute inset-0 rounded-full bg-primary-soft" transition={GLIDE} />}
        <Icon className="relative size-5" />
      </span>
      <span className="max-w-full truncate">{label}</span>
    </Link>
  );
}

/**
 * Phones and tablets: a floating tab bar for the places people go most, with
 * reporting in the middle, and a Menu tab that slides the rest up from the bar.
 * It reserves --mobile-bottom-ui (globals.css) so toasts stay above it. On a phone held
 * sideways it is a rail at the left instead (--side-rail).
 */
export function MobileTabBar({ signedIn, canReport, hotline }: { signedIn: boolean; canReport: boolean; hotline?: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  // With the menu open no tab is "current": the Menu tab is.
  const at = (href: string) => !open && isActive(pathname, href);

  return (
    // Not modal: the bar stays usable above the dimmed page while the menu is open.
    <D.Root open={open} onOpenChange={setOpen} modal={false}>
      {open && <div aria-hidden onClick={close} className="fixed inset-0 z-40 animate-fade-in touch-none bg-black/45 backdrop-blur-[2px] lg:hidden" />}
      <nav
        aria-label="Quick navigation"
        className={
          "mobile-tab-bar on-nav no-print fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-50 mx-auto flex h-16 max-w-md items-stretch gap-0.5 rounded-2xl px-1.5 py-1.5 ring-1 ring-white/10 backdrop-blur-xl lg:hidden " +
          "bg-[linear-gradient(100deg,color-mix(in_srgb,var(--nav-deep)_96%,transparent),color-mix(in_srgb,var(--nav)_94%,transparent)_60%)] " +
          "shadow-[inset_0_1px_0_rgb(255_255_255/0.08),0_14px_32px_-10px_rgb(0_0_0/0.55)] " +
          "short:inset-x-auto short:bottom-0 short:left-0 short:top-[calc(var(--site-header)+env(safe-area-inset-top))] short:mx-0 short:h-auto short:w-[var(--side-rail)] short:flex-col " +
          "short:rounded-none short:py-1 short:pl-[calc(0.375rem+env(safe-area-inset-left))] short:shadow-none short:ring-0"
        }
      >
        <Tab href="/" label="Home" icon={House} active={at("/")} onClick={close} />
        <Tab href="/map" label="Map" icon={Map} active={at("/map")} onClick={close} />
        {canReport && (
          <Link
            href="/report"
            onClick={close}
            aria-label="Report an animal in need"
            className="relative -top-4 mx-1 flex size-14 shrink-0 items-center justify-center self-center rounded-full bg-accent text-accent-foreground shadow-[0_8px_20px_-6px_rgb(0_0_0/0.55)] ring-4 ring-nav outline-none transition-[scale,background-color] duration-150 hover:bg-accent-hover focus-visible:ring-focus active:scale-95 short:top-0 short:my-0.5 short:size-11 short:shadow-none short:ring-0 short:focus-visible:ring-2"
          >
            <Siren className="size-6" />
          </Link>
        )}
        <Tab href="/lost-found" label="Lost pets" icon={Search} active={at("/lost-found")} onClick={close} />
        <D.Trigger
          className={cn(
            "flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-2xs font-medium outline-none transition-[color,scale] duration-150 focus-visible:ring-2 focus-visible:ring-focus active:scale-95",
            open ? "text-primary" : "text-muted-foreground",
          )}
        >
          <span className="relative flex h-7 w-12 items-center justify-center">
            {open && <motion.span layoutId="site-tab-pill" className="absolute inset-0 rounded-full bg-primary-soft" transition={GLIDE} />}
            {/* Three bars that fold into a cross while the menu is open. */}
            <span className="relative block size-5" aria-hidden>
              <span className={cn("absolute inset-x-0.5 top-[5px] h-0.5 rounded-full bg-current transition-[translate,rotate] duration-200 ease-out", open && "translate-y-[5px] rotate-45")} />
              <span className={cn("absolute inset-x-0.5 top-[10px] h-0.5 rounded-full bg-current transition-opacity duration-150", open && "opacity-0")} />
              <span className={cn("absolute inset-x-0.5 top-[15px] h-0.5 rounded-full bg-current transition-[translate,rotate] duration-200 ease-out", open && "-translate-y-[5px] -rotate-45")} />
            </span>
          </span>
          {open ? "Close" : "Menu"}
        </D.Trigger>
      </nav>

      <D.Portal>
        <D.Content
          onOpenAutoFocus={(e) => e.preventDefault()}
          className={
            "on-nav fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-h-[min(70dvh,34rem)] max-w-md origin-bottom overflow-y-auto rounded-2xl bg-nav p-3 outline-none ring-1 ring-white/10 lg:hidden " +
            "shadow-[0_24px_48px_-12px_rgb(0_0_0/0.6)] data-[state=open]:animate-fade-up data-[state=closed]:animate-fade-out " +
            "short:inset-x-auto short:bottom-2 short:left-[calc(var(--side-rail)+0.5rem)] short:top-[calc(var(--site-header)+env(safe-area-inset-top)+0.5rem)] short:mx-0 short:max-h-none short:w-[calc(100vw-var(--side-rail)-1rem)] short:max-w-xl"
          }
        >
          <D.Title className="sr-only">Menu</D.Title>
          <D.Description className="sr-only">All sections of AniMap PH</D.Description>
          <ul className="grid gap-1 short:grid-cols-2">
            {SITE_NAV.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <li key={item.href} className="min-w-0">
                  <Link
                    href={item.href}
                    onClick={close}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-2.5 py-2.5 outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-focus",
                      active ? "bg-primary-soft" : "hover:bg-surface-muted",
                    )}
                  >
                    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", active ? "bg-primary text-primary-foreground" : "bg-surface-muted text-primary")}>
                      <item.icon className="size-5" />
                    </span>
                    <span className="min-w-0">
                      <span className={cn("block text-base font-medium", active ? "text-primary" : "text-foreground")}>{item.label}</span>
                      <span className="block truncate text-xs text-muted-foreground">{item.hint}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          {hotline && (
            <a href={telHref(hotline)} className={buttonClass("secondary", "md", "mt-3 w-full")}>
              <Phone /> Call the rescue hotline · {hotline}
            </a>
          )}
          {!signedIn && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Link href="/login" onClick={close} className={buttonClass("secondary", "md")}>Sign in</Link>
              <Link href="/register" onClick={close} className={buttonClass("primary", "md")}>Create account</Link>
            </div>
          )}
          <div className="mt-3 border-t border-border pt-3">
            <p className="mb-2 px-1 text-xs text-subtle-foreground">Appearance</p>
            <ThemeSwitcher />
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
