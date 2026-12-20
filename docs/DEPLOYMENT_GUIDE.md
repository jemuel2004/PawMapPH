# Deploying AniMap PH

AniMap PH is three deployable pieces plus a database. Each can be deployed, scaled and rolled back on
its own; the only link between the web app and the API is the `BACKEND_URL` setting.

```
Browser ──https──▶ Reverse proxy / load balancer ──▶ frontend (Next.js, port 3000)
                                                         │  pages + /api/* passthrough
                                                         ▼
                                                     backend API (Express, port 4000) ──┐
                                                     worker (same image)  ──────────────┤
                                                                                         ▼
                                                                PostgreSQL + PostGIS (port 5432)
                                                     storage/ and backups/ volumes (API + worker)
```

| Piece | Folder | Image | Command | Needs |
|---|---|---|---|---|
| Web app | `frontend/` | `frontend/Dockerfile` | `node frontend/server.js` | `BACKEND_URL` |
| REST API | `backend/` | `backend/Dockerfile` | `node dist/server.js` | database, `storage/`, `backups/` |
| Worker | `backend/` | same as API | `node dist/worker.js` | database, `storage/`, `backups/` |
| Migrations | `backend/` | same as API | `node dist/migrate.js` (one-off) | database |
| Database | — | `postgis/postgis:17-3.5` or managed | — | PostGIS, pg_trgm, citext, unaccent |

Both images are built from the **repository root** (they need `shared/` and `package-lock.json`).

## 1. Environment variables

### Backend (API, worker, migrations)

