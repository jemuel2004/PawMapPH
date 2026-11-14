"use server";

import { act } from "@/services/actions";

export async function createLostFoundReport(fd: FormData) {
  return act<{ id: number; ref: string }>("POST", "/api/lost-found", fd);
}
export async function closeLostFoundReport(id: number, outcome: "reunited" | "closed") {
  return act("POST", `/api/lost-found/${id}/close`, { outcome });
}
export async function sendLostFoundContact(fd: FormData) {
  return act("POST", "/api/lost-found/contact", fd);
}
export async function moderateLostFound(fd: FormData) {
  return act("POST", "/api/admin/lost-found/moderate", fd);
}
