# PawMap PH

A web-based animal rescue and geographic information system for the Philippines. People report animals in need and find lost pets, adoptable animals, shelters and vets on a map. Rescuers work their assigned cases from report to recorded outcome. Shelters manage intake, adoption listings and applications. Administrators run it all on top of more than 120,000 open wildlife records.

The repository is a monorepo with two separately deployable apps and a shared package:

| Folder | What it is | Runs on | Deploys as |
|---|---|---|---|
| [`frontend/`](frontend) | Next.js 16 web app (React 19, Tailwind CSS 4, MapLibre GL, Recharts). No database access. | port 3000 | `frontend/Dockerfile` |
| [`backend/`](backend) | Express 5 REST API and background worker on PostgreSQL + PostGIS. | port 4000 | `backend/Dockerfile` (API and worker) |
| [`shared/`](shared) | Types, Zod schemas, constants and formatting used by both (`@pawmap/shared/*`). | — | bundled into both |
| [`docs/`](docs) | [API](docs/API_DOCUMENTATION.md), [database schema](docs/DATABASE_SCHEMA.md), [deployment](docs/DEPLOYMENT_GUIDE.md). | | |
| [`.github/workflows/`](.github/workflows) | Separate CI/CD for the frontend and the backend. | | |

## Quick start (Windows, project-local database)

You need Node.js 22 or newer and an installed PostgreSQL 18 (the EnterpriseDB installer). The setup copies PostgreSQL into `.local/`, adds the official PostGIS bundle, and runs its own server on port 5433. It needs no admin rights and leaves any system PostgreSQL service alone.

```bash
npm install
npm run setup     # local database, migrations, PSGC boundaries, demo data and GBIF records (about 10 minutes the first time)
npm run dev       # API on :4000, worker, and the web app on http://localhost:3000
```