| Variable | Required | Example | Notes |
|---|---|---|---|
| `DATABASE_URL` | yes | `postgres://pawmap:…@db:5432/pawmap` | Add `?sslmode=require` for managed databases that need TLS. |
| `APP_URL` | yes | `https://pawmap.example.ph` | Public address of the web app. `https` makes session cookies `Secure`. |
| `PORT` / `HOST` | no | `4000` / `0.0.0.0` | |
| `TRUST_PROXY` | no | `loopback, linklocal, uniquelocal` | Which hops may set `X-Forwarded-For`. The default trusts private networks (the web app container). If the web app reaches the API over the internet, set its address here. |
| `CORS_ORIGINS` | no | `https://admin.example.ph` | Only for browsers calling the API directly. Not needed when the browser goes through the web app (the default). |
| `STORAGE_DIR` | no | `/app/backend/storage` | Import files and email previews. Must be shared by the API and worker. Photos are kept in the database. |
| `BACKUP_DIR` | no | `/app/backend/backups` | Database backups. Copy them off this disk regularly. |
| `PG_BIN_DIR` | no | `/usr/lib/postgresql/18/bin` | Set in the image. `pg_dump` must be the server's major version or newer. |
| `DATABASE_POOL_MAX` | no | `10` | Connections per process. |
| `PHOTON_URL` | no | `https://photon.example.ph` | Place and street search. Empty uses `photon.komoot.io`. See [Map services](#map-services). |
| `NOMINATIM_URL` | no | `https://nominatim.example.ph` | Street address for a point. Empty uses `nominatim.openstreetmap.org`. |
| `OSRM_URL` | no | `https://osrm.example.ph` | Directions. Empty uses `routing.openstreetmap.de` (FOSSGIS). A self-hosted OSRM needs `/routed-car`, `/routed-foot` and `/routed-bike` paths, one per profile, like FOSSGIS. |
| `MAP_CONTACT` | no | `maps@example.ph` | An address the public map services may write to about your traffic. Sent with every request to them only when set. |
| `SMTP_HOST` | no | `smtp.example.ph` | Mail server for sign-in codes and sign-in alerts. Administrators can instead connect a Gmail account under **Settings → Email**; a server set here takes precedence. Without either, production sends no email, so codes can't be required. |
| `SMTP_PORT` | no | `587` | `465` with `SMTP_SECURE=true` encrypts from the start; other ports switch to TLS after connecting. |
| `SMTP_SECURE` | no | `true` | See `SMTP_PORT`. |
| `SMTP_USER` / `SMTP_PASS` | with `SMTP_HOST` | | The mail account. Gmail needs an app password. |
| `MAIL_FROM` | no | `AniMap PH <no-reply@example.ph>` | Sender of the messages. Use an address the mail server may send as. |
| `MAIL_RELAY` | no | `auto` | Whether the website (`APP_URL`) connects to the mail server for the API. `auto` does so on Render, whose free plan blocks ports 25, 465 and 587; `on` and `off` decide outright. The website needs `BACKEND_URL` to collect each message. |
| `LOCATION_HEADERS` | no | `cloudflare` or `vercel` | Behind Cloudflare or Vercel, sign-in alerts name the approximate city from their visitor-location headers. Leave empty elsewhere: those headers could be faked. |

### Frontend

| Variable | Required | Example | Notes |
|---|---|---|---|
| `BACKEND_URL` | yes | `http://backend:4000` | Where the web app server reaches the API. Read at runtime, so one image works in every environment. |
| `APP_URL` | yes | `https://pawmap.example.ph` | The public address. Shared-link previews, `/sitemap.xml` and `/robots.txt` use it. Read at runtime. |
| `PAWMAP_DEMO` | no | empty | `1` lists the demo accounts on the sign-in page. Leave empty in production. |
| `NEXT_PUBLIC_MAP_STYLE_LIGHT` / `_DARK` / `_STREETS` | no | MapLibre style URL | **Build-time** (compiled into the browser bundle): pass as Docker build args. Default: OpenFreeMap Positron and Dark Matter (the flat map) and Liberty (the Streets and Terrain map types). The 3D map's own style is in the code (`frontend/src/components/map/style-3d.ts`). |

### Map services

The map uses free services that need no API key. They are fine for a pilot or a city-sized launch, but
each asks for fair use, so check them before a large public launch:

| Used for | Service | Called from | Terms in short |
|---|---|---|---|
| Map, Streets, Terrain and 3D basemaps | OpenFreeMap | browser | Free, no limits or keys. |
| Satellite and Hybrid | Esri World Imagery and reference layers | browser | Attribution required (shown on the map). Esri's terms may require an ArcGIS account for commercial or high-volume use; check them at goto.arcgisonline.com/maps/World_Imagery. |
| Terrain shading and 3D relief | AWS open terrain tiles (Terrarium) | browser | Free open dataset, attribution shown. |
| Place and street search | Photon (komoot) | backend | "Be fair, extensive usage will be throttled." |
| Street addresses | Nominatim (OpenStreetMap Foundation) | backend | At most 1 request per second, identify the app, no bulk geocoding. |
| Directions | OSRM on FOSSGIS servers | backend | At most 1 request per second, valid user agent, no heavy use. |
| Street View, directions with traffic | Google Maps links | browser (opens Google Maps) | Ordinary links; no Google API or key. |

The backend caches results, spaces requests to each service within its limit, and identifies itself
as the services ask: its user agent names the site's public `https://` address and, if you set it,
the `MAP_CONTACT` address. The contact email from **Settings → Organization** is never sent to them. When a service is busy or down, AniMap falls back to its own data (PSGC areas for search,
PostGIS for barangay and city), and directions explain the problem and offer the Google Maps link. For heavy traffic, host Photon,
Nominatim and OSRM yourself with Philippine OpenStreetMap data and set the three URLs above.

## 2. Option A — one server with Docker Compose

Good for a single VM (2 vCPU / 4 GB RAM is comfortable for the demo dataset).

```bash
git clone <repo> pawmap && cd pawmap
cp .env.docker.example .env          # set POSTGRES_PASSWORD and APP_URL
docker compose up -d --build         # db, migrate (runs once), backend, worker, frontend
docker compose logs -f migrate       # should end with "Applied N migration(s)."
```

First-time data (PSGC regions → barangays with boundaries; downloads about 130 MB once into
`backend/data/cache`):

```bash
docker compose run --rm backend node dist/load-geography.js
```

Optional demo data (needs the raw GBIF/OSM files in `backend/data/raw`, produced by
`node dist/fetch-gbif.js` and `node dist/fetch-osm.js`):

```bash
docker compose run --rm backend node dist/seed.js
```

Do **not** seed demo accounts on a public production site. Create the first administrator instead
(see [First administrator](#first-administrator)).

### HTTPS

Put a reverse proxy in front of the frontend. It must set `X-Forwarded-For` so sign-in throttling and
the audit log see real client addresses. Example `Caddyfile` (Caddy obtains certificates
automatically):

```
pawmap.example.ph {
  reverse_proxy 127.0.0.1:3000
}
```

Keep the API and database ports closed to the internet; the compose file doesn't publish them.

Serve the site over https before it goes live. In production the web app tells browsers to use only
https for this site for half a year (`Strict-Transport-Security`), and its content security policy lets
pages load pictures, map styles and map tiles only from `https://` addresses, so self-hosted basemap
styles (`NEXT_PUBLIC_MAP_STYLE_*`) must be https too. The backend's own map services (`PHOTON_URL`,
`NOMINATIM_URL`, `OSRM_URL`) may use http on a private network.

Only the reverse proxy should reach the web app's port 3000. The web app passes `X-Forwarded-For` on to
the API as it arrives, so a visitor who connects to port 3000 directly can claim any address and get
around the per-address sign-in limit. Publish it on the host only (`127.0.0.1:3000:3000` under
`ports` in `docker-compose.yml`) or block it in the firewall. Caddy replaces the header with the real
client address by default; with nginx, use `proxy_set_header X-Forwarded-For $remote_addr;`.

### Updating

```bash
git pull
docker compose up -d --build          # migrate runs again before the API and worker restart
```

Or use the images published by GitHub Actions (switch publishing on first, see
[CI/CD](#4-cicd-with-github-actions)): set `BACKEND_IMAGE` and `FRONTEND_IMAGE` in `.env`
(see `.env.docker.example`), then:

```bash
docker compose pull && docker compose up -d --no-build
```

## 3. Option B — deploy frontend and backend separately

Any container platform works (Render, Railway, Fly.io, Google Cloud Run, Azure Container Apps,
AWS ECS/App Runner, Kubernetes, or plain VMs).

1. **Database.** Create PostgreSQL 16+ with PostGIS. On managed services, enable the extensions once as
   the admin user, because the app role usually can't:
   ```sql
   CREATE EXTENSION IF NOT EXISTS postgis;
   CREATE EXTENSION IF NOT EXISTS pg_trgm;
   CREATE EXTENSION IF NOT EXISTS citext;
   CREATE EXTENSION IF NOT EXISTS unaccent;
   ```
   (Supabase, Neon, AWS RDS, Azure Database for PostgreSQL and DigitalOcean all support these.)

   The API asks PostgreSQL to stop any query after 30 seconds (`statement_timeout`, sent when it
   connects), so one slow request can't hold a connection for long; the worker has no such limit,
   because imports and backups take longer. PgBouncer refuses that setting at connection time: connect
   the API to the database directly, or add `statement_timeout` to PgBouncer's
   `ignore_startup_parameters`, which drops the limit.
2. **Backend service** from `ghcr.io/<owner>/<repo>-backend`, port 4000, health check `/api/health`.
   Mount persistent storage at `/app/backend/storage` and `/app/backend/backups`.
3. **Worker service** from the same image with command `node dist/worker.js`, the same environment
   and the same storage. One worker is enough; more are safe (jobs are claimed with
   `FOR UPDATE SKIP LOCKED`).
4. **Migrations** as a release/pre-deploy command: `node dist/migrate.js`.
5. **Frontend service** from `ghcr.io/<owner>/<repo>-frontend`, port 3000, with `BACKEND_URL` set to the
   backend's internal address (e.g. `http://pawmap-api.internal:4000`).
6. Point your domain at the frontend only. The browser never needs the API's address.

Photos are kept in the database, so every API instance can serve them. Import files go to `storage/`,
which the API and worker must share: if your platform has no shared disk, run a single API instance with
the worker beside it (as on Render, below) or move the disk part of `backend/src/lib/storage.ts` to
S3-compatible storage (its interface is small and callers don't change).

### Render (API) and Vercel (website)

[`render.yaml`](../render.yaml) is a ready Blueprint for the API. In Render choose **New → Blueprint** and
pick this repository. It creates `pawmapph-api` on the free plan in Singapore and asks for
`DATABASE_URL`. For Neon, use the direct connection string (**Connect**, with **Connection pooling** off,
so the host has no `-pooler`). The API's container runs the migrations, then the worker beside the API
(`backend/render-start.sh`), because Render can't share a disk between services.

The website runs on Vercel. Import the repository with **Root Directory** `frontend`. Then, under
**Settings**, add the environment variables `BACKEND_URL` (the API's address, such as
`https://pawmapph-api.onrender.com`) and `APP_URL` (the website's own address). Redeploy after changing
these. [`frontend/vercel.json`](../frontend/vercel.json) runs the website in Singapore (`sin1`), next to the
API and the database.

- On Render's free plan, the API's disk is erased whenever it restarts or sleeps (after 15 minutes without
  requests). Photos are kept in the database, so they stay; import files and backups on that disk are
  lost, and a paid plan with a disk keeps them. Neon's free plan holds 0.5 GB, room for a few thousand
  photos beside the data.
- A sleeping API takes 20 seconds to a minute to wake, sometimes longer. The website shows its loading
  screen meanwhile and opens by itself once the API answers. Before a demo, open the site a few minutes
  early. Don't keep the API awake with a ping service: its worker asks the database for jobs every few
  seconds, so Neon's free 100 CU-hours would run out in about 17 days and the database would stop until
  the next month.
- Vercel refuses uploads over 4.5 MB, such as large data imports.
- The new database is empty. Load the areas once from your computer with `DATABASE_URL` set to the same
  connection string: `npm run data:geo -w backend`.
- If the website's address changes, update `APP_URL` both in `render.yaml` and on Vercel.

### Without containers

```bash
npm ci
npm run build                                  # backend → backend/dist, frontend → frontend/.next
npm run db:migrate
npm run start -w backend                       # API
npm run worker -w backend                      # worker (separate process/service)
npm run start -w frontend                      # web app
```

Each process reads its own `.env.local` (`backend/.env.local`, `frontend/.env.local`) or the real
environment. Use a process manager (systemd, PM2, NSSM on Windows) to keep them running.

## 4. CI/CD with GitHub Actions

Two independent workflows run only when their part of the repository changes:

| Workflow | Triggers on | Checks | Publishes (when switched on) |
|---|---|---|---|
| `.github/workflows/backend-deploy.yml` | `backend/**`, `shared/**`, lockfile | lock file, typecheck, lint, build, migrations on a fresh PostGIS (twice), API tests | `ghcr.io/<owner>/<repo>-backend:{sha,latest}` |
| `.github/workflows/frontend-deploy.yml` | `frontend/**`, `shared/**`, lockfile | lock file, typecheck, lint, production build (no API needed) | `ghcr.io/<owner>/<repo>-frontend:{sha,latest}` |

Every push to `main` and every pull request runs the checks. The first one makes sure `package-lock.json`
holds the Linux builds of packages with native code, because GitHub and the images run Linux. If it
fails, run `npm run lockfile:repair` and push the changed lock file.

Publishing images is off until you host the app, so a push only runs the checks. To switch it on, add the
repository variable `PUBLISH_IMAGES` with the value `true` (**Settings → Secrets and variables → Actions →
Variables**). Pushes to `main` then also publish the image and run the `deploy` job in the `production`
environment (add required reviewers there if you want a manual approval step). To publish once without
switching it on, open the workflow in the **Actions** tab and choose **Run workflow**.

To deploy automatically, add a deploy hook URL from your host as a repository secret:

| Secret / variable | Used by | Purpose |
|---|---|---|
| `PUBLISH_IMAGES` (variable) | both | `true` publishes the images, and deploys, on every push to `main`. |
| `BACKEND_DEPLOY_HOOK_URL` (secret) | backend | POSTed after the image is published (redeploy API and worker). |
| `FRONTEND_DEPLOY_HOOK_URL` (secret) | frontend | POSTed after the image is published. |
| `NEXT_PUBLIC_MAP_STYLE_LIGHT` / `_DARK` (variables) | frontend | Optional basemap styles baked into the build. |

Without a hook, pull the new images on the server (`docker compose pull && docker compose up -d --no-build`).
To roll back, deploy a previous `sha-…` tag.

Make the GHCR packages private or public under the repository's **Packages** settings. Private images
need a registry login on the server (`docker login ghcr.io` with a token that has `read:packages`).

## 5. First administrator

On a fresh production database without demo data, register an account on the site, then promote it:

```bash
docker compose exec db psql -U pawmap -d pawmap \
  -c "UPDATE users SET role = 'admin' WHERE email = 'you@example.ph'"
```

(On a managed database, run the same `UPDATE` in its SQL console.) Sign out and in again, open
**Users**, and manage everyone else from there. If sign-ups are closed under **Settings**, open them
briefly or insert the account the same way.

Then connect Gmail under **Settings → Email** and send yourself a test email. Once it arrives,
require sign-in codes for the team under **Settings → Security**. If a mail problem ever keeps everyone out, run on the
server (or with `docker compose run --rm backend node dist/auth-recover.js …`):

```bash
npm run auth:recover -w backend -- unlock name@example.ph      # end a sign-in pause now
npm run auth:recover -w backend -- codes-off                   # make codes each person's choice again
```

## 6. Backups and recovery

- The worker writes a compressed `pg_dump` daily (configurable under **Settings → Backups**,
  default: keep 14) into `BACKUP_DIR`. Photos are in the database, so each backup holds them too. Administrators can back up on demand, download backups and run a
  **test restore**, which restores into a scratch database and compares row counts.
- Copy the backups volume off the server (object storage, another region) on a schedule.
- Restore, with the API and worker stopped:
  ```bash
  docker compose stop backend worker
  docker compose run --rm backend node dist/backup-cli.js list
  docker compose run --rm backend node dist/backup-cli.js restore <id> --yes   # makes a safety backup first
  docker compose start backend worker
  ```
- Rehearse with `node dist/backup-drill.js` (restores the latest backup into a scratch database twice
  and checks PostGIS and geocoding).

The test restore needs a database it may create: the app role needs `CREATEDB`, and a
`pawmap_template` database with the extensions installed lets it work without superuser rights.
Managed databases that forbid `CREATE DATABASE` can still take and restore backups; only the in-app
test restore is unavailable.

## 7. Operations checklist

- [ ] `APP_URL` is the public `https://` address; `PAWMAP_DEMO` is empty.
- [ ] Database, API and worker are not reachable from the internet; only the reverse proxy is.
- [ ] The reverse proxy sets `X-Forwarded-For`, and port 3000 is reachable only through it.
- [ ] `storage` and `backups` are on persistent volumes; backups are copied off-site.
- [ ] `/api/health` is monitored; **Settings → Backups** shows the worker online.
- [ ] Demo accounts (`@pawmap.test`, `@example.com`) do not exist in production.
- [ ] Gmail is connected under **Settings → Email** (or `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` are set), its
      **Send test email** arrives, and sign-in codes are required at least for the team.
- [ ] Every administrator's email can receive mail (no `@pawmap.test` addresses).
- [ ] The site is served over https (browsers will refuse plain http for half a year once they've seen it).
- [ ] Optional: `MAP_CONTACT` is an address someone reads, so the public map services can reach you
      before they block heavy traffic.
- [ ] Expected traffic fits the free map services' fair use, or `PHOTON_URL`, `NOMINATIM_URL` and
      `OSRM_URL` point at your own instances (see [Map services](#map-services)).
