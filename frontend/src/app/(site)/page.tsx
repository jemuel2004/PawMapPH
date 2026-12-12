import Image from "next/image";
import Link from "next/link";
import heroPhoto from "@/assets/hero-bacuit-bay.jpg";
import { ArrowRight, ClipboardCheck, HeartHandshake, MapPin, MapPinned, Maximize2, PawPrint, Search, Siren, Stethoscope, Truck } from "lucide-react";
import { LazyPreviewMap } from "@/components/map/lazy";
import { ListingCard } from "@/components/shared/listing-card";
import { buttonClass } from "@/components/ui/button";
import { RESCUE_OUTCOME_LABELS } from "@pawmap/shared/constants";
import { formatCompact, formatNumber, formatRelative } from "@pawmap/shared/format";
import { offers } from "@pawmap/shared/permissions";
import type { ActivityItem, ListingCard as Listing } from "@pawmap/shared/types";
import { api } from "@/services/api-client";
import { getCurrentUser } from "@/services/auth";
import { getPublicSettings } from "@/services/settings";
import { cn, labelOf } from "@/utils";

type Home = { stats: Record<string, number>; listings: Listing[]; activity: ActivityItem[] };

// Where people go from the home page. Reporting has the hero's main button, so it isn't repeated here.
const PATHS = [
  { href: "/lost-found", icon: Search, tint: "bg-serious-soft text-serious-foreground", title: "Lost or found a pet", text: "Post it and see possible matches nearby." },
  { href: "/adopt", icon: HeartHandshake, tint: "bg-primary-soft text-primary", title: "Adopt from a shelter", text: "Meet animals from verified shelters." },
  { href: "/services", icon: Stethoscope, tint: "bg-info-soft text-info-foreground", title: "Find a vet or shelter", text: "Clinics and rescue groups, with directions." },
  { href: "/animals", icon: PawPrint, tint: "bg-success-soft text-success-foreground", title: "Explore wildlife", text: "Species recorded across the country." },
];

const STEPS = [
  { icon: MapPin, title: "Pin the location", text: "Describe what you saw, add a photo and drop a pin where the animal is." },
  { icon: ClipboardCheck, title: "We review and assign", text: "A coordinator checks the report and assigns the nearest available rescuer." },
  { icon: Truck, title: "Follow the rescue", text: "Get updates as the rescuer responds, until the animal is safe." },
];

const ACTIVITY_DOT: Record<string, string> = {
  rescue: "bg-success",
  lost: "bg-serious",
  found: "bg-info",
  adoption: "bg-primary",
};

function SectionHeading({ title, text, action }: { title: string; text?: string; action?: { href: string; label: string } }) {
  return (
    <div className="mb-6 flex items-end justify-between gap-4">
      <div>
        <h2 className="font-display text-2xl font-semibold sm:text-[1.75rem]">{title}</h2>
        {text && <p className="mt-1.5 text-muted-foreground">{text}</p>}
      </div>
      {action && (
        <Link href={action.href} className="group hidden shrink-0 items-center gap-1.5 text-sm font-medium text-primary sm:inline-flex">
          <span className="link-grow">{action.label}</span> <ArrowRight className="nudge size-4" />
        </Link>
      )}
    </div>
  );
}

