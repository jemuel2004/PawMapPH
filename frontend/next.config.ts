import path from "node:path";
import type { NextConfig } from "next";

// The monorepo root: Turbopack resolves the shared workspace package and the
// hoisted node_modules from here.
const monorepoRoot = path.join(__dirname, "..");

const dev = process.env.NODE_ENV === "development";

/**
 * What pages may load: scripts, styles and fonts from this site only; pictures and map data from
 * any https address (species photos, map tiles). React and Next.js write small inline scripts and
 * styles of their own, hence 'unsafe-inline'. The API sends its own, stricter policy.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' https:${dev ? " ws:" : ""}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

const nextConfig: NextConfig = {
  // Almost every page depends on the signed-in user or live data from the API,
  // so we use request-time rendering with loading.tsx skeletons rather than
  // Cache Components' prerendered shells.
  cacheComponents: false,
  poweredByHeader: false,
  // Hides Next.js's floating "N" developer button (it only appears in development anyway).
  devIndicators: false,
  // Docker builds set NEXT_OUTPUT=standalone for a self-contained server.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  outputFileTracingRoot: monorepoRoot,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "geolocation=(self), camera=(self), microphone=()" },
          // Browsers obey this only on https addresses, and then keep to https for half a year.
          ...(dev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=15552000" }]),
        ],
      },
      { source: "/((?!api/).*)", headers: [{ key: "Content-Security-Policy", value: contentSecurityPolicy }] },
    ];
  },
  experimental: {
    authInterrupts: true,
    serverActions: {
      bodySizeLimit: "2mb",
    },
  },
  turbopack: {
    root: monorepoRoot,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
