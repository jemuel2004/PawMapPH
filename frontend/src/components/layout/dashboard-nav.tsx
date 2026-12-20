"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dialog as D, NavigationMenu as N } from "radix-ui";
import {
  BadgeCheck, Bell, ChartColumn, ChevronDown, ClipboardList, Copy, Database, ExternalLink, FileText, Gauge, Heart,
  HeartHandshake, House, Inbox, LayoutDashboard, Map, MapPinned, Megaphone, Menu, MessageSquare, PawPrint,
  RotateCcwClock, ScrollText, Search, Settings, Siren, Stethoscope, UserRound, Users, X,
} from "lucide-react";
import { motion } from "motion/react";
import { useState, type ComponentType } from "react";
import { Logo } from "@/components/shared/brand";
import { CommandPalette } from "@/components/shared/command-palette";
import { SheetContent } from "@/components/ui/dialog";
import { formatNumber } from "@pawmap/shared/format";
import { can, REPORT_PERMISSIONS, VERIFICATION_PERMISSIONS, type Permission } from "@pawmap/shared/permissions";
import { cn } from "@/utils";

export type NavArea = "admin" | "rescuer" | "shelter";
export type NavCounts = Record<string, number | null>;
type Item = {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  countKey?: string;
  exact?: boolean;
  /** Shown to people who hold any one of these, and to everyone in the area when left out. */
  needs?: readonly Permission[];
};
/** A labelled group is a menu in the top bar (a section in the phone drawer); an unlabelled one shows its links directly. */
type Group = { label?: string; short?: string; items: Item[] };

const NAV: Record<NavArea, Group[]> = {
  admin: [
    { items: [{ href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true }] },
    {
      label: "Operations",
      items: [
        { href: "/admin/rescues", label: "Rescue reports", icon: Siren, countKey: "rescues", needs: ["rescues.view"] },
        { href: "/admin/lost-found", label: "Lost and found", icon: Search, countKey: "lostFound", needs: ["lostfound.view"] },
        { href: "/admin/adoptions", label: "Adoptions", icon: Heart, needs: ["adoptions.view"] },
        { href: "/admin/feedback", label: "Feedback", icon: MessageSquare, countKey: "feedback", needs: ["feedback.view"] },
      ],
    },
    {
      label: "Records and data",
      short: "Records",
      items: [
        { href: "/admin/records", label: "Animal records", icon: MapPinned, needs: ["records.view"] },
        { href: "/admin/species", label: "Species", icon: PawPrint, needs: ["species.view"] },
        { href: "/admin/map", label: "Map management", icon: Map, needs: ["records.view"] },
        { href: "/admin/datasets", label: "Datasets", icon: Database, needs: ["datasets.view"] },
        { href: "/admin/verification", label: "Verification", icon: BadgeCheck, countKey: "verification", needs: VERIFICATION_PERMISSIONS },
        { href: "/admin/duplicates", label: "Duplicates", icon: Copy, countKey: "duplicates", needs: ["records.view", "rescues.view"] },
      ],
    },
    {
      label: "Directory",
      items: [
        { href: "/admin/shelters", label: "Shelters", icon: House, needs: ["shelters.view"] },
        { href: "/admin/services", label: "Veterinary services", icon: Stethoscope, needs: ["services.view"] },
      ],
    },
    {
      label: "Insights",
      items: [
        { href: "/admin/analytics", label: "Analytics", icon: ChartColumn, needs: ["analytics.view"] },
        { href: "/admin/reports", label: "Reports and exports", icon: FileText, needs: REPORT_PERMISSIONS },
      ],
    },
    {
      label: "System",
      items: [
        { href: "/admin/users", label: "Users", icon: Users, needs: ["users.view"] },
        { href: "/admin/notifications", label: "Notifications", icon: Megaphone, needs: ["notifications.view"] },
        { href: "/admin/audit", label: "Audit logs", icon: ScrollText, needs: ["audit.view"] },
        { href: "/admin/settings", label: "Settings", icon: Settings },
      ],
    },
  ],
  rescuer: [
    {
      items: [
        { href: "/rescuer", label: "Dashboard", icon: LayoutDashboard, exact: true },
        { href: "/rescuer/cases", label: "Assigned cases", icon: ClipboardList, countKey: "active", needs: ["cases.view"] },
        { href: "/rescuer/history", label: "Rescue history", icon: RotateCcwClock, needs: ["cases.view"] },
        { href: "/rescuer/notifications", label: "Notifications", icon: Bell, countKey: "unread" },
        { href: "/rescuer/profile", label: "Profile and availability", icon: UserRound },
      ],
    },
  ],
  shelter: [
    { items: [{ href: "/shelter", label: "Dashboard", icon: LayoutDashboard, exact: true }] },
    {
      label: "Animals and capacity",
      short: "Animals",
      items: [
        { href: "/shelter/animals", label: "Animals", icon: PawPrint, needs: ["shelter_animals.view"] },
        { href: "/shelter/capacity", label: "Capacity", icon: Gauge },
      ],
    },
    {
      label: "Adoptions",
      items: [
        { href: "/shelter/listings", label: "Adoption listings", icon: Heart, needs: ["shelter_listings.view"] },
        { href: "/shelter/applications", label: "Applications", icon: Inbox, countKey: "applications", needs: ["shelter_applications.view"] },
        { href: "/shelter/adoptions", label: "Adoption history", icon: HeartHandshake, needs: ["shelter_adoptions.view"] },
      ],
    },
    {
      items: [
        { href: "/shelter/profile", label: "Shelter profile", icon: House },
        { href: "/shelter/notifications", label: "Notifications", icon: Bell, countKey: "unread" },
      ],
    },
  ],
};

