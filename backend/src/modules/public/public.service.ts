import { sql } from "@/config/database";
import { getFeaturedListings, getHomeStats, getRecentActivity } from "@/database/queries/public";
import type { SitemapFeed } from "@pawmap/shared/types";

/** Everything the home page shows: headline numbers, adoptable animals and recent activity. */
export async function home() {
  const [stats, listings, activity] = await Promise.all([getHomeStats(), getFeaturedListings(8), getRecentActivity(8)]);
  return { stats, listings, activity };
}

/** Filter options for the explore map, plus the label of a preselected species. */
export async function mapFilters(speciesId: string | null) {
  const [categories, species] = await Promise.all([
    sql<{ id: number; name: string }[]>`SELECT id, name FROM animal_categories WHERE is_active ORDER BY sort_order`,
    speciesId && /^\d+$/.test(speciesId)
      ? sql<{ id: number; label: string }[]>`SELECT id, coalesce(common_name, scientific_name) AS label FROM species WHERE id = ${speciesId}`
      : Promise.resolve([]),
  ]);
  return { categories, species: species[0] ?? null };
}

/** Addresses of every public record, for the site map that search engines read. */
export async function sitemap(): Promise<SitemapFeed> {
  const [species, listings, posts, shelters, services] = await Promise.all([
    sql<SitemapFeed["species"]>`
      SELECT slug, updated_at AS updated FROM species
       WHERE observation_count > 0 AND rank IN ('SPECIES', 'SUBSPECIES')
       ORDER BY observation_count DESC LIMIT 20000`,
    sql<SitemapFeed["listings"]>`
      SELECT l.id, l.updated_at AS updated FROM adoption_listings l JOIN shelters s ON s.id = l.shelter_id
       WHERE l.status = 'published' AND s.verification_status = 'verified'`,
    sql<SitemapFeed["posts"]>`SELECT id, updated_at AS updated FROM lost_found_reports WHERE status = 'active'`,
    sql<SitemapFeed["shelters"]>`SELECT slug, updated_at AS updated FROM shelters WHERE verification_status IN ('verified', 'pending')`,
    sql<SitemapFeed["services"]>`SELECT slug, updated_at AS updated FROM vet_services WHERE is_active AND verification_status IN ('verified', 'pending')`,
  ]);
  return { species, listings, posts, shelters, services };
}
