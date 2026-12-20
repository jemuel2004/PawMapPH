import Link from "next/link";
import { Mail, Phone } from "lucide-react";
import { Logo } from "@/components/shared/brand";
import { getCurrentUser } from "@/services/auth";
import { getPublicSettings } from "@/services/settings";
import { telHref } from "@/utils";
import { offers, type Permission } from "@pawmap/shared/permissions";

/** `needs`: left out for a role that can't do it. */
const COLUMNS: { title: string; links: { href: string; label: string; needs?: Permission }[] }[] = [
  {
    title: "Explore",
    links: [
      { href: "/map", label: "Animal map" },
      { href: "/animals", label: "Animal directory" },
      { href: "/adopt", label: "Adopt a pet" },
      { href: "/lost-found", label: "Lost and found pets" },
      { href: "/services", label: "Vets and shelters" },
    ],
  },
  {
    title: "Take action",
    links: [
      { href: "/report", label: "Report an animal in need", needs: "reporting.create" },
      { href: "/lost-found/new", label: "Post a lost or found pet", needs: "posts.create" },
      { href: "/account/reports", label: "Track my reports" },
      { href: "/feedback", label: "Send a correction", needs: "corrections.create" },
    ],
  },
];

export async function SiteFooter() {
  const [settings, user] = await Promise.all([getPublicSettings(), getCurrentUser()]);
  const hotline = settings.hotline;
  const email = settings.contactEmail;
  return (
    // The bottom padding keeps the last line clear of the phone tab bar.
    <footer className="on-nav no-print mt-20 bg-nav-deep pb-[var(--mobile-bottom-ui,0px)]">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.6fr_1fr_1fr] lg:gap-16">
        <div className="max-w-sm">
          <Logo src={settings.logoUrl} />
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            A shared map for rescuers, shelters and everyday people looking out for animals across the Philippines.
          </p>
          {(hotline || email) && (
            <ul className="mt-5 space-y-2 text-sm">
              {hotline && (
                <li>
                  <a href={telHref(hotline)} className="group inline-flex items-center gap-2.5 font-medium text-foreground">
                    <span className="flex size-8 items-center justify-center rounded-full bg-surface-muted text-primary transition-colors duration-150 group-hover:bg-primary-soft">
                      <Phone className="size-4" />
                    </span>
                    <span className="link-grow">Rescue hotline {hotline}</span>
                  </a>
                </li>
              )}
              {email && (
                <li>
                  <a href={`mailto:${email}`} className="group inline-flex items-center gap-2.5 text-muted-foreground transition-colors duration-150 hover:text-foreground">
                    <span className="flex size-8 items-center justify-center rounded-full bg-surface-muted text-primary transition-colors duration-150 group-hover:bg-primary-soft">
                      <Mail className="size-4" />
                    </span>
                    <span className="link-grow">{email}</span>
                  </a>
                </li>
              )}
            </ul>
          )}
        </div>
        {COLUMNS.map((col) => (
          <nav key={col.title} aria-label={col.title}>
            <h2 className="text-2xs font-semibold uppercase tracking-wider text-subtle-foreground">{col.title}</h2>
            <ul className="mt-4 space-y-2.5 pointer-coarse:space-y-4">
              {col.links.filter((l) => !l.needs || offers(user, l.needs)).map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="link-grow text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-border">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-5 sm:flex-row sm:items-start sm:justify-between sm:gap-8 sm:px-6">
          <p className="text-xs leading-relaxed text-subtle-foreground">
            © {new Date().getFullYear()} AniMap PH. Wildlife records from{" "}
            <a className="underline-offset-2 hover:underline" href="https://www.gbif.org" target="_blank" rel="noreferrer">GBIF.org</a>, clinic and
            shelter locations ©{" "}
            <a className="underline-offset-2 hover:underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>,
            boundaries from the Philippine Statistics Authority, basemap by OpenFreeMap.
          </p>
          <Link href="/cookies" className="link-grow shrink-0 text-xs font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground">
            Cookies
          </Link>
        </div>
      </div>
    </footer>
  );
}
