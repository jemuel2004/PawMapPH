import type { MetadataRoute } from "next";

const SITE = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");

// Read at request time, so one image serves any address (APP_URL is a runtime setting).
export const dynamic = "force-dynamic";

/** Search engines may index the public pages; dashboards, accounts and the API are off limits. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/rescuer", "/shelter", "/account", "/notifications", "/api/", "/login", "/register"] },
    sitemap: `${SITE}/sitemap.xml`,
  };
}
