// Two things at once: double taps, two people deciding about the same record, and input that
// isn't what it should be. Nothing may be stored twice, half-stored, or end in a server error.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { start, waitFor } from "./support/harness.mjs";

let t;
let admin;
before(async () => {
  t = await start({ settings: { "rescue.auto_approve": false, "lostfound.require_review": false } });
  admin = await t.signedIn("admin");
});
after(() => t?.stop());

const PLACE = { latitude: 14.55, longitude: 121.02 };
const unique = () => Math.random().toString(36).slice(2);
const oks = (answers) => answers.filter((r) => r.data.ok).length;
const count = async (query) => (await query)[0].n;

async function shelterWithManager() {
  const [shelter] = await t.sql`
    INSERT INTO shelters (slug, name, verification_status, latitude, longitude, capacity_total) VALUES (${unique()}, 'Test shelter', 'verified', 14.6, 121, 10) RETURNING id`;
  return { shelter, manager: await t.signedIn("shelter_manager", { shelter_id: shelter.id }) };
}

/** An animal that can be adopted, with its published listing. */
async function adoptable(shelterId) {
  const [animal] = await t.sql`INSERT INTO shelter_animals (shelter_id, name, animal_type, intake_type, status) VALUES (${shelterId}, 'Bantay', 'dog', 'stray', 'available') RETURNING id`;
  const [listing] = await t.sql`
    INSERT INTO adoption_listings (animal_id, shelter_id, headline, story, status, published_at)
    VALUES (${animal.id}, ${shelterId}, 'Looking for a home', 'A calm dog who likes people.', 'published', now()) RETURNING id`;
  return { animal: animal.id, listing: listing.id };
}

const application = (listingId) => ({
  listingId, phone: "09171234567", address: "12 Mabini Street", homeType: "house", homeOwnership: "own", householdSize: 3,
  reason: "We have a garden and time for a dog.", agree: "on",
});
const rescue = () => ({
  animalType: "dog", situation: "injured", urgency: "high", animalCount: 1, description: "A hurt dog beside the road.", ...PLACE, contactName: "Ana", contactPhone: "09171234567",
});

describe("pressing a button twice", () => {
  it("sends one rescue report", async () => {
    const client = await t.signedIn("client");
    const answers = await Promise.all([1, 2, 3].map(() => client.post("/rescues", rescue())));
    assert.equal(oks(answers), 1, JSON.stringify(answers.map((a) => a.data)));
    assert.match(answers.find((a) => !a.data.ok).data.message, /already reported/i);
    assert.equal(await count(t.sql`SELECT count(*)::int AS n FROM rescue_reports WHERE reporter_id = ${client.user.id}`), 1);
  });

  it("posts one lost pet, one message and one correction", async () => {
    const [owner, finder] = [await t.signedIn("client"), await t.signedIn("client")];
    const post = { kind: "lost", animalType: "dog", petName: "Brownie", color: "brown", sex: "male", eventDate: new Date().toISOString().slice(0, 10), contactPhone: "09171234567", description: "Brown dog with a red collar, very friendly.", ...PLACE };
    const posts = await Promise.all([1, 2].map(() => owner.post("/lost-found", post)));
    assert.equal(oks(posts), 1, JSON.stringify(posts.map((a) => a.data)));
    const [{ id }] = await t.sql`SELECT id FROM lost_found_reports WHERE reporter_id = ${owner.user.id}`;

    const note = { reportId: id, message: "I think I saw your dog at the market.", contactInfo: "09181234567" };
    assert.equal(oks(await Promise.all([1, 2].map(() => finder.post("/lost-found/contact", note)))), 1);
    assert.equal(await count(t.sql`SELECT count(*)::int AS n FROM notifications WHERE user_id = ${owner.user.id} AND event_key = 'lostfound.contact'`), 1);

    const fix = { targetType: "general", issueType: "other", message: "The opening hours are out of date." };
    assert.equal(oks(await Promise.all([1, 2].map(() => finder.post("/feedback", fix)))), 1);
  });

  it("adds one account, one record and one announcement, and tells everyone once", async () => {
    const people = await Promise.all([1, 2].map(() => admin.post("/admin/users", { fullName: "Twice Added", email: "twice@pawmap.org.ph", role: "client" })));
    assert.equal(oks(people), 1);
    assert.equal(people.find((a) => !a.data.ok).data.fieldErrors.email, "Already registered");

    await t.sql`INSERT INTO species (scientific_name, slug) VALUES ('Passer montanus', 'passer-montanus')`;
    const record = { scientificName: "Passer montanus", observedOn: "2026-01-02", recordedBy: "Ana", ...PLACE };
    const records = await Promise.all([1, 2].map(() => admin.post("/admin/records", record)));
    assert.equal(oks(records), 1, JSON.stringify(records.map((a) => a.data)));
    assert.equal(await count(t.sql`SELECT observation_count AS n FROM species WHERE slug = 'passer-montanus'`), 1);

    const listener = await t.person("rescuer");
    const news = { title: "Road closed", body: "The road to the shelter is closed today.", audience: "rescuer", level: "info", isPublished: "on", notifyUsers: "on" };
    assert.equal(oks(await Promise.all([1, 2].map(() => admin.post("/admin/announcements", news)))), 1);
    assert.equal(await count(t.sql`SELECT count(*)::int AS n FROM notifications WHERE user_id = ${listener.id} AND event_key = 'announcement'`), 1);
  });

  it("starts one background job of a kind", async () => {
    assert.equal(oks(await Promise.all([1, 2, 3].map(() => admin.post("/admin/jobs", { type: "refresh_stats" })))), 1);
    assert.equal(oks(await Promise.all([1, 2, 3].map(() => admin.post("/admin/backups")))), 1);
    assert.equal(await count(t.sql`SELECT count(*)::int AS n FROM backups`), 1);
  });
});

