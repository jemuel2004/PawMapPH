import path from "node:path";
import type { NextConfig } from "next";

// The monorepo root: Turbopack resolves the shared workspace package and the
// hoisted node_modules from here.
const monorepoRoot = path.join(__dirname, "..");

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
        ],
      },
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
