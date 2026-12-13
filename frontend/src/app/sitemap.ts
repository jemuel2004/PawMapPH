import type { MetadataRoute } from "next";
import type { SitemapFeed } from "@pawmap/shared/types";
import { BACKEND_URL, reviveDates } from "@/services/api-client";

const SITE = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");

// Built per request (the API's answer is cached for an hour below): at build time, in Docker,
// neither the public address nor the API is available yet.
export const dynamic = "force-dynamic";

/** Every public page, for search engines: the fixed pages plus each species, listing, post, shelter and clinic. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const fixed: MetadataRoute.Sitemap = [
    { url: `${SITE}/`, changeFrequency: "daily", priority: 1 },
    { url: `${SITE}/map`, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE}/adopt`, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE}/lost-found`, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE}/services`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE}/animals`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${SITE}/cookies`, changeFrequency: "yearly", priority: 0.1 },
  ];
  let feed: SitemapFeed;
  try {
    const res = await fetch(`${BACKEND_URL}/api/public/sitemap`, { next: { revalidate: 3600 } });
    if (!res.ok) return fixed;
    feed = JSON.parse(await res.text(), reviveDates) as SitemapFeed;
  } catch {
    // The API is unreachable: the fixed pages are still worth listing.
    return fixed;
  }
  return [
    ...fixed,
    ...feed.listings.map((l) => ({ url: `${SITE}/adopt/${l.id}`, lastModified: l.updated, changeFrequency: "daily" as const, priority: 0.8 })),
    ...feed.posts.map((p) => ({ url: `${SITE}/lost-found/${p.id}`, lastModified: p.updated, changeFrequency: "daily" as const, priority: 0.8 })),
    ...feed.shelters.map((s) => ({ url: `${SITE}/services/shelters/${s.slug}`, lastModified: s.updated, changeFrequency: "weekly" as const, priority: 0.6 })),
    ...feed.services.map((s) => ({ url: `${SITE}/services/vets/${s.slug}`, lastModified: s.updated, changeFrequency: "monthly" as const, priority: 0.5 })),
    ...feed.species.map((s) => ({ url: `${SITE}/animals/${s.slug}`, lastModified: s.updated, changeFrequency: "monthly" as const, priority: 0.4 })),
  ];
}
