import { z } from "zod";
import { conflict, fail, parseInput, refuse, unexpected, type ActionResult } from "@pawmap/shared/action";
import { audit } from "@/lib/audit";
import { requirePermission, requireUser, type SessionUser } from "@/lib/auth";
import { ANNOUNCEMENT_AUDIENCE_LABELS, ANNOUNCEMENT_LEVEL_LABELS } from "@pawmap/shared/constants";
import { sql, takeTurns } from "@/config/database";
import { invalidateNotificationEvents, notify } from "@/lib/notify";
import { checkbox, enumOf, optionalText, requiredText } from "@pawmap/shared/validation";
import { dateTime } from "./notifications.validation";

export async function saveAnnouncement(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requirePermission("notifications.create");
  const parsed = parseInput(
    z.object({
      id: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().positive().optional()),
      title: requiredText("Title", 120, 3),
      body: requiredText("Message", 600, 10),
      audience: enumOf(ANNOUNCEMENT_AUDIENCE_LABELS, "an audience"),
      level: enumOf(ANNOUNCEMENT_LEVEL_LABELS, "a level"),
      startsAt: dateTime,
      endsAt: dateTime,
      isPublished: checkbox,
      notifyUsers: checkbox,
    }),
    input,
  );
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  // datetime-local values are Manila wall-clock times.
  const toTs = (v?: string) => (v ? new Date(`${v}${v.length === 16 ? ":00" : ""}+08:00`) : null);
  const starts = toTs(d.startsAt) ?? new Date();
  const ends = toTs(d.endsAt);
  if (ends && ends <= starts) return fail("The end time must be after the start time.", { endsAt: "Must be after the start" });
  try {
    const { id, sent } = await sql.begin(async (tx) => {
      let id = d.id;
      if (id) {
        const updated = await tx`
          UPDATE announcements SET title = ${d.title}, body = ${d.body}, audience = ${d.audience}, level = ${d.level},
                 starts_at = ${starts}, ends_at = ${ends}, is_published = ${d.isPublished}
           WHERE id = ${id}`;
        if (!updated.count) throw refuse("This announcement was deleted.");
      } else {
        // Pressing the button twice must not tell everyone twice.
        await takeTurns(tx, "announcements");
        const [again] = await tx`
          SELECT 1 FROM announcements WHERE title = ${d.title} AND body = ${d.body} AND audience = ${d.audience} AND created_at > now() - interval '2 minutes'`;
        if (again) throw conflict("This announcement was already added.");
        const [row] = await tx<{ id: number }[]>`
          INSERT INTO announcements (title, body, audience, level, starts_at, ends_at, is_published, created_by)
          VALUES (${d.title}, ${d.body}, ${d.audience}, ${d.level}, ${starts}, ${ends}, ${d.isPublished}, ${user.id})
          RETURNING id`;
        id = row.id;
      }
      let sent = 0;
      if (d.notifyUsers && d.isPublished) {
        const users = await tx<{ id: string }[]>`
          SELECT id FROM users WHERE status = 'active' AND (${d.audience} = 'everyone' OR role = ANY(${d.audience === "admin" ? ["admin", "staff"] : [d.audience]}))`;
        sent = await notify("announcement", users.map((u) => u.id), { title: d.title, body: d.body }, undefined, tx);
      }
      return { id, sent };
    });
    await audit({ actor: user, action: d.id ? "announcement.updated" : "announcement.created", entityType: "announcement", entityId: id, summary: `${d.id ? "Updated" : "Published"} announcement "${d.title}"${sent ? ` and notified ${sent} users` : ""}` });
    return { ok: true, message: sent ? `Announcement saved and sent to ${sent.toLocaleString()} people.` : "Announcement saved." };
  } catch (err) {
    return unexpected(err, "saveAnnouncement");
  }
}

export async function deleteAnnouncement(id: number): Promise<ActionResult> {
  const user = await requirePermission("notifications.delete");
  const [row] = await sql<{ title: string }[]>`DELETE FROM announcements WHERE id = ${id} RETURNING title`;
  if (!row) return fail("Announcement not found.");
  await audit({ actor: user, action: "announcement.deleted", entityType: "announcement", entityId: id, summary: `Deleted announcement "${row.title}"` });
  return { ok: true, message: "Announcement deleted." };
}

