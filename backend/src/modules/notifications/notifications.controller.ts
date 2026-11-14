import type { Request, Response } from "express";
import { getCurrentUser, requireUser } from "@/lib/auth";
import { subscribeToNotifications } from "@/lib/realtime";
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
    res.json(await service.inbox(user.id, Math.max(1, Number(req.query.page) || 1)));
  },

  /** GET /notifications?limit=&after= (bell menu) */
  async list(req: Request, res: Response) {
    const user = await requireUser();
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 8));
    const after = Number(req.query.after) || 0;
    res.set("Cache-Control", "no-store").json(await service.recent(user.id, limit, after));
  },

  /** POST /notifications { ids } or { all: true } */
  async markRead(req: Request, res: Response) {
    const user = await requireUser();
    const { ids, all } = parseBody(markReadBody, req);
    res.json({ ok: true, unread: await service.markRead(user.id, all ? null : (ids ?? [])) });
  },

  /** GET /notifications/stream — Server-Sent Events: new notifications as they happen. */
  async stream(req: Request, res: Response) {
    const user = await requireUser();
    let lastId = await service.lastNotificationId(user.id);
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    const send = (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    send("ready", { lastId });

    let busy = false;
    const unsubscribe = await subscribeToNotifications(user.id, async () => {
      if (busy) return;
      busy = true;
      try {
        const rows = await service.newerThan(user.id, lastId);
        if (rows.length) {
          lastId = rows[rows.length - 1].id;
          send("notification", { items: rows, unread: await service.unreadCount(user.id) });
        }
      } finally {
        busy = false;
      }
    });
    const ping = setInterval(() => res.write(": ping\n\n"), 25_000);
    req.on("close", () => {
      clearInterval(ping);
      unsubscribe();
    });
  },
  adminOverview: query(async () => service.adminOverview()),
};
