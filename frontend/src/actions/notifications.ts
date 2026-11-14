"use server";

import { act } from "@/services/actions";

export async function saveAnnouncement(fd: FormData) {
  return act("POST", "/api/admin/announcements", fd);
}
export async function deleteAnnouncement(id: number) {
  return act("DELETE", `/api/admin/announcements/${id}`);
}
export async function updateNotificationEvent(fd: FormData) {
  return act("POST", "/api/admin/notification-events", fd);
}
export async function toggleNotificationEvent(key: string, enabled: boolean) {
  return act("POST", `/api/admin/notification-events/${encodeURIComponent(key)}/toggle`, { enabled });
}
export async function sendTestNotification(key: string) {
  return act("POST", `/api/admin/notification-events/${encodeURIComponent(key)}/test`);
}

export async function dismissAnnouncement(id: number) {
  return act("POST", `/api/announcements/${id}/dismiss`);
}
