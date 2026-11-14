import { getCurrentUser } from "@/services/auth";
import { api } from "@/services/api-client";
import { AnnouncementItem } from "./announcement-item";

type Announcement = { id: number; title: string; body: string; level: "info" | "warning" | "critical" };

/** Active announcements for the viewer's role, minus ones they dismissed. */
export async function AnnouncementBar({ scope }: { scope: "site" | "dashboard" }) {
  const [user, rows] = await Promise.all([getCurrentUser(), api<Announcement[]>("/api/announcements/active")]);
  if (!rows.length) return null;
  return (
    <div className={scope === "site" ? "no-print" : "no-print mb-5 space-y-2"}>
      {rows.map((a) => (
        <AnnouncementItem key={a.id} id={a.id} title={a.title} body={a.body} level={a.level} signedIn={Boolean(user)} variant={scope} />
      ))}
    </div>
  );
}
