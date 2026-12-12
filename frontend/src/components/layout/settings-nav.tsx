import { ChevronRight, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { IconTile, type TileTone } from "@/components/ui/icon-tile";
import { cn } from "@/utils";
import { ActiveLink } from "./active-link";

export type SettingsItem = { href: string; label: string; description: string; icon: LucideIcon; tone: TileTone; exact?: boolean };
export type SettingsGroup = { label: string; items: SettingsItem[] };

/**
 * The settings menu: groups of pages, each with a coloured icon, a name and a short line on what is
 * there. A card beside the page on wide screens; a row that scrolls sideways on phones and tablets.
 */
export function SettingsNav({ groups }: { groups: SettingsGroup[] }) {
  return (
    <nav
      aria-label="Settings"
      data-scroll-row
      className="edge-fade -mx-4 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 lg:sticky lg:top-24 lg:mx-0 lg:overflow-visible lg:rounded-2xl lg:border lg:border-border lg:bg-surface lg:p-3 lg:shadow-xs"
    >
      <div className="flex w-max gap-2 lg:block lg:w-auto">
        {groups.map((group) => (
          <div key={group.label} className="contents lg:block lg:[&+&]:mt-4">
            <p className="hidden px-2.5 pb-2 pt-1 text-2xs font-semibold uppercase tracking-[0.12em] text-subtle-foreground lg:block">{group.label}</p>
            <ul className="contents lg:block lg:space-y-1">
              {group.items.map((item) => (
                <li key={item.href} className="contents lg:block">
                  <ActiveLink
                    href={item.href}
                    exact={item.exact}
                    className={cn(
                      "group flex items-center gap-3 rounded-xl border border-border bg-surface py-1.5 pl-1.5 pr-3.5 text-sm transition-colors duration-150 hover:bg-surface-muted",
                      "data-[active=true]:border-primary/25 data-[active=true]:bg-primary-soft",
                      "lg:border-transparent lg:bg-transparent lg:p-2 lg:pr-2.5",
                    )}
                  >
                    <IconTile icon={item.icon} tone={item.tone} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-foreground group-data-[active=true]:text-primary-soft-foreground">{item.label}</span>
                      <span className="hidden truncate text-xs text-muted-foreground lg:block">{item.description}</span>
                    </span>
                    <ChevronRight
                      className="hidden size-4 shrink-0 text-subtle-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-data-[active=true]:text-primary lg:block"
                      aria-hidden
                    />
                  </ActiveLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  );
}

/** The heading of one settings page: its icon, name and one line on what it is for. */
export function SettingsHeading({ icon, tone, title, description, actions }: { icon: LucideIcon; tone: TileTone; title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <IconTile icon={icon} tone={tone} size="lg" />
      <div className="min-w-48 flex-1">
        <h2 className="font-display text-xl font-semibold leading-7 text-foreground">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Shown above settings that the person may look at but not change. */
export function ReadOnlyNote() {
  return <p className="rounded-xl border border-border bg-surface-muted px-4 py-3 text-sm text-muted-foreground">You can see these settings, but your role can&apos;t change them.</p>;
}