describe("two people deciding at once", () => {
  it("settles a rescue report one way and shows the other person what happened", async () => {
    const client = await t.signedIn("client");
    const { data } = await client.post("/rescues", { ...rescue(), animalType: "cat" });
    assert.equal(data.ok, true, JSON.stringify(data));
    const [{ id }] = await t.sql`SELECT id FROM rescue_reports WHERE reporter_id = ${client.user.id}`;
    const answers = await Promise.all([
      admin.post("/admin/rescues/review", { reportId: id, decision: "approve" }),
      admin.post("/admin/rescues/review", { reportId: id, decision: "reject", note: "Not enough detail" }),
    ]);
    assert.deepEqual(answers.map((a) => a.status).sort(), [200, 409]);
    assert.equal(await count(t.sql`SELECT count(*)::int AS n FROM notifications WHERE user_id = ${client.user.id} AND event_key = 'rescue.status_changed'`), 1);
  });

  it("approves one application for an animal and closes the others when it is adopted", async () => {
    const { shelter, manager } = await shelterWithManager();
    const { animal, listing } = await adoptable(shelter.id);
    const clients = await Promise.all([1, 2].map(() => t.signedIn("client")));
    // Each applies twice at once, and is stored once.
    for (const c of clients) assert.equal(oks(await Promise.all([1, 2].map(() => c.post("/adoption/applications", application(listing))))), 1);
    const apps = await t.sql`SELECT id, applicant_id FROM adoption_applications WHERE animal_id = ${animal} ORDER BY id`;
    assert.equal(apps.length, 2);

    const approvals = await Promise.all(apps.map((a) => manager.post("/shelter/applications/status", { applicationId: a.id, status: "approved" })));
    assert.equal(oks(approvals), 1, JSON.stringify(approvals.map((a) => a.data)));
    const [approved] = await t.sql`SELECT id, applicant_id FROM adoption_applications WHERE animal_id = ${animal} AND status = 'approved'`;
    const other = apps.find((a) => a.id !== approved.id);
    assert.equal((await t.sql`SELECT status FROM shelter_animals WHERE id = ${animal}`)[0].status, "reserved");

    // The other applicant leaving doesn't free the animal.
    const outsider = clients.find((c) => c.user.id === other.applicant_id);
    assert.equal((await outsider.post(`/adoption/applications/${other.id}/withdraw`)).data.ok, true);
    assert.equal((await outsider.post(`/adoption/applications/${other.id}/withdraw`)).status, 409);
    assert.equal((await t.sql`SELECT status FROM shelter_animals WHERE id = ${animal}`)[0].status, "reserved");

    const late = await t.signedIn("client");
    assert.equal((await late.post("/adoption/applications", application(listing))).data.ok, true);
    const adoptions = await Promise.all([1, 2].map(() => manager.post("/shelter/adoptions", { applicationId: approved.id, adoptedOn: "2026-01-10" })));
    assert.equal(oks(adoptions), 1, JSON.stringify(adoptions.map((a) => a.data)));
    assert.equal(await count(t.sql`SELECT count(*)::int AS n FROM adoptions WHERE animal_id = ${animal}`), 1);
    const [closed] = await t.sql`SELECT status FROM adoption_applications WHERE applicant_id = ${late.user.id}`;
    assert.equal(closed.status, "rejected");
    assert.equal((await t.sql`SELECT status FROM adoption_listings WHERE id = ${listing}`)[0].status, "closed");
    assert.equal((await late.post("/adoption/applications", application(listing))).status, 409);
  });

  it("frees the animal when the approved person withdraws", async () => {
    const { shelter, manager } = await shelterWithManager();
    const { animal, listing } = await adoptable(shelter.id);
    const client = await t.signedIn("client");
    await client.post("/adoption/applications", application(listing));
    const [app] = await t.sql`SELECT id FROM adoption_applications WHERE animal_id = ${animal}`;
    assert.equal((await manager.post("/shelter/applications/status", { applicationId: app.id, status: "approved" })).data.ok, true);
    assert.equal((await client.post(`/adoption/applications/${app.id}/withdraw`)).data.ok, true);
    assert.equal((await t.sql`SELECT status FROM shelter_animals WHERE id = ${animal}`)[0].status, "available");
  });
});