export default async function HomePage() {
  const [{ stats, listings, activity }, settings, user] = await Promise.all([api<Home>("/api/public/home"), getPublicSettings(), getCurrentUser()]);
  const canReport = offers(user, "reporting.create");

  const places = stats.services + stats.shelters;
  // Operational figures appear once there is something to count.
  const numbers = [
    { value: formatCompact(stats.records), label: "wildlife records" },
    { value: formatNumber(stats.species), label: "species and groups" },
    { value: formatNumber(places), label: "vets and shelters" },
    ...(stats.rescues_resolved_year > 0 ? [{ value: formatNumber(stats.rescues_resolved_year), label: "rescues resolved this year" }] : []),
    ...(stats.adoptions_year > 0 ? [{ value: formatNumber(stats.adoptions_year), label: "adoptions this year" }] : []),
  ].slice(0, 4);

  return (
    <div>
      {/* Hero over a photo of Bacuit Bay, El Nido (Palawan), shaded in forest green behind the text
          (globals.css .hero-shade). The text column takes the header's light-on-forest colors. */}
      <section className="relative isolate overflow-hidden">
        {/* Below lg the hero is taller than wide, so the cropped photo is drawn wider than the screen. */}
        <Image src={heroPhoto} alt="" fill preload placeholder="blur" sizes="(max-width: 1023px) 75vh, 100vw" className="-z-20 object-cover object-[50%_42%]" />
        <div aria-hidden className="hero-shade pointer-events-none absolute inset-0 -z-10" />
        <div className="mx-auto grid max-w-7xl gap-10 px-4 pb-16 pt-10 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:items-center lg:gap-14 lg:pb-24 lg:pt-16">
          <div className="on-nav">
            <h1 className="max-w-2xl text-4xl font-bold leading-[1.08] sm:text-5xl lg:text-[3.5rem]">
              Help animals in need, <span className="text-primary">anywhere in the Philippines.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground">
              Spot an animal in trouble? Pin it on the map and PawMap PH connects you with rescuers, shelters and vets nearby.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              {canReport && (
                <Link href="/report" className={buttonClass("accent", "lg")}>
                  <Siren /> Report an animal in need
                </Link>
              )}
              <Link href="/map" className={buttonClass("secondary", "lg", "group")}>
                <MapPinned /> Explore the map <ArrowRight className="nudge" />
              </Link>
            </div>
            <p className="mt-4 text-sm text-muted-foreground">
              Already reported?{" "}
              <Link href="/account/reports" className="link-grow font-medium text-primary">
                Track your report
              </Link>
            </p>
          </div>

          <div className="relative overflow-hidden rounded-3xl border border-border bg-surface shadow-lg">
            <LazyPreviewMap className="h-72 sm:h-96 lg:h-[27rem]" />
            <Link
              href="/map"
              aria-label="Open the full map"
              title="Open the full map"
              className="absolute left-3 top-3 inline-flex size-10 items-center justify-center rounded-xl bg-surface/95 text-foreground shadow-md transition-colors duration-150 hover:bg-surface"
            >
              <Maximize2 className="size-[18px]" />
            </Link>
          </div>
        </div>
        {/* The photo's license (CC BY 4.0) asks for this credit. */}
        <a
          href="https://commons.wikimedia.org/wiki/File:Limestone_island_in_Bacuit_Bay,_El_Nido,_Palawan,_Philippines.jpg"
          target="_blank"
          rel="noreferrer"
          className="absolute bottom-2 right-4 text-2xs text-white/60 transition-colors duration-150 hover:text-white sm:right-6"
        >
          Bacuit Bay, El Nido · Photo: Vyacheslav Argenberg, CC BY 4.0
        </a>
      </section>

      {/* Pathways */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:py-16">
        <SectionHeading title="What do you need today?" />
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PATHS.map((t) => (
            <li key={t.href}>
              <Link href={t.href} className="card-hover flex h-full items-start gap-4 rounded-2xl border border-border bg-surface p-5 shadow-xs sm:flex-col sm:gap-5 sm:p-6">
                <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-2xl", t.tint)}>
                  <t.icon className="size-6" aria-hidden />
                </span>
                <span>
                  <span className="block text-lg font-semibold leading-snug">{t.title}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{t.text}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* How reporting works */}
      <section className="border-y border-border bg-surface">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:py-16">
          <SectionHeading title="How a rescue report works" text="It takes about two minutes, and you can follow every step." />
          <ol className="grid gap-8 md:grid-cols-3 md:gap-6">
            {STEPS.map((s, i) => (
              <li key={s.title} className="relative flex gap-4 md:block">
                {/* The line that links one step to the next. */}
                {i < STEPS.length - 1 && (
                  <span aria-hidden className="absolute left-6 top-14 h-[calc(100%-1.5rem)] w-px bg-border md:left-16 md:top-6 md:h-px md:w-[calc(100%-3rem)]" />
                )}
                <span className="relative flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
                  <s.icon className="size-6" aria-hidden />
                </span>
                <div className="md:mt-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-accent">Step {i + 1}</p>
                  <h3 className="mt-1 text-lg font-semibold">{s.title}</h3>
                  <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {listings.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 pt-12 sm:px-6 lg:pt-16">
          <SectionHeading
            title="Waiting for a home"
            text={`${formatNumber(stats.available)} ${stats.available === 1 ? "animal is" : "animals are"} ready for adoption from verified shelters.`}
            action={{ href: "/adopt", label: "See all" }}
          />
          <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
            {listings.map((l) => <ListingCard key={l.id} listing={l} />)}
          </div>
          <Link href="/adopt" className={buttonClass("secondary", "md", "mt-5 w-full sm:hidden")}>See all animals for adoption</Link>
        </section>
      )}

      {/* The network in numbers, with the latest public updates when there are any. */}
      <section className="mx-auto max-w-7xl px-4 pt-12 sm:px-6 lg:pt-16">
        <div className="on-nav rounded-3xl bg-nav px-6 py-10 sm:px-10 lg:px-14 lg:py-12">
          <div className={cn("grid gap-10", activity.length > 0 && "lg:grid-cols-[1.1fr_1fr] lg:gap-14")}>
            <div>
              <h2 className="font-display text-2xl font-semibold sm:text-[1.75rem]">Across the Philippines</h2>
              <p className="mt-1.5 max-w-md text-muted-foreground">Live totals from PawMap PH records.</p>
              <dl className={cn("mt-8 grid grid-cols-2 gap-x-6 gap-y-8", activity.length === 0 && "lg:grid-cols-4")}>
                {numbers.map((n) => (
                  // Reversed so the figure reads first on screen while the label stays first for screen readers.
                  <div key={n.label} className="flex flex-col-reverse justify-end">
                    <dt className="mt-1 text-sm leading-snug text-muted-foreground">{n.label}</dt>
                    <dd className="font-display text-4xl font-semibold text-foreground">{n.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            {activity.length > 0 && (
              <div>
                <h3 className="text-2xs font-semibold uppercase tracking-wider text-subtle-foreground">Recent updates</h3>
                <ol className="mt-4 divide-y divide-border">
                  {activity.slice(0, 5).map((a, i) => {
                    const body = (
                      <div className="flex gap-3 py-3">
                        <span className={`mt-2 size-2 shrink-0 rounded-full ${ACTIVITY_DOT[a.kind]}`} aria-hidden />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium">{a.title}</p>
                          <p className="truncate text-sm text-muted-foreground">
                            {[a.kind === "rescue" ? labelOf(RESCUE_OUTCOME_LABELS, a.detail) : a.detail, a.place].filter(Boolean).join(" · ")}
                          </p>
                        </div>
                        <time className="shrink-0 text-xs text-subtle-foreground" dateTime={new Date(a.at).toISOString()}>{formatRelative(a.at)}</time>
                      </div>
                    );
                    return (
                      <li key={i}>
                        {a.href ? <Link href={a.href} className="-mx-3 block rounded-lg px-3 transition-colors duration-150 hover:bg-surface-muted">{body}</Link> : body}
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Shelters and rescuers get their accounts from the PawMap team. */}
      {settings.contactEmail && (
        <section className="mx-auto max-w-7xl px-4 pt-12 sm:px-6 lg:pt-16">
          <div className="flex flex-col items-start justify-between gap-5 rounded-3xl border border-border bg-surface p-6 shadow-xs sm:flex-row sm:items-center sm:p-8">
            <div className="flex items-start gap-4">
              <span className="hidden size-12 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent sm:flex">
                <HeartHandshake className="size-6" aria-hidden />
              </span>
              <div>
                <h2 className="font-display text-xl font-semibold">Run a shelter or a rescue team?</h2>
                <p className="mt-1 max-w-xl text-sm text-muted-foreground">
                  Join the network to receive rescue cases near you, list animals for adoption and keep your details up to date.
                </p>
              </div>
            </div>
            <a href={`mailto:${settings.contactEmail}?subject=${encodeURIComponent("Joining PawMap PH")}`} className={buttonClass("primary", "md", "group shrink-0")}>
              Get in touch <ArrowRight className="nudge" />
            </a>
          </div>
        </section>
      )}
    </div>
  );
}
