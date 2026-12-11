import { defineConfig } from "tsup";

// Bundles the API server, the worker, the database CLIs and the data loaders into dist/.
// npm dependencies stay external; the shared workspace package is bundled in.
export default defineConfig({
  entry: {
    server: "src/server.ts",
    worker: "src/worker.ts",
    migrate: "src/database/migrate.ts",
    seed: "src/database/seed.ts",
    "backup-cli": "src/database/backup-cli.ts",
    "backup-drill": "src/database/backup-drill.ts",
    reset: "src/database/reset.ts",
    "auth-recover": "src/database/auth-recover.ts",
    "load-geography": "src/database/loaders/load-geography.ts",
    "fetch-gbif": "src/database/loaders/fetch-gbif.ts",
    "fetch-osm": "src/database/loaders/fetch-osm.ts",
    "enrich-species": "src/database/loaders/enrich-species.ts",
  },
  format: "esm",
  platform: "node",
  target: "node20",
  sourcemap: true,
  clean: true,
  noExternal: ["@pawmap/shared"],
});