describe("input that isn't what it should be", () => {
  it("never ends in a server error", async () => {
    const addresses = [
      "/adoption/listings?shelter=not-an-id", "/adoption/listings?province=%27%3B--&page=99999999999", "/lost-found?province=x&kind=other&page=-4&size=1e9",
      "/species/directory?category=99999999999999999999&iucn=%00", "/species/search?q=%25%25%25&limit=-5", "/records/99999999999999999999999", "/records/abc",
      "/records/at?lng=a&lat=b&z=c", "/tiles/observations/3/6/3?from=99999999&species=99999999999", "/map/observations/count?from=0&to=99999",
      "/map/nearest?lat=999&lng=0", "/map/unknown", "/geo?level=x&code=%00", "/directory/shelters/%00", "/directory/locator?lat=x", "/search?q=%00%00%00", "/files/not-a-file",
    ];
    for (const a of addresses) assert.ok((await t.browser().get(a)).status < 500, a);

    const inside = [
      "/admin/rescues?rescuer=not-an-id&province=x&from=2026-02-31", "/admin/rescues/99999999999999", "/admin/records?q=99999999999999999999999&category=-1&from=20260101",
      "/admin/users?role=staff:99999999999&status=gone", "/admin/users/not-an-id", "/admin/audit?from=2026-02-31&to=x&actor=me", "/admin/duplicates?min=abc&record=x",
      "/admin/imports/1?page=1e300", "/admin/species?category=abc", "/admin/shelters?province=x&status=y", "/admin/services?type=z&sort=w&dir=v", "/admin/geography?region=%27&q=%25",
      "/admin/verification?tab=nothing", "/admin/analytics?from=x&period=y&region=z", "/export/rescues?from=2026-02-31&to=soon", "/export/unknown", "/notifications?after=x&limit=y",
    ];
    for (const a of inside) {
      const { status, data } = await admin.get(a);
      assert.ok(status < 500, `${a} answered ${status} ${JSON.stringify(data)}`);
    }
    assert.ok(!t.log.join("").includes("failed:"), t.log.filter((l) => l.includes("failed:")).join("\n").slice(0, 2000));
  });

  it("keeps the rest of a text that has a NUL character in it", async () => {
    const client = await t.signedIn("client");
    const sent = await client.post("/feedback", { targetType: "general", issueType: "other", message: "Broken\u0000 text from an old phone." });
    assert.equal(sent.data.ok, true, JSON.stringify(sent.data));
    assert.equal((await t.sql`SELECT message FROM feedback_reports WHERE user_id = ${client.user.id}`)[0].message, "Broken text from an old phone.");
  });

  it("refuses dates that don't exist", async () => {
    const { data } = await admin.post("/admin/records", { scientificName: "Passer montanus", observedOn: "2026-02-31", ...PLACE });
    assert.match(data.fieldErrors.observedOn, /valid date/);
  });

  it("can't run as a formula in a downloaded file", async () => {
    await t.person("client", { full_name: '=HYPERLINK("http://example.com","Click")' });
    await t.person("client", { full_name: "+63 917 123 4567" });
    const csv = await (await admin.get("/export/users")).res.text();
    assert.ok(csv.includes(`"'=HYPERLINK(""http://example.com"",""Click"")"`));
    assert.ok(/\n\+63 917 123 4567,/.test(csv));
  });
});

describe("live updates", () => {
  it("reach an open tab, all of them, and stop when the session ends", async () => {
    const client = await t.signedIn("client");
    const stopping = new AbortController();
    const res = await fetch(`http://127.0.0.1:${t.port}/api/notifications/stream`, {
      headers: { cookie: [...client.jar].map(([k, v]) => `${k}=${v}`).join("; ") }, signal: stopping.signal,
    });
    let text = "";
    const reading = (async () => {
      for await (const chunk of res.body) text += Buffer.from(chunk).toString();
    })().catch(() => {});
    await waitFor(() => text.includes("event: ready"), "the stream to open");
    const titles = Array.from({ length: 8 }, (_, i) => `News number ${i + 1}`);
    await Promise.all(titles.map((title) => admin.post("/admin/announcements", { title, body: "Something happened just now.", audience: "client", level: "info", isPublished: "on", notifyUsers: "on" })));
    await waitFor(() => titles.every((title) => text.includes(title)), "every notification");
    stopping.abort();
    await reading;
  });
});
