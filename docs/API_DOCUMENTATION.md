# PawMap PH REST API

The backend (`backend/`) is an Express 5 REST API in front of PostgreSQL + PostGIS. The web app
(`frontend/`) has no database access: its server components and server actions call this API, and the
browser reaches it through the web app's `/api/*` passthrough. Every endpoint below is therefore
reachable at two addresses with the same path:

| Caller | Base address | Notes |
|---|---|---|
| Browser | `https://<web app>/api/...` | Forwarded by `frontend/src/app/api/[...path]/route.ts` to `BACKEND_URL`. |
| Web app server | `BACKEND_URL` + `/api/...` (default `http://127.0.0.1:4000`) | Forwards the visitor's cookie, IP and user agent. |
| Other clients | `https://<api host>/api/...` | Browser origins must be listed in `CORS_ORIGINS`. |

Request and response types shared by both sides live in `shared/src/types.ts` (`@pawmap/shared/types`).

## Conventions

### Authentication and sessions

- `POST /api/auth/login` with `{ "email", "password" }` sets the **`pawmap_session`** cookie
  (HttpOnly, `SameSite=Lax`, `Secure` when `APP_URL` is https, 30-day expiry). Send it back on every
  request. Only a hash of the token is stored in the `sessions` table.
- When the account uses sign-in codes, the login answers `{ "ok": true, "redirect": "/login/verify" }`
  instead, emails a 6-digit code and sets a short-lived **`pawmap_challenge`** cookie. `POST /api/auth/verify`
  with `{ "code" }` then starts the session. A code works once, for 10 minutes; 5 wrong codes end the step;
  `POST /api/auth/resend` sends a new one (at most once a minute and five times an hour), which replaces it.
- Wrong passwords are counted in the database: after **5** for an account from one network (Settings →
  Security, 3 to 10), signing in there pauses for **15 minutes** (5 to 15), and the answer is `429` with
  `retryAfter` in seconds. Wider limits slow down guessing over many networks or many accounts (25
  failures from one network), but never on a network the account signed in from before. Pauses end by
  themselves; nothing locks for good.
- After each sign-in, the owner gets one email alert (time, device, IP address, approximate place), unless
  turned off under Settings → Security.
- `GET /api/auth/me` returns `{ "user": … }`, with `user: null` for visitors. The user includes `role`,
  `roleName` and `permissions`, read from the database on every request.
- Kinds of account: `admin`, `staff`, `client`, `rescuer`, `shelter_manager`. Shelter manager endpoints
  marked ¹ also require the account to be linked to a shelter; otherwise they answer `409` with code
  `shelter_setup_required`.

### Access column

| Value | Meaning |
|---|---|
| Public | No session needed. |
| Public, user-aware | No session needed, but the answer depends on who is asking (e.g. exact coordinates of sensitive species, private lost-and-found details, restricted photos). |
| Signed in | Any active account. |
| `records.view`, `users.edit`, … | A permission. Administrators hold every permission; everyone else holds those of their role (`access_roles`, edited under **Users → Roles and permissions**). An action permission (create, edit, delete, approve, manage, export) includes viewing. "`a` or `b`" accepts either. |
| Client / Rescuer / Shelter manager / Admin | That kind of account only. Admins do not automatically pass checks for other kinds' workspaces. "Admin" alone marks what stays with administrators: roles, security settings, exact places of sensitive species and backup downloads. |

Without a session, protected endpoints answer `401`; without the permission, `403`. Services check the
permission again before they write, so a route can't be reached around its guard.

### Reads

`GET` endpoints return JSON. Dates are ISO 8601 strings (the web app revives them into `Date`s).
Most page-data endpoints mirror a screen of the web app, so one request returns everything that
screen shows.

List endpoints accept the same query parameters:

| Parameter | Meaning |
|---|---|
| `q` | Free-text search. |
| `page` | 1-based page number. |
| `size` | Page size, from the list's allowed sizes (usually 25, 50, 100). |
| `sort`, `dir` | Sort key (per list) and `asc` / `desc`. |
| other keys | List-specific filters, e.g. `status`, `province`, `category`, `from`, `to`. |

### Writes (actions)

`POST`, `PUT`, `PATCH` and `DELETE` endpoints take a JSON body and answer with an **action result**
(`ActionResult` in `shared/src/action.ts`):

```json
{ "ok": true, "message": "Report submitted", "data": { "id": 123 }, "redirect": "/account/reports/123" }
{ "ok": false, "message": "Please fix the highlighted fields.", "fieldErrors": { "phone": "Enter a valid number" } }
```