export async function updateNotificationEvent(input: Record<string, unknown>): Promise<ActionResult> {
  const user = await requirePermission("notifications.manage");
  const parsed = parseInput(
    z.object({
      key: z.string().min(1),
      enabled: checkbox,
      titleTemplate: requiredText("Title", 160, 3),
      bodyTemplate: optionalText(500),
    }),
    input,
  );
  if (!parsed.success) return parsed.result;
  const d = parsed.data;
  const [row] = await sql<{ name: string }[]>`
    UPDATE notification_events SET enabled = ${d.enabled}, title_template = ${d.titleTemplate}, body_template = ${d.bodyTemplate ?? ""},
           updated_by = ${user.id}, updated_at = now()
     WHERE key = ${d.key} RETURNING name`;
  if (!row) return fail("Notification type not found.");
  invalidateNotificationEvents();
  await audit({ actor: user, action: "notifications.event_updated", entityType: "notification_event", entityId: d.key, summary: `${d.enabled ? "Updated" : "Turned off"} the "${row.name}" notification` });
  return { ok: true, message: `"${row.name}" saved.` };
}

export async function toggleNotificationEvent(key: string, enabled: boolean): Promise<ActionResult> {
  const user = await requirePermission("notifications.manage");
  const [row] = await sql<{ name: string }[]>`
    UPDATE notification_events SET enabled = ${enabled}, updated_by = ${user.id}, updated_at = now() WHERE key = ${key} RETURNING name`;
  if (!row) return fail("Notification type not found.");
  invalidateNotificationEvents();
  await audit({ actor: user, action: "notifications.event_toggled", entityType: "notification_event", entityId: key, summary: `Turned ${enabled ? "on" : "off"} the "${row.name}" notification` });
  return { ok: true, message: `"${row.name}" turned ${enabled ? "on" : "off"}.` };
}

export async function sendTestNotification(key: string): Promise<ActionResult> {
  const user = await requirePermission("notifications.manage");
  const sample = { ref: "RR-26-00000", animal: "Dog", place: "Quezon City", urgency: "High", status: "in progress", note: "This is a test.", rescuer: user.fullName, kind: "lost", sender: user.fullName, message: "Test message", applicant: user.fullName, shelter: "Sample Shelter", response: "Test response", outcome: "finished", file: "sample.csv", inserted: "100", errors: "0", role: "Administrator", title: "Test announcement", body: "This is how it looks." };
  invalidateNotificationEvents();
  const n = await notify(key, [user.id], sample, "/admin/notifications");
  return n ? { ok: true, message: "Test sent to your notifications." } : fail("This notification is turned off, so nothing was sent.");
}

/** Hides an announcement for the signed-in user. */
export async function dismissAnnouncement(id: number): Promise<ActionResult> {
  const user = await requireUser();
  await sql`
    INSERT INTO announcement_dismissals (announcement_id, user_id) VALUES (${id}, ${user.id})
    ON CONFLICT DO NOTHING`;
  return { ok: true };
}

// --- The signed-in user's notifications (bell menu and live stream) -------------

export async function unreadCount(userId: string) {
  const [{ unread }] = await sql<{ unread: number }[]>`
    SELECT count(*)::int AS unread FROM notifications WHERE user_id = ${userId} AND read_at IS NULL`;
  return unread;
}

/** Latest notifications for the bell menu. */
export async function recent(userId: string, limit: number, after: number) {
  const items = await sql`
    SELECT id::int, event_key, title, body, link, read_at, created_at
      FROM notifications
     WHERE user_id = ${userId} AND id > ${after}
     ORDER BY id DESC
     LIMIT ${limit}`;
  return { unread: await unreadCount(userId), items };
}

/** Marks some (or all) of the user's notifications as read; returns the new unread count. */
export async function markRead(userId: string, ids: number[] | null) {
  if (ids === null) {
    await sql`UPDATE notifications SET read_at = now() WHERE user_id = ${userId} AND read_at IS NULL`;
  } else if (ids.length) {
    await sql`UPDATE notifications SET read_at = now() WHERE user_id = ${userId} AND id = ANY(${ids}::bigint[]) AND read_at IS NULL`;
  }
  return unreadCount(userId);
}