`npm run dev` starts the local database automatically. It runs in the background with no window and keeps running after you stop the app or close the terminal; stop it with `npm run db:stop -w backend` (`db:start` and `db:status` work the same way). To browse it in pgAdmin or DBeaver, connect to `127.0.0.1` port `5433`, database `pawmap`, with the user and password from `DATABASE_URL` in `backend/.env.local`. To run the backend and frontend separately, see [Running the backend and frontend](#running-the-backend-and-frontend).

With your own PostgreSQL (any OS): create a database with the `postgis`, `pg_trgm`, `citext` and `unaccent` extensions, copy `backend/.env.example` to `backend/.env.local` and `frontend/.env.example` to `frontend/.env.local`, set `DATABASE_URL`, then run `npm run db:migrate`, `npm run data:geo -w backend` and `npm run db:seed`.

With Docker: `cp .env.docker.example .env && docker compose up -d --build` (see the [deployment guide](docs/DEPLOYMENT_GUIDE.md)).

### Demo accounts

All demo accounts use the password `PawMap#2026`. They are listed on the sign-in page while `PAWMAP_DEMO=1` (in `frontend/.env.local`).

| Role | Email | Notes |
| --- | --- | --- |
| Administrator | `admin@pawmap.test` | Full access, including exact coordinates of sensitive species |
| Administrator | `data@pawmap.test` | Data team |
| Rescuer | `rescuer@pawmap.test` | Quezon City; has a new, an accepted and an in-progress case |
| Shelter manager | `shelter@pawmap.test` | Kanlungan Animal Shelter, Marikina |
| Shelter manager | `rosario.gonzales@pawmap.test` | Shelter still waiting for verification |
| Client | `client@pawmap.test` | Has reports, lost-and-found posts and applications |

More rescuers, shelter managers and 27 client accounts (`@example.com`) exist for realistic data. One client account is suspended.

### Sample data on a database with real data

`npm run setup` adds the demo data only to an empty database. To fill the rescue, adoption and lost-and-found screens of a database that already has real accounts and data:

```bash
npm run db:backup -w backend                 # optional: a backup first
npm run data:sample -w backend               # adds the sample rescuers, shelters, animals, adoptions, cases, posts and clients
npm run data:sample -w backend -- remove     # removes all of it again
```

Everything it adds is made up. The accounts above (except `admin@pawmap.test`, which stays yours) sign in with `PawMap#2026`. The sample administrator `data@pawmap.test` gets a random password, and its actions are shown under its own name, never yours. Removal finds the sample data by its `@pawmap.test` and `@example.com` addresses and the "pawmap-demo" shelter source, and never removes an administrator other than the sample one; real accounts, wildlife records, species, vets and shelters are not touched. **Remove the sample data before the site goes online**, because its password is public.

## Running the backend and frontend

Run every command from the project folder (`C:\PawmapPH`), in a terminal such as the one in VS Code (**Terminal → New Terminal**). The first time, run `npm install` and `npm run setup` (see [Quick start](#quick-start-windows-project-local-database)).

**Everything in one terminal**

```bash
npm run dev
```

**Backend and frontend in separate terminals.** Start the backend first, because the frontend gets all its data from it.

```bash
# Terminal 1: the backend (starts the database, then the API and the background worker)
npm run dev:backend

# Terminal 2: the frontend (the website)
npm run dev:frontend
```

Then open http://localhost:3000 in your browser. The API answers at http://localhost:4000/api/health.

| Command | What it starts | Address |
|---|---|---|
| `npm run dev` | Database, API, worker and website together | http://localhost:3000 |
| `npm run dev:backend` | Database, API and worker | http://localhost:4000 |
| `npm run dev:frontend` | The website only (needs the backend running) | http://localhost:3000 |
| `npm run dev:api` | Database and API only, without the worker | http://localhost:4000 |
| `npm run worker:dev -w backend` | The worker only: imports, scheduled jobs, backups, photo search | — |

While these run, saved code changes reload by themselves. To stop, press **Ctrl + C** in each terminal (answer `Y` if asked). The database keeps running in the background; stop it with `npm run db:stop -w backend`, and check it with `npm run db:status -w backend`.

**Production mode** (faster, no reloading): build once, then start.

```bash
npm run build    # builds the backend and the frontend
npm start        # API, worker and website
```

**If something goes wrong**

- *Port 3000 or 4000 is already in use*: an old copy is still running. Find it with `netstat -ano | findstr :3000` (or `:4000`), then stop it with `taskkill /PID <number> /T /F`.
- *The website shows old pages or styles after an update*: stop the frontend, delete the `frontend/.next` folder, and start it again.
- *The website loads but shows no data or a connection error*: the backend isn't running. Start it with `npm run dev:backend`.
- *The backend can't reach the database*: run `npm run db:start -w backend`, then `npm run db:status -w backend`.

## Where things are

```
frontend/src/
  app/              routes: (site) public and client pages, (auth), admin/, rescuer/, shelter/,
                    api/[...path] (passes browser /api calls to the backend)
  actions/          server actions, one file per area — thin wrappers that call the API
  components/       ui/ (design system), layout/, forms/, shared/, map/, charts/, data/ (list controls),
                    rescue/, shelter/
  hooks/            React hooks (useActionForm, useIsHydrating)
  services/         api-client.ts (server-side API calls), auth.ts (session and role checks), settings.ts
  styles/           globals.css (Tailwind theme, light and dark tokens)
  utils/            class names, text helpers, toasts
  proxy.ts          request proxy (sign-in redirects)
frontend/tests/e2e/ Playwright workflows, widget checks and screenshots

backend/src/
  server.ts         API entry point            worker.ts   background worker entry point
  app.ts            Express app: security headers, JSON, cookies, /api/health, routes, error handler
  config/           environment.ts (validated settings), database.ts (connection pool)
  modules/<area>/   <area>.routes.ts → <area>.controller.ts → <area>.service.ts (+ <area>.validation.ts)
                    auth, account, rescues, rescuer, lostfound, adoption, shelter, directory, records,
                    species, datasets, duplicates, feedback, users, settings, notifications, map, geo,
                    files, exports, analytics, audit, dashboard, public, lookups, routing, search
  middleware/       request context, role guards, error handler
  lib/              domain logic shared by modules: auth, audit, notify, realtime, map tiles, map services
                    (search, addresses, routes), imports, jobs, backup, storage, exports, analytics, geo,
                    duplicates, enrichment
  database/         migrations/ (SQL), seeds/, queries/ (shared read queries), loaders/ (PSGC, GBIF, OSM),
                    migrate.ts, seed.ts, reset.ts, backup-cli.ts, local-db.mjs
  utils/            HTTP errors, handler helpers, multipart parsing
backend/tests/      API smoke tests (node --test)

shared/src/         types.ts (API response shapes), action.ts (action results), validation.ts,
                    constants.ts, settings.ts, list-params.ts, analytics.ts, format.ts, text.ts
```

How a request flows: a page in `frontend/src/app` calls `api()` from `services/api-client.ts`, which forwards the visitor's session cookie to `GET /api/...` on the backend; the route's guard checks the role, the controller parses input, and the service queries PostgreSQL. Forms call a server action in `frontend/src/actions`, which posts to the API and relays the result (and any new session cookie) back to the form.

## What each role can do

**Everyone**: a search box (Ctrl+K or `/`) that finds animals, vets and shelters, pets for adoption and lost-and-found posts, plus each role's own work (reports, cases, users, the shelter's animals). On phones, a bottom tab bar keeps Home, Map, Report, Lost pets and the menu within thumb reach. The site installs to a phone's home screen like an app, every animal, pet, post, shelter and clinic page has a share button (links shared on Facebook or Messenger show its photo), and `/sitemap.xml` lists every public page for search engines. Animations (page progress, cards and table rows easing in, dialogs, toasts, drag-to-reorder photos, charts drawing in) stay short and turn off when the device asks for reduced motion.

**Public and clients**: home page with light and dark mode, the interactive map, the animal directory, rescue reporting with photos and a map pin, status tracking, lost and found posts with automatic match suggestions, adoption listings and applications, the shelter and vet locator, notifications, account settings with a profile photo (round crop), and feedback or corrections on any record.

**The map** shows wildlife records, rescue cases, lost and found posts, shelters and vets, with category, status and region-to-barangay filters and clustering. It has six map types (Map, Streets, Satellite, Hybrid, Terrain, 3D), place and street search, your location, "near me" (closest shelters, vets and open rescues), and in-app directions by car, on foot or by bike with distance, travel time and alternative routes. Right-click or long-press drops a pin with its street address, and from there you can report a rescue at that spot, open Street View or copy the coordinates. Changes appear on open maps without a reload.

**Rescuers**: a dashboard with an availability switch, assigned cases ranked by urgency and distance from their base, accept, decline, "on my way" and unable to locate, notes and photos on the case timeline, outcome recording (including which shelter or clinic the animal went to), rescue history, and profile and coverage settings.

**Shelter managers**: shelter registration and profile, animal intake and records with photos, adoption listings (draft, publish, pause, close), application review (review, interview, approve, decline with a reason), adoption completion with automatic notices to other applicants, adoption history with follow-ups, and capacity, which updates as animals arrive and leave.

**Administrators**: dashboard work queues, rescue report review and assignment (nearest available rescuer suggested), animal records and species, map management, dataset import with validation and history, data sources and licenses, verification, duplicate detection and merging, lost and found and adoption moderation, shelters and vet services, users, roles and sensitive-data access, announcements and notification templates, analytics, printable reports and CSV/Excel exports, audit logs, and system settings (configuration, site logo, animal categories, geographic areas, backups).

## Data

| Data | Source | License |
| --- | --- | --- |
| Region, province, city/municipality and barangay boundaries | PSA PSGC via [faeldon/philippines-json-maps](https://github.com/faeldon/philippines-json-maps) | MIT |
| Wildlife observation and specimen records (122,000+) | [GBIF.org](https://www.gbif.org) occurrence API | Per dataset (CC0, CC BY, CC BY-NC); stored on every record |
| Species names, IUCN status and descriptions | GBIF species API, Wikipedia REST API | Per source; stored with each species |
| Species photos | Photos attached to GBIF records (mostly iNaturalist field photos; museum collections for invertebrates), then Wikipedia's lead image via Wikimedia Commons. Filled by the admin job **Find species photos** or `npm run data:photos -w backend` | Per photo (CC0, CC BY, BY-SA, BY-NC, BY-NC-SA; never "no derivatives"); photographer, license and source shown on each species page |
| Home page photo (Bacuit Bay, El Nido) | Vyacheslav Argenberg, [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Limestone_island_in_Bacuit_Bay,_El_Nido,_Palawan,_Philippines.jpg) | CC BY 4.0; credited on the page |
| Veterinary clinics and animal shelters | [OpenStreetMap](https://www.openstreetmap.org/copyright) via Overpass | ODbL |
| Basemaps | [OpenFreeMap](https://openfreemap.org); Esri World Imagery (Satellite, Hybrid); AWS open terrain tiles (Terrain, 3D) | OpenMapTiles / ODbL; Esri terms with attribution; open data |
| Place search, street addresses, directions | [Photon](https://photon.komoot.io), [Nominatim](https://nominatim.org), [OSRM](https://routing.openstreetmap.de) on OpenStreetMap data | ODbL; fair use (see the [deployment guide](docs/DEPLOYMENT_GUIDE.md#map-services)) |
| Demo accounts, rescue cases, shelters' animals and adoptions | Generated by `npm run db:seed` | Fictional |

Every imported record keeps its source, original ID, link, license, dataset and import job, so it can be traced back and re-imported safely. Re-importing a file updates the existing records instead of duplicating them, and the same sighting arriving under a different ID (same species, place, date and observer) is skipped and listed in the import's error report. Shelters and clinics already listed at a place, and a person's repeated rescue report or lost-pet post, are refused the same way; near matches that may be a different animal go to the duplicate review list instead.

**Animal records are not rescues.** Observation data shows where species occur. Analytics and reports keep it separate from rescue figures, and a rescue counts as confirmed only when the rescuer closes the case with a recorded outcome.

## How it holds up

- **Large datasets**: records are drawn as server-side clustered vector tiles (`ST_AsMVT`) with GiST indexes and an in-memory tile cache, so the whole country loads in a few kilobytes. Imports stream CSV or GeoJSON in batches of 1,000 rows, validate every row (missing fields, coordinates outside the Philippines, bad dates and formats, duplicates) and keep a downloadable error report.
- **Background jobs** live in a `jobs` table. The worker claims them with `FOR UPDATE SKIP LOCKED`, wakes on `NOTIFY`, and reports a heartbeat so the admin pages can tell when it isn't running.
- **Real-time notifications and live map updates** use Server-Sent Events fed by `LISTEN/NOTIFY`; database triggers announce changes to the map layers.
- **Access control**: every API route checks the role (route guards in `backend/src/middleware/auth.ts` or the guard call in the handler), shelter managers only reach their own shelter's records, and every important change is written to the audit log with the person, IP address and details. The web app checks roles too, for redirects and navigation.
- **Privacy**: rescue and lost-pet pins are rounded on the public map, reporters' contact details are shown only to the people handling their case, photos are re-encoded with location metadata removed, and sensitive species are snapped to a 10 km grid for everyone without the sensitive-data permission (including exports and tile requests).

## Backup and recovery

The worker writes a compressed `pg_dump` every day (configurable under **Settings → Backup and recovery**) and keeps the latest 14. Administrators can also back up on demand, download a backup, and run a **test restore**, which restores it into a scratch database and compares row counts with the live one.

```bash
npm run db:backup -w backend                          # back up now (no worker needed)
npm run db:backup -w backend -- --list                # list backups and whether they were tested
npm run db:verify-backup -w backend [id]              # test-restore a backup into a scratch database
npm run db:restore-drill -w backend                   # restore the latest backup twice and check PostGIS and geocoding
npm run db:restore -w backend -- <id|file> --yes      # replace the live database with a backup
```

To recover: pick a backup that passed its test restore, stop the API, worker and web app, run the restore (it writes a safety backup of the current data first, so the restore itself can be undone), then start everything again and check the dashboard counts. Backups go to `backend/backups` (or `BACKUP_DIR`). Copy them to separate storage regularly.

## Production

The frontend and backend build, ship and scale independently. See the [deployment guide](docs/DEPLOYMENT_GUIDE.md) for Docker Compose on one server, separate hosting of each app, environment variables, CI/CD with GitHub Actions, and an operations checklist.

```bash
npm run build      # backend/dist and frontend/.next
npm start          # API, worker and web app (run them as separate services in production)
```

## Checks

```bash
npm run typecheck && npm run lint
npm test -w backend                     # API smoke tests against the running API (demo data)
npm run test:flows -w frontend          # end-to-end workflows for each role (changes demo data; reset with
                                        #   npm run db:reset -w backend -- --yes && npm run db:seed)
npm run test:widgets -w frontend        # searches, location picker, area filters, theme, notifications, map
npm run shots -w frontend -- <outDir> --as admin@pawmap.test /admin /admin/analytics   # screenshots (--mobile, --dark, --full)
```

The end-to-end scripts use Playwright against the running dev servers. Install its browser once with `npx playwright install chromium`.