| Status | When |
|---|---|
| `200` | `ok: true`. |
| `422` | Validation failed; `fieldErrors` maps field names to messages. |
| `400` | The action was refused for another reason (e.g. a status change that isn't allowed). |

Writes that would store duplicate information answer `ok: false` with a message that names the
existing item, for example `This sighting is already recorded as record #1204` or `You already reported
this animal (RR-26-00073)`. The rules are listed in the database schema guide ("Duplicates refused at
entry"). Imports don't fail on duplicates: those rows are skipped and listed in the error report.

Every write that changes data is recorded in the audit log (`GET /api/admin/audit`).

### Errors

Other failures use `{ "error": "Human-readable message", "code": "optional_machine_code" }`
(`ApiErrorBody`): `400` bad input, `401` not signed in, `403` not allowed, `404` not found (also used
instead of `403` where revealing existence would leak information), `409` conflict, `410` file missing
from storage, `413` body over 2 MB, `500` unexpected error (details only in the server log).

### Files

- Upload photos first with `POST /api/uploads` (multipart, one file per request, images are re-encoded
  to WebP, which drops EXIF location data), then pass the returned ids when submitting the form they belong to.
- `GET /api/files/:id` serves a file if the viewer may see it.
- A profile photo (`POST /api/account/photo`) or the site logo (`POST /api/admin/settings/logo`) is sent
  as one multipart field `file` (JPEG, PNG or WebP, up to 10 MB), already cropped square in the browser.
  The server stores a 512 × 512 WebP and replaces the previous image; `DELETE` on the same path removes it.
- Imports are uploaded with `POST /api/imports` (multipart) and processed by the worker; follow progress
  with `GET /api/imports/:id`.

### Exports

`GET /api/export/:dataset?format=csv|xlsx` streams the dataset with the same filters as its list page,
so exports of 100k+ records don't load into memory. Sensitive species coordinates stay generalized
unless the user has sensitive-data access.

### Real-time notifications

`GET /api/notifications/stream` is a Server-Sent Events stream (`text/event-stream`). It sends an event
whenever a notification is created for the signed-in user (PostgreSQL `LISTEN/NOTIFY` under the hood).

`GET /api/map/stream` is the same kind of stream for the public map. Database triggers announce every
change to rescue reports, lost-and-found posts, shelters and veterinary services, and the stream sends
`event: change` with `{ "layer": "rescues" | "lostfound" | "shelters" | "services" }`, so open maps
reload just that layer. It carries no record data; the reload goes through `GET /api/map/:layer` and
its usual privacy rules.

### Maps

`GET /api/tiles/observations/{z}/{x}/{y}` returns Mapbox Vector Tiles (`application/vnd.mapbox-vector-tile`)
built by PostGIS (`ST_AsMVT`), clustered by zoom and cached. `GET /api/map/:layer` returns GeoJSON for
the smaller layers (rescues, shelters, services, lost and found).

Street-level search, street addresses and directions come from free OpenStreetMap services, called
by the backend and never by the browser:

| Endpoint | Service | Pacing | Cached for |
|---|---|---|---|
| `GET /api/geo?op=search` (streets and places, after PSGC areas) | Photon | 4 requests/s | 1 hour |
| `GET /api/geo?op=address` (street and landmark) | Nominatim | 1 request/s, their policy | 24 hours |
| `GET /api/routes` | OSRM (FOSSGIS servers) | 1 request/s, their policy | 10 minutes |

When a service is slow or down, search falls back to PSGC areas only, the address falls back to the
barangay, city and province from PostGIS, and directions answer `503`. Point `PHOTON_URL`,
`NOMINATIM_URL` and `OSRM_URL` at your own instances for heavy use (see the deployment guide).

### Health

`GET /api/health` → `{ "status": "ok", "database": "ok", "latencyMs": 3 }`. Used by Docker health
checks and load balancers.

## Endpoints

This reference is generated from `backend/src/modules/*/*.routes.ts`: the access column comes from the
route middleware or the guard call in the handler, the description from the handler's doc comment.
¹ = the account must also be linked to a shelter.

### Authentication

Source: `backend/src/modules/auth/`

| Method | Path | Access | Description |
|---|---|---|---|
| POST | `/api/auth/login` | Public | Step one: checks the password. Starts a session (sets the session cookie), or sends a code when the account needs one. |
| GET | `/api/auth/challenge` | Public, user-aware | The code step this browser is in (who the code went to, when another may be sent), for the page that asks for it. |
| POST | `/api/auth/verify` | Public, user-aware | Step two: checks the emailed code (`{ code }`) and starts the session. |
| POST | `/api/auth/resend` | Public, user-aware | Sends a new code; the previous one stops working. |
| POST | `/api/auth/cancel` | Public, user-aware | Gives up on the code step, e.g. to sign in with another account. |
| POST | `/api/auth/register` | Public | Creates a client account and signs it in. |
| POST | `/api/auth/logout` | Public, user-aware | Ends the current session (clears the cookie). |
| GET | `/api/auth/me` | Public, user-aware | `{ user }`: the signed-in user, or null for visitors (never an error, so pages can render for everyone). |

### App shell and dashboards

Source: `backend/src/modules/dashboard/`

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/api/app/shell` | Public, user-aware | Unread count and sidebar badges for the page frame (`?area=site\|admin\|rescuer\|shelter`). |
| GET | `/api/admin/dashboard` | Admin or staff | Page data for `/admin`. |
| GET | `/api/admin/verification` | Any of `rescues.approve`, `shelters.approve`, `services.approve`, `records.approve`, `lostfound.approve` | Page data for `/admin/verification`: queue sizes plus the rows of the open tab. |

### Public pages

Source: `backend/src/modules/public/`

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/api/public/home` | Public | Page data for the home page: headline numbers, adoptable animals and recent activity. |
| GET | `/api/public/map-filters` | Public | Filter options for the explore map, plus the label of a preselected species. |
| GET | `/api/public/sitemap` | Public | Addresses of every public record (species with records, published adoption listings, active lost-and-found posts, and the shelters and veterinary services in the public directory) with their last change, for the web app's `/sitemap.xml`. Cached for an hour. |

### My account (clients)

Source: `backend/src/modules/account/`

| Method | Path | Access | Description |
|---|---|---|---|
| PATCH | `/api/account/profile` | Signed in | Update name, phone and notification preferences. |
| POST | `/api/account/password` | Signed in | Change password (current password required). |
| POST | `/api/account/email` | Admin | Change your own sign-in email: `{ email, current }` (current password required). Where email can be sent, a code goes to the new address first and `data.challenge` describes it. Other accounts ask an administrator, who edits the account under Users. |
| POST | `/api/account/email/confirm` | Admin | Finishes an email change with the code sent to the new address (`{ code }`). The old address is told. |
| POST | `/api/account/two-factor` | Signed in | Sends a code to the account's address; entering it turns sign-in codes on. |
| POST | `/api/account/two-factor/confirm` | Signed in | Turns sign-in codes on with that code (`{ code }`). |
| DELETE | `/api/account/two-factor` | Signed in | Turns sign-in codes off, confirmed with the current password (`{ current }`). Where the site requires codes for this kind of account, they are still asked for. |
| POST | `/api/account/code/resend` | Signed in | Another code for the step in progress on the profile page. |
| POST | `/api/account/photo` | Signed in | Set my profile photo (multipart field "file": a square image cropped in the browser). |
| DELETE | `/api/account/photo` | Signed in | Removes the profile photo; the account's initials show instead. |
| POST | `/api/account/sessions/sign-out-others` | Signed in | Sign out every other device. |
| POST | `/api/notifications/read-all` | Signed in | Mark all of my notifications read. |
| DELETE | `/api/notifications/read` | Signed in | Delete my read notifications. |
| GET | `/api/account/overview` | Signed in | Page data for `/account`. |
| GET | `/api/account/applications` | Signed in | Page data for `/account/applications`. |
| GET | `/api/account/feedback` | Signed in | Page data for `/account/feedback`. |
| GET | `/api/account/lost-found` | Signed in | Page data for `/account/lost-found`. |
| GET | `/api/account/profile` | Signed in | Page data for `/account/profile` (and, on the dashboard, `/admin/settings/profile` and `/admin/settings/password`), including `sessions`: `{ current, last_seen_at, user_agent, ip }` for each device signed in, this one first. |
| GET | `/api/account/reports` | Signed in | Page data for `/account/reports`. |
| GET | `/api/account/reports/:id` | Signed in | Page data for `/account/reports/[id]`. |

### Geography

Source: `backend/src/modules/geo/`

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/api/geo` | Public | Geographic lookups, chosen by `op`: `locate` (`lat`, `lng` → region, province, city and barangay), `address` (`lat`, `lng` → street, nearby landmark and area), `areas` (`level`, `parent` → options for cascading selects), `bounds` (`level`, `code` → bounding box to fit the map), `search` (`q` → cities and barangays, then streets and places). |
| GET | `/api/geo/shapes` | Public | Simplified region or province polygons (GeoJSON) for choropleth maps. |

### Map tiles and layers

Source: `backend/src/modules/map/`

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/api/tiles/observations/:z/:x/:y` | Public, user-aware | One vector tile of wildlife records, clustered by zoom. Sensitive species are snapped to the privacy grid unless the viewer may see exact coordinates. |
| GET | `/api/map/observations/count` | Public | How many records match the current map filters. |
| GET | `/api/map/nearest` | Public, user-aware | Closest shelters, veterinary services and open rescue cases to a point (`?lat=&lng=&limit=`, limit 1–10, default 5): `{ shelters, services, rescues }`, each item with `lng`, `lat`, `distance` (metres, straight line) and `props`. For public viewers, rescue distances are measured from the rounded public location. |
| GET | `/api/map/stream` | Public | Server-Sent Events naming each map layer that changed, so open maps reload it. |
| GET | `/api/map/:layer` | Public, user-aware | GeoJSON for the smaller map layers. Public viewers get rescue and lost-pet locations rounded to a coarse grid; admins and rescuers get exact points. |

### Files and uploads

Source: `backend/src/modules/files/`

| Method | Path | Access | Description |
|---|---|---|---|
| POST | `/api/uploads` | Signed in | Upload one photo (multipart field `file`, plus `entity`); attach it by id when submitting a form. |
| DELETE | `/api/uploads/:id` | Signed in | Removes a photo the user uploaded but has not attached to a record yet. |
| GET | `/api/files/:id` | Public, user-aware | A stored file, if this viewer may see it. Rescue photos can show people's homes, so only the reporter, the case's rescuer and admins see them. Answers 404 (not 403) so the file's existence isn't revealed. |

### Exports

Source: `backend/src/modules/exports/`

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/api/export` | Signed in | Datasets the signed-in user may download. |
| GET | `/api/export/:dataset` | Signed in | Download a dataset as CSV or Excel (`?format=csv\|xlsx` plus list filters). Streamed and audited; permission is checked per dataset. |

### Notifications and announcements

Source: `backend/src/modules/notifications/`

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/api/announcements/active` | Public, user-aware | Announcement banners for the current viewer. |
| GET | `/api/notifications/inbox` | Signed in | My notifications for the inbox page. |
| GET | `/api/notifications` | Signed in | Latest notifications for the bell menu (`?limit=&after=`). |
| POST | `/api/notifications` | Signed in | Mark notifications read (`{ ids }` or `{ all: true }`). |
| GET | `/api/notifications/stream` | Signed in | Server-Sent Events: new notifications as they happen. |
| POST | `/api/announcements/:id/dismiss` | Signed in | Hides an announcement for the signed-in user. |
| POST | `/api/admin/announcements` | `notifications.create` | Create or update a site announcement. |
| DELETE | `/api/admin/announcements/:id` | `notifications.delete` | Delete an announcement. |
| POST | `/api/admin/notification-events` | `notifications.manage` | Edit a notification event's title and body templates. |
| POST | `/api/admin/notification-events/:key/toggle` | `notifications.manage` | Turn a notification event on or off. |
| POST | `/api/admin/notification-events/:key/test` | `notifications.manage` | Send a test notification of this event to yourself. |
| GET | `/api/admin/notifications` | `notifications.view` | Page data for `/admin/notifications`. |

### Rescue reports

Source: `backend/src/modules/rescues/`

| Method | Path | Access | Description |
|---|---|---|---|
| POST | `/api/rescues` | `reporting.create` | Submit a rescue report (location, urgency, photos). |
| POST | `/api/rescues/notes` | Signed in | Reporter or case handler adds information (and photos) to the timeline. |
| POST | `/api/rescues/:id/cancel` | Signed in | Cancel my own report while it is still pending. |
| POST | `/api/admin/rescues/review` | `rescues.approve` | Approve or reject a pending report. |
| POST | `/api/admin/rescues/assign` | `rescues.approve` | Assign an approved report to a rescuer. |
| POST | `/api/admin/rescues/status` | `rescues.edit` | Set a report's status with a note (admin override). |
| POST | `/api/admin/rescues/:id/merge` | `rescues.approve` | Duplicate review: point one report at the original and close it. |
| POST | `/api/rescuer/cases/respond` | `cases.edit` | Accept, decline or start an assigned case. |
| POST | `/api/rescuer/cases/resolve` | `cases.edit` | Close a case with its outcome. |
| GET | `/api/admin/rescues` | `rescues.view` | Page data for `/admin/rescues`. |
| GET | `/api/admin/rescues/:id` | `rescues.view` | Page data for `/admin/rescues/[id]`. |

### Rescuer workspace

Source: `backend/src/modules/rescuer/`

| Method | Path | Access | Description |
|---|---|---|---|
| PUT | `/api/rescuer/profile` | Rescuer | Update coverage area, radius and organization. |
| PUT | `/api/rescuer/availability` | Rescuer | Set availability (available, busy, off duty). |
| GET | `/api/rescuer/dashboard` | Rescuer | Page data for `/rescuer`. |
| GET | `/api/rescuer/cases` | `cases.view` | Page data for `/rescuer/cases`. |
| GET | `/api/rescuer/cases/:id` | `cases.view` | Page data for `/rescuer/cases/[id]`. |
| GET | `/api/rescuer/history` | `cases.view` | Page data for `/rescuer/history`. |
| GET | `/api/rescuer/profile` | Rescuer | Page data for `/rescuer/profile`. |

### Lost and found

Source: `backend/src/modules/lostfound/`

| Method | Path | Access | Description |
|---|---|---|---|
| POST | `/api/lost-found` | `posts.create` | Post a lost or found pet (goes to moderation). |
| POST | `/api/lost-found/contact` | `posts.create` | Send a message to a post's owner without revealing contact details. |
| POST | `/api/lost-found/:id/close` | Signed in | Mark my post reunited or closed. |
| POST | `/api/admin/lost-found/moderate` | `lostfound.approve` | Approve, reject or hide lost-and-found posts. |
| GET | `/api/lost-found/:id` | Public, user-aware | One post. Unreviewed or rejected posts are visible only to their author and admins; other viewers get the location rounded and the phone number only if the author chose to show it. |
| GET | `/api/lost-found` | Public | Page data for `/lost-found`. |
| GET | `/api/admin/lost-found` | `lostfound.view` | Page data for `/admin/lost-found`. |

### Adoption

Source: `backend/src/modules/adoption/`

| Method | Path | Access | Description |
|---|---|---|---|
| POST | `/api/adoption/applications` | `adopting.create` | Apply to adopt a listed animal. |
| POST | `/api/adoption/applications/:id/withdraw` | Client | Withdraw my application. |
| POST | `/api/admin/adoption/listings/:id/status` | `adoptions.approve` | Admin moderation of a shelter's listing (e.g. a policy problem). |
| GET | `/api/adoption/listings/:id` | Public, user-aware | Data for /adopt/[id] and its apply page: the listing (published or closed only) and the viewer's latest application for it, if any. |
| GET | `/api/adoption/listings` | Public | Page data for `/adopt`. |
| GET | `/api/admin/adoptions` | `adoptions.view` | Page data for `/admin/adoptions`: KPIs, shelter filter options and one page of listings or applications. |

### Shelter manager workspace

Source: `backend/src/modules/shelter/`

| Method | Path | Access | Description |
|---|---|---|---|
| POST | `/api/shelter/register` | `shelter.edit` | Register a shelter (verified by an admin). |
| PUT | `/api/shelter/profile` | Shelter manager ¹, `shelter.edit` | Update the shelter's public profile. |
| PUT | `/api/shelter/capacity` | Shelter manager ¹, `shelter.edit` | Update total and available capacity and intake status. |
| POST | `/api/shelter/animals` | Shelter manager ¹, `shelter_animals.create` or `shelter_animals.edit` | Add or update an animal in care. |
| POST | `/api/shelter/animals/status` | Shelter manager ¹, `shelter_animals.edit` | Status changes other than adoption (which goes through an adoption record). |
| POST | `/api/shelter/listings` | Shelter manager ¹, `shelter_listings.create` or `shelter_listings.edit` | Create or update an adoption listing. |
| POST | `/api/shelter/listings/:id/status` | Shelter manager ¹, `shelter_listings.edit` | Publish, pause or close a listing. |
| POST | `/api/shelter/applications/status` | Shelter manager ¹, `shelter_applications.approve` | Move an application through review (interview, approve, decline). |
| POST | `/api/shelter/applications/notes` | Shelter manager ¹, `shelter_applications.approve` | Save internal notes on an application. |
| POST | `/api/shelter/adoptions` | Shelter manager ¹, `shelter_adoptions.create` | Completes an approved application, or records a walk-in adoption for an animal. |
| POST | `/api/shelter/adoptions/followups` | Shelter manager ¹, `shelter_adoptions.create` | Record a post-adoption follow-up. |
| GET | `/api/shelter/dashboard` | Shelter manager ¹ | Page data for `/shelter`. |
| GET | `/api/shelter/animals` | Shelter manager ¹, `shelter_animals.view` | Page data for `/shelter/animals`. |
| GET | `/api/shelter/animals/:id` | Shelter manager ¹, `shelter_animals.view` | Page data for `/shelter/animals/[id]`. |
| GET | `/api/shelter/listings` | Shelter manager ¹, `shelter_listings.view` | Page data for `/shelter/listings`. |
| GET | `/api/shelter/adoptions` | Shelter manager ¹, `shelter_adoptions.view` | Page data for `/shelter/adoptions`. |
| GET | `/api/shelter/adoptions/:id` | Shelter manager ¹, `shelter_adoptions.view` | Page data for `/shelter/adoptions/[id]`. |
| GET | `/api/shelter/applications` | Shelter manager ¹, `shelter_applications.view` | Page data for `/shelter/applications`. |
| GET | `/api/shelter/applications/:id` | Shelter manager ¹, `shelter_applications.view` | Page data for `/shelter/applications/[id]`. |
| GET | `/api/shelter/capacity` | Shelter manager ¹ | Page data for `/shelter/capacity`. |
| GET | `/api/shelter/listings/:id` | Shelter manager ¹, `shelter_listings.view` | Page data for `/shelter/listings/[id]`. |
| GET | `/api/shelter/listable-animals` | Shelter manager ¹, `shelter_listings.create` | Page data for `/shelter/listings/new`. |
| GET | `/api/shelter/profile` | Shelter manager ¹ | Page data for `/shelter/profile`. |

### Shelters and veterinary directory

Source: `backend/src/modules/directory/`

| Method | Path | Access | Description |
|---|---|---|---|
| POST | `/api/admin/shelters` | `shelters.create` or `shelters.edit` | Create or update a shelter. |
| POST | `/api/admin/shelters/:id/verification` | `shelters.approve` | Verify, reject or suspend a shelter. |
| POST | `/api/admin/shelters/:id/managers` | `shelters.manage` | Link a shelter manager account. |
| DELETE | `/api/admin/shelters/managers/:userId` | `shelters.manage` | Unlink a manager from their shelter. |
| POST | `/api/admin/services` | `services.create` or `services.edit` | Create or update a veterinary service. |
| POST | `/api/admin/services/verification` | `services.approve` | Single or bulk verification of veterinary and welfare listings. |
| GET | `/api/directory/locator` | Public | Page data for `/services`. |
| GET | `/api/directory/shelters/:slug` | Public | Page data for `/services/shelters/[slug]`: the shelter's public profile and its adoption listings. |
| GET | `/api/directory/services/:slug` | Public | Page data for `/services/vets/[slug]`: the service and other services within 10 km. |
| GET | `/api/admin/shelters` | `shelters.view` | Page data for `/admin/shelters`. |
| GET | `/api/admin/shelters/:id` | `shelters.view` | Page data for `/admin/shelters/[id]`. |
| GET | `/api/admin/services` | `services.view` | Page data for `/admin/services`. |
| GET | `/api/admin/services/:id` | `services.view` | Page data for `/admin/services/[id]`. |

### Animal records (observations)

Source: `backend/src/modules/records/`

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/api/records/at` | Public, user-aware | The records inside one map cluster cell (when a cluster can't be split further, e.g. many records at one birding hotspot), with the same filters and location generalisation as the tiles. |
| GET | `/api/records/:id` | Public, user-aware | Summary of one record for map popups. Sensitive locations stay generalized. |
| GET | `/api/records/:id/position` | `records.edit` | Exact coordinates of a record, for admins moving it. |
| POST | `/api/admin/records` | `records.create` | Create an animal record. |
| PUT | `/api/admin/records` | `records.edit` | Update an animal record. |
| POST | `/api/admin/records/verification` | `records.approve` | Verify, flag or reject one or many records. |
| POST | `/api/admin/records/:id/move` | `records.edit` | Moves a record's pin (map management) and recomputes its administrative areas. |
| DELETE | `/api/admin/records/:id` | `records.delete` | Delete an animal record. |
| GET | `/api/admin/records/:id` | `records.view` | Page data for `/admin/records/[id]`. |
| GET | `/api/admin/records` | `records.view` | Page data for `/admin/records`. |

### Species

Source: `backend/src/modules/species/`

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/api/species/search` | Public | Species typeahead (`?q=&limit=`). |
| PUT | `/api/admin/species` | `species.edit` | Update a species (names, category, IUCN status, sensitivity). |
| POST | `/api/admin/species/:id/refresh` | `species.edit` | Fill in the empty fields of one species: names, description and habitat from GBIF and Wikipedia, and a credited photo (GBIF field or museum photos, then Wikipedia). |
| GET | `/api/species/directory` | Public | Page data for `/animals`. |
| GET | `/api/species/by-slug/:slug` | Public | Page data for `/animals/[slug]`: the species, records per year, top provinces and how widespread it is. |
| GET | `/api/admin/species/:id` | `species.view` | Page data for `/admin/species/[id]`. |
| GET | `/api/admin/species` | `species.view` | Page data for `/admin/species`. |

### Datasets, imports and jobs

Source: `backend/src/modules/datasets/`

| Method | Path | Access | Description |
|---|---|---|---|
| POST | `/api/imports` | `datasets.create` | Start an import (multipart: `file`, `sourceId`, `mode`, `dryRun`, `mapping` JSON). Runs in the worker. |
| GET | `/api/imports/:id` | `datasets.view` | Live status of an import, polled by the import page. |
| GET | `/api/imports/:id/errors` | `datasets.view` | Rejected rows as CSV, so the source file can be fixed and re-imported. |
| GET | `/api/imports/:id/file` | `datasets.view` | The original uploaded file (kept for traceability). |
| POST | `/api/admin/imports/:id/cancel` | `datasets.manage` | Cancel a running import. |
| POST | `/api/admin/imports/:id/rerun` | `datasets.manage` | Run an import again (e.g. after a dry run). |
| POST | `/api/admin/sources` | `datasets.manage` | Create or update a data source. |
| DELETE | `/api/admin/sources/:id` | `datasets.manage` | Delete an unused data source. |
| POST | `/api/admin/jobs` | Any of `datasets.manage`, `records.approve`, `rescues.approve`, `species.edit` | Start a maintenance job (`{ type }`: `duplicate_scan`, `refresh_stats`, `enrich_species` or `species_photos`, which finds a credited photo for every species without one). |
| GET | `/api/admin/datasets` | `datasets.view` | Page data for `/admin/datasets`. |
| GET | `/api/admin/jobs` | `datasets.view` | Page data for `/admin/datasets/jobs`. |
| GET | `/api/admin/sources` | `datasets.view` | Page data for `/admin/datasets/sources`. |
| GET | `/api/admin/imports/:id` | `datasets.view` | Page data for `/admin/datasets/imports/[id]`. |

### Duplicate detection

Source: `backend/src/modules/duplicates/`

| Method | Path | Access | Description |
|---|---|---|---|
| POST | `/api/admin/duplicates/resolve` | `records.approve` or `rescues.approve` | Resolves observation duplicate candidates. "merge" archives the newer record (record_b) and points it at the original, so it disappears from maps and counts but stays traceable. "dismiss" marks the pair as not a duplicate. |
| GET | `/api/admin/duplicates` | `records.view` or `rescues.view` | Page data for `/admin/duplicates`. |

### Feedback and corrections

Source: `backend/src/modules/feedback/`

| Method | Path | Access | Description |
|---|---|---|---|
| POST | `/api/feedback` | `corrections.create` | Report a problem or suggest a correction. |
| POST | `/api/admin/feedback/respond` | `feedback.edit` | Respond to feedback and set its status. |
| GET | `/api/admin/feedback` | `feedback.view` | Page data for `/admin/feedback`. |

### User management

Source: `backend/src/modules/users/`

| Method | Path | Access | Description |
|---|---|---|---|
| POST | `/api/admin/users` | `users.create` | Create a user account. |
| PUT | `/api/admin/users` | `users.edit` | Update a user's details. |
| POST | `/api/admin/users/:id/role` | `users.edit` | Change a user's role. |
| POST | `/api/admin/users/:id/status` | `users.manage` | Activate, suspend or deactivate an account. |
| POST | `/api/admin/users/:id/reset-password` | `users.manage` | Set a temporary password (user must change it at sign-in). |
| POST | `/api/admin/users/:id/sensitive-access` | Admin | Allow or revoke exact coordinates for sensitive species. |
| GET | `/api/admin/users` | `users.view` | Page data for `/admin/users`. |
| GET | `/api/admin/users/:id` | `users.view` | Page data for `/admin/users/[id]`. |
| GET | `/api/admin/roles` | Admin | `{ roles, admins }`: every role with its permissions and how many people hold it. |
| GET | `/api/admin/roles/:id` | Admin | One role, with its `version` for saving. |
| POST | `/api/admin/roles` | Admin | Create a role: `{ baseRole, name, description, permissions[] }`. `baseRole` is the kind of account it is for. |
| PUT | `/api/admin/roles/:id` | Admin | Save a role (same body plus `version`). If someone saved it in the meantime, `409` with the current version. |
| DELETE | `/api/admin/roles/:id` | Admin | Delete a role nobody holds. |

### System settings, categories, geography and backups

Source: `backend/src/modules/settings/`

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/api/settings/public` | Public | Settings anyone may see (site logo, footer contact details, whether sign-ups are open). |
| PUT | `/api/admin/settings` | `settings.manage` | Save system settings. With `section` (`organization`, `moderation`, `privacy` or `quality`), only that settings page's fields are read and saved. |
| PUT | `/api/admin/settings/backups` | `backups.manage` | Save the daily backup schedule and retention. |
| GET | `/api/admin/settings/security` | Admin | Page data for `/admin/settings/security`: the sign-in rules, whether email is being sent, and how many accounts use codes. |
| PUT | `/api/admin/settings/security` | Admin | Save the sign-in rules: `{ maxAttempts, cooldownMinutes, twoFactor, loginAlerts }`, where `twoFactor` is `optional`, `staff` or `everyone`. Requiring codes needs working email, and the administrator must have turned on codes for their own account first. |
| GET | `/api/admin/settings/mail` | Admin | Page data for `/admin/settings/email`: whether email is sent and from where (`environment`, `settings` or none), the connected `gmail` address, `hasPassword` (never the app password itself), and the last 7 days of mail. |
| PUT | `/api/admin/settings/mail` | Admin | Connect Gmail: `{ gmail, password }`, where `password` is an app password (spaces are ignored). Gmail checks both first; nothing is saved if it refuses. An empty `password` keeps the saved one for the same address. Refused while `SMTP_HOST` is set. |
| DELETE | `/api/admin/settings/mail` | Admin | Disconnect Gmail. Refused while sign-in codes are required. |
| POST | `/api/admin/settings/mail/test` | Admin | Sends a test message to your own address. |
| POST | `/api/mail-relay/claim` | Public | The website's half of the mail relay: `{ ticket }`, a one-time ticket the API posted to `APP_URL/mail-relay`, answered with the job (mail server and message) once, within two minutes. 404 for an unknown, used or expired ticket. |
| POST | `/api/admin/settings/logo` | `settings.manage` | Replace the site logo (multipart field "file": a square image cropped in the browser). |
| DELETE | `/api/admin/settings/logo` | `settings.manage` | Goes back to the built-in PawMap logo. |
| POST | `/api/admin/categories` | `settings.manage` | Create or update an animal category. |
| DELETE | `/api/admin/categories/:id` | `settings.manage` | Delete an unused category. |
| POST | `/api/admin/geography/reassign` | `settings.manage` | Queue re-assignment of records to administrative areas. |
| POST | `/api/admin/backups` | `backups.create` | Queue a database backup. |
| GET | `/api/backups/:id` | Admin | A completed backup's file, for download. Every download is written to the audit log. |
| POST | `/api/admin/backups/:id/verify` | `backups.create` | Queue a test restore of a backup. |
| DELETE | `/api/admin/backups/:id` | `backups.delete` | Delete a backup file. |
| GET | `/api/admin/settings` | `settings.view` | Page data for `/admin/settings`. |
| GET | `/api/admin/categories` | `settings.view` | Page data for `/admin/settings/categories`. |
| GET | `/api/admin/backups` | `backups.view` | Page data for `/admin/settings/backups`. |
| GET | `/api/admin/geography` | `settings.view` | Page data for `/admin/settings/geography`: totals, the drill-down path and either one level of areas or search matches. |

### Lookups

Source: `backend/src/modules/lookups/`

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/api/lookups/categories` | Public, user-aware | Animal categories for pickers (`?all=1` includes inactive ones, admins only). |
| GET | `/api/lookups/shelters` | `users.create` or `users.edit` | Shelters a shelter-manager account can be attached to. |
| GET | `/api/lookups/roles` | `users.create` or `users.edit` | The roles this person may give, for the role picker on account pages. |

### Audit log

Source: `backend/src/modules/audit/`

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/api/admin/audit` | `audit.view` | Page data for `/admin/audit`. |

### Analytics

Source: `backend/src/modules/analytics/`

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/api/admin/analytics` | `analytics.view` | Page data for `/admin/analytics`. |

### Directions

Source: `backend/src/modules/routing/`

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/api/routes` | Public | Directions between two points (`?from=lng,lat&to=lng,lat&mode=driving\|walking\|cycling`): `{ mode, routes, attribution }` with up to three routes, fastest first, each with `distance` (m), `duration` (s, no traffic), `summary` (main roads) and a GeoJSON `geometry`. 404 when no route exists, 503 when the routing service is busy or unreachable. |

### Search

Source: `backend/src/modules/search/`

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/api/search` | Public, user-aware | Quick search for the search box (Ctrl+K) (`?q=`, at least 2 characters): `{ groups: [{ label, items: [{ title, subtitle, href }] }] }`, up to 5 items per group. Everyone gets animals, vets and shelters, pets for adoption, and lost and found; signed-in users also get their own rescue reports; admins also get all rescue reports, users and (for a number) animal records; rescuers get their cases; shelter managers get their shelter's animals. Never cached. |
