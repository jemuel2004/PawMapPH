import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // App Router only: the pages-directory link rule misreads download links to /api routes.
      "@next/next/no-html-link-for-pages": "off",
      // Leading underscores mark values that are intentionally unused (e.g. rest destructuring).
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Copied from node_modules at build time (see scripts/copy-map-worker.mjs).
    "public/vendor/**",
  ]),
]);

export default eslintConfig;
