import type { Request, Response } from "express";
import { getCurrentUser, requireUser } from "@/lib/auth";
import { sessionIsActive } from "@/lib/auth/session";
import { subscribeToNotifications } from "@/lib/realtime";
import { eventStream } from "@/utils/event-stream";
import { action, body, intParam, parseBody, query } from "@/utils/handlers";
import * as service from "./notifications.service";
import { markReadBody, toggleEventBody } from "./notifications.validation";

export const notificationsController = {
  saveAnnouncement: action((req) => service.saveAnnouncement(body(req))),
  deleteAnnouncement: action((req) => service.deleteAnnouncement(intParam(req))),
  dismissAnnouncement: action((req) => service.dismissAnnouncement(intParam(req))),
  updateEvent: action((req) => service.updateNotificationEvent(body(req))),
  toggleEvent: action((req) => service.toggleNotificationEvent(String(req.params.key), parseBody(toggleEventBody, req).enabled)),
  testEvent: action((req) => service.sendTestNotification(String(req.params.key))),

  /** GET /announcements/active — banners for the viewer. */
  async active(_req: Request, res: Response) {
    res.set("Cache-Control", "no-store").json(await service.activeAnnouncements(await getCurrentUser()));
  },

  /** GET /notifications/inbox?page= — the full list page. */
  async inbox(req: Request, res: Response) {
    const user = await requireUser();
    res.json(await service.inbox(user.id, Math.min(100_000, Math.max(1, Math.trunc(Number(req.query.page)) || 1))));
  },

  /** GET /notifications?limit=&after= (bell menu) */
  async list(req: Request, res: Response) {
    const user = await requireUser();
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 8));
    const after = Math.max(0, Math.trunc(Number(req.query.after)) || 0);
    res.set("Cache-Control", "no-store").json(await service.recent(user.id, limit, after));
  },

  /** POST /notifications { ids } or { all: true } */
  async markRead(req: Request, res: Response) {
    const user = await requireUser();
    const { ids, all } = parseBody(markReadBody, req);
    res.json({ ok: true, unread: await service.markRead(user.id, all ? null : (ids ?? [])) });
  },

  /** GET /notifications/stream — Server-Sent Events: new notifications as they happen. */
  async stream(_req: Request, res: Response) {
    const user = await requireUser();
    let lastId = await service.lastNotificationId(user.id);
    // Each check also gets the recent notifications, which may have committed late (see newOrRecent),
    // and skips those already sent. What the tab had when it connected counts as sent.
    let sent = new Set((await service.newOrRecent(user.id, lastId)).filter((row) => row.id <= lastId).map((row) => row.id));
    await eventStream(
      res,
      async (send) => {
        let checking = false;
        let again = false;
        const check = async () => {
          // One check at a time; news that arrives during one is picked up by the next.
          again = true;
          if (checking) return;
          checking = true;
          try {
            while (again) {
              again = false;
              const rows = await service.newOrRecent(user.id, lastId);
              const fresh = rows.filter((row) => !sent.has(row.id));
              // Only what a later check can return again needs remembering.
              sent = new Set(rows.map((row) => row.id));
              if (!fresh.length) continue;
              lastId = Math.max(lastId, fresh[fresh.length - 1].id);
              send("notification", { items: fresh, unread: await service.unreadCount(user.id) });
            }
          } catch (err) {
            console.error("[notifications] live update failed:", err);
          } finally {
            checking = false;
          }
        };
        const stop = await subscribeToNotifications(user.id, check);
        // Ready only once the server is listening; then one check for anything saved while it started.
        send("ready", { lastId });
        void check();
        return stop;
      },
      sessionIsActive,
    );
  },
  adminOverview: query(async () => service.adminOverview()),
};
