import { sql, type Db } from "@/config/database";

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

/**
 * Sends an in-app notification for a configured event to the given users.
 * Respects the admin's on/off switch and templates in notification_events.
 * A Postgres NOTIFY lets open browser tabs update in real time.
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
  await db`SELECT pg_notify('pawmap_notifications', ${JSON.stringify({ users })})`;
  return users.length;
}

export async function adminIds(db: Db = sql) {
  const rows = await db<{ id: string }[]>`SELECT id FROM users WHERE role = 'admin' AND status = 'active'`;
  return rows.map((r) => r.id);
}

export async function shelterManagerIds(shelterId: string, db: Db = sql) {
  const rows = await db<{ id: string }[]>`
    SELECT id FROM users WHERE role = 'shelter_manager' AND status = 'active' AND shelter_id = ${shelterId}`;
  return rows.map((r) => r.id);
}