export async function lastNotificationId(userId: string) {
  const [{ last }] = await sql<{ last: number }[]>`
    SELECT coalesce(max(id), 0)::int AS last FROM notifications WHERE user_id = ${userId}`;
  return last;
}

/**
 * The user's notifications after `lastId`, and also those saved in the last 10 minutes. Notifications
 * saved at the same moment can become visible out of order: one with a lower number can commit after a
 * higher one was already sent, so a number alone would skip it. The live stream drops the ones it sent.
 */
export async function newOrRecent(userId: string, lastId: number) {
  return sql<{ id: number; title: string; body: string | null; link: string | null; created_at: Date }[]>`
    SELECT id::int, title, body, link, created_at FROM notifications
     WHERE user_id = ${userId} AND (id > ${lastId} OR created_at > now() - interval '10 minutes')
     ORDER BY id`;
}

/** Active announcements for the viewer's role, minus ones they dismissed. */
export async function activeAnnouncements(user: SessionUser | null) {
  const audiences = user ? ["everyone", user.role === "staff" ? "admin" : user.role] : ["everyone"];
  return sql<{ id: number; title: string; body: string; level: "info" | "warning" | "critical" }[]>`
    SELECT a.id, a.title, a.body, a.level
      FROM announcements a
     WHERE a.is_published
       AND a.audience = ANY(${audiences})
       AND a.starts_at <= now()
       AND (a.ends_at IS NULL OR a.ends_at > now())
       AND NOT EXISTS (
         SELECT 1 FROM announcement_dismissals d
          WHERE d.announcement_id = a.id AND d.user_id = ${user?.id ?? null}::uuid)
     ORDER BY CASE a.level WHEN 'critical' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END, a.starts_at DESC
     LIMIT 2`;
}

/** One page of the user's full notification list, newest first. */
export async function inbox(userId: string, page: number) {
  const size = 30;
  const [rows, [{ total, unread }]] = await Promise.all([
    sql<{ id: number; title: string; body: string | null; link: string | null; read_at: Date | null; created_at: Date }[]>`
      SELECT id::int, title, body, link, read_at, created_at FROM notifications
       WHERE user_id = ${userId} ORDER BY created_at DESC LIMIT ${size} OFFSET ${(page - 1) * size}`,
    sql<{ total: number; unread: number }[]>`
      SELECT count(*)::int AS total, count(*) FILTER (WHERE read_at IS NULL)::int AS unread
        FROM notifications WHERE user_id = ${userId}`,
  ]);
  return { rows, total, unread, pages: Math.max(1, Math.ceil(total / size)) };
}

/** Data for /admin/notifications. */
export async function adminOverview() {
  type AnnouncementValues = { id: number; title: string; body: string; audience: string; level: string; starts_at: Date; ends_at: Date | null; is_published: boolean };
  const [announcements, events, [stats]] = await Promise.all([
    sql<(AnnouncementValues & { created_at: Date; author: string | null; live: boolean; dismissed: number })[]>`
      SELECT a.id, a.title, a.body, a.audience, a.level, a.starts_at, a.ends_at, a.is_published, a.created_at, u.full_name AS author,
             (a.is_published AND a.starts_at <= now() AND (a.ends_at IS NULL OR a.ends_at > now())) AS live,
             (SELECT count(*)::int FROM announcement_dismissals d WHERE d.announcement_id = a.id) AS dismissed
        FROM announcements a LEFT JOIN users u ON u.id = a.created_by ORDER BY a.starts_at DESC`,
    sql<{ key: string; name: string; description: string | null; audience: string; enabled: boolean; title_template: string; body_template: string; sent_30d: number }[]>`
      SELECT e.key, e.name, e.description, e.audience, e.enabled, e.title_template, e.body_template,
             (SELECT count(*)::int FROM notifications n WHERE n.event_key = e.key AND n.created_at > now() - interval '30 days') AS sent_30d
        FROM notification_events e ORDER BY e.key`,
    sql<{ sent: number; unread: number }[]>`
      SELECT count(*)::int AS sent, count(*) FILTER (WHERE read_at IS NULL)::int AS unread FROM notifications WHERE created_at > now() - interval '30 days'`,
  ]);
  return { announcements, events, stats };
}