/** The parts of an area's navigation someone can use. A section with one page left is a plain link. */
function sectionsFor(area: NavArea, permissions: readonly Permission[]): Group[] {
  return NAV[area]
    .map((group) => ({ ...group, items: group.items.filter((item) => !item.needs || can({ permissions }, ...item.needs)) }))
    .filter((group) => group.items.length > 0)
    .map((group) => (group.items.length === 1 ? { items: group.items } : group));
}

const SUBTITLE: Record<NavArea, string> = { admin: "Administration", rescuer: "Rescuer", shelter: "Shelter management" };

function useIsActive() {
  const pathname = usePathname();
  return (item: Item) => (item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`));
}

function Count({ value }: { value?: number | null }) {
  if (!value) return null;
  return (
    <span className="tabular rounded-full bg-surface-sunken px-1.5 text-2xs font-semibold leading-5 text-foreground">
      {value > 999 ? "999+" : value}
    </span>
  );
}

// Top bar links and menu buttons: pills that tint on hover. The current one is
// marked by a mint highlight that slides from the previous section to it.
const pill =
  "group relative inline-flex h-9 items-center whitespace-nowrap rounded-full px-2.5 text-sm font-medium text-muted-foreground outline-none xl:h-10 xl:px-4 " +
  "transition-[background-color,color] duration-150 hover:bg-surface-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-focus " +
  "data-[state=open]:bg-surface-muted data-[state=open]:text-foreground";
const pillCurrent = "text-primary hover:bg-transparent hover:text-primary data-[state=open]:bg-transparent data-[state=open]:text-primary";

function Highlight() {
  return <motion.span layoutId="dashboard-nav-pill" className="absolute inset-0 rounded-full bg-primary-soft" transition={{ type: "spring", stiffness: 480, damping: 38 }} />;
}

/** `inBar`: the top bar of the narrowest phones has room for the name, not for the pin before it. */
export function DashboardBrand({ area, logoUrl, inBar, onNavigate }: { area: NavArea; logoUrl?: string | null; inBar?: boolean; onNavigate?: () => void }) {
  return (
    <Logo
      href={area === "admin" ? "/admin" : `/${area}`}
      subtitle={SUBTITLE[area]}
      src={logoUrl}
      onClick={onNavigate}
      className="shrink-0"
      markClassName={inBar ? "max-[22rem]:hidden" : undefined}
    />
  );
}

/** The search palette for a dashboard: every page of the area, plus records through the API. */
export function DashboardSearch({ area, permissions }: { area: NavArea; permissions: readonly Permission[] }) {
  const pages = [
    ...sectionsFor(area, permissions).flatMap((group) => group.items.map((item) => ({ label: item.label, href: item.href, group: group.label ?? SUBTITLE[area] }))),
    { label: "View public site", href: "/", group: "AniMap PH" },
    { label: "Animal map", href: "/map", group: "AniMap PH" },
    { label: "My profile", href: area === "admin" ? "/admin/settings/profile" : "/account/profile", group: "Account", keywords: "photo name settings" },
    ...(area === "admin" ? [{ label: "Password and sign-in", href: "/admin/settings/password", group: "Account", keywords: "codes devices sessions" }] : []),
  ];
  const held = (p: Permission) => can({ permissions }, p);
  const topics = [held("rescues.view") && "reports", held("cases.view") && "cases", held("users.view") && "users"].filter(Boolean);
  return <CommandPalette pages={pages} placeholder={`Search ${["pages", ...topics].join(", ")} and animals`} />;
}

/** Desktop navigation in the top bar: direct links, and a menu for each labelled section. */
export function TopNav({ area, permissions, counts }: { area: NavArea; permissions: readonly Permission[]; counts: NavCounts }) {
  const isActive = useIsActive();
  const sections = sectionsFor(area, permissions);
  const menus = sections.filter((g) => g.label);
  return (
    <N.Root aria-label={SUBTITLE[area]} delayDuration={60} className="hidden h-full lg:block [&>div]:h-full">
      <N.List className="flex h-full items-center gap-0.5 xl:gap-2">
        {sections.flatMap((group) =>
          group.label
            ? [
                <SectionMenu
                  key={group.label}
                  group={group}
                  counts={counts}
                  isActive={isActive}
                  // The last menus open toward the left so they stay on screen.
                  alignEnd={menus.indexOf(group) >= menus.length - 2 && menus.length > 2}
                />,
              ]
            : group.items.map((item) => (
                <N.Item key={item.href} className="flex h-full items-center">
                  <N.Link asChild active={isActive(item)}>
                    <Link href={item.href} className={cn(pill, isActive(item) && pillCurrent)}>
                      {isActive(item) && <Highlight />}
                      <span className="relative inline-flex items-center gap-1.5">
                        {item.label}
                        <Count value={item.countKey ? counts[item.countKey] : 0} />
                      </span>
                    </Link>
                  </N.Link>
                </N.Item>
              )),
        )}
      </N.List>
    </N.Root>
  );
}

function SectionMenu({
  group,
  counts,
  isActive,
  alignEnd,
}: {
  group: Group;
  counts: NavCounts;
  isActive: (item: Item) => boolean;
  alignEnd: boolean;
}) {
  const current = group.items.some(isActive);
  const waiting = group.items.reduce((sum, i) => sum + (i.countKey ? counts[i.countKey] ?? 0 : 0), 0);
  return (
    <N.Item value={group.label} className="relative flex h-full items-center">
      <N.Trigger className={cn(pill, current && pillCurrent)}>
        {current && <Highlight />}
        <span className="relative inline-flex items-center gap-1.5">
          {group.short ?? group.label}
          {waiting > 0 && <span className="size-1.5 rounded-full bg-warning" aria-label={`${formatNumber(waiting)} waiting`} />}
          <ChevronDown className="size-4 opacity-70 transition-transform duration-200 group-data-[state=open]:rotate-180" aria-hidden />
        </span>
      </N.Trigger>
      <N.Content
        className={cn(
          "absolute top-full z-50 mt-2 w-72 rounded-xl border border-border bg-nav-deep p-1.5 shadow-[0_18px_40px_-12px_rgb(0_0_0/0.55)]",
          "data-[state=open]:animate-dropdown-in data-[state=closed]:animate-dropdown-out",
          alignEnd ? "right-0 origin-top-right" : "left-0 origin-top-left",
        )}
      >
        <p className="px-2.5 pb-1.5 pt-1 text-2xs font-semibold uppercase tracking-wider text-subtle-foreground">{group.label}</p>
        <ul className="space-y-0.5">
          {group.items.map((item) => {
            const on = isActive(item);
            return (
              <li key={item.href}>
                <N.Link asChild active={on}>
                  <Link
                    href={item.href}
                    className={cn(
                      "group/item flex items-center gap-3 rounded-lg px-2 py-2 text-sm outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-focus",
                      on ? "bg-primary-soft font-medium text-primary" : "text-foreground hover:bg-surface-muted",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors duration-150",
                        on ? "bg-primary text-primary-foreground" : "bg-surface-muted text-primary group-hover/item:bg-primary-soft",
                      )}
                    >
                      <item.icon className="size-[18px]" />
                    </span>
                    <span className="flex-1 truncate">{item.label}</span>
                    <Count value={item.countKey ? counts[item.countKey] : 0} />
                  </Link>
                </N.Link>
              </li>
            );
          })}
        </ul>
      </N.Content>
    </N.Item>
  );
}

/** Phones and tablets: every section in a drawer from the left. */
export function MobileNav({ area, permissions, counts, logoUrl }: { area: NavArea; permissions: readonly Permission[]; counts: NavCounts; logoUrl?: string | null }) {
  const [open, setOpen] = useState(false);
  const isActive = useIsActive();
  const close = () => setOpen(false);
  return (
    <D.Root open={open} onOpenChange={setOpen}>
      <D.Trigger
        className="inline-flex size-10 shrink-0 items-center justify-center rounded-md text-foreground transition-colors duration-150 hover:bg-surface-muted lg:hidden"
        aria-label="Open navigation"
      >
        <Menu className="size-5" />
      </D.Trigger>
      <SheetContent side="left" title="Navigation" className="on-nav w-72 border-border bg-nav">
        <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border px-4">
          <DashboardBrand area={area} logoUrl={logoUrl} onNavigate={close} />
          <D.Close className="rounded-md p-2.5 text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground" aria-label="Close navigation">
            <X className="size-5" />
          </D.Close>
        </div>
        <nav aria-label={SUBTITLE[area]} className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {sectionsFor(area, permissions).map((group, gi) => (
            <div key={gi}>
              {group.label && <p className="mb-1 px-2.5 text-2xs font-semibold uppercase tracking-wider text-subtle-foreground">{group.label}</p>}
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const on = isActive(item);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={close}
                        aria-current={on ? "page" : undefined}
                        className={cn(
                          "flex h-10 items-center gap-3 rounded-lg px-2.5 text-sm transition-colors duration-150 pointer-coarse:h-11",
                          on ? "bg-primary-soft font-medium text-primary" : "text-muted-foreground hover:bg-surface-muted hover:text-foreground",
                        )}
                      >
                        <item.icon className="size-4 shrink-0" />
                        <span className="flex-1 truncate">{item.label}</span>
                        <Count value={item.countKey ? counts[item.countKey] : 0} />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        <div className="border-t border-border p-3">
          <Link
            href="/"
            onClick={close}
            className="flex h-10 items-center gap-3 rounded-lg px-2.5 text-sm text-muted-foreground transition-colors duration-150 hover:bg-surface-muted hover:text-foreground"
          >
            <ExternalLink className="size-4" /> View public site
          </Link>
        </div>
      </SheetContent>
    </D.Root>
  );
}
