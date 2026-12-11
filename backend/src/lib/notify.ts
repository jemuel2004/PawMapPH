import type { Permission } from "@pawmap/shared/permissions";
import { sql, type Db } from "@/config/database";
import { queueNotificationEmails } from "@/lib/email/outbox";

type EventRow = { key: string; enabled: boolean; title_template: string; body_template: string };

let cache: { at: number; events: Map<string, EventRow> } | null = null;

async function getEvent(key: string, db: Db) {
  if (!cache || Date.now() - cache.at > 30_000) {
    const rows = await db<EventRow[]>`SELECT key, enabled, title_template, body_template FROM notification_events`;
    cache = { at: Date.now(), events: new Map(rows.map((r) => [r.key, r])) };
  }
  return cache.events.get(key);
}

export function invalidateNotificationEvents() {
  cache = null;
}

export function renderTemplate(template: string, vars: Record<string, string | number | null | undefined>) {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => {
    const v = vars[k];
    return v === null || v === undefined ? "" : String(v);
  });
}

/** People per NOTIFY: PostgreSQL refuses payloads over 8,000 bytes, and an id takes 39. */
const NOTIFY_BATCH = 150;

/** Tells open browser tabs of these users to reload their notifications. */
export async function wakeTabs(users: string[], db: Db = sql) {
  for (let i = 0; i < users.length; i += NOTIFY_BATCH) {
    await db`SELECT pg_notify('pawmap_notifications', ${JSON.stringify({ users: users.slice(i, i + NOTIFY_BATCH) })})`;
  }
}

/**
 * Sends an in-app notification for a configured event to the given users.
 * Respects the admin's on/off switch and templates in notification_events.
 * A Postgres NOTIFY lets open browser tabs update in real time, and people who
 * asked for email updates on their profile get the same text by email.
 */
export async function notify(
  eventKey: string,
  recipients: (string | null | undefined)[],
  vars: Record<string, string | number | null | undefined>,
  link?: string,
  db: Db = sql,
) {
  const users = [...new Set(recipients.filter((r): r is string => Boolean(r)))];
  if (users.length === 0) return 0;
  const event = await getEvent(eventKey, db);
  if (!event || !event.enabled) return 0;
  const title = renderTemplate(event.title_template, vars);
  const body = renderTemplate(event.body_template, vars);
  await db`
    INSERT INTO notifications (user_id, event_key, title, body, link)
    SELECT u, ${eventKey}, ${title}, ${body}, ${link ?? null} FROM unnest(${users}::uuid[]) AS u`;
  await wakeTabs(users, db);
  await queueNotificationEmails(users, { title, body, link: link ?? null }, db);
  return users.length;
}

/** Administrators, and the staff whose role includes this permission. */
export async function teamIds(permission: Permission, db: Db = sql) {
  const rows = await db<{ id: string }[]>`
    SELECT u.id FROM users u LEFT JOIN user_access access ON access.user_id = u.id
     WHERE u.status = 'active' AND (u.role = 'admin' OR (u.role = 'staff' AND ${permission} = ANY(access.permissions)))`;
  return rows.map((r) => r.id);
}

/** People who manage this shelter, limited to those whose role includes the permission when one is given. */
export async function shelterManagerIds(shelterId: string, permission: Permission | null = null, db: Db = sql) {
  const rows = await db<{ id: string }[]>`
    SELECT u.id FROM users u JOIN user_access access ON access.user_id = u.id
     WHERE u.role = 'shelter_manager' AND u.status = 'active' AND u.shelter_id = ${shelterId}
       AND (${permission}::text IS NULL OR ${permission} = ANY(access.permissions))`;
  return rows.map((r) => r.id);
}
