"use server";

import { act } from "@/services/actions";

export async function submitApplication(fd: FormData) {
  return act("POST", "/api/adoption/applications", fd);
}
export async function adminSetListingStatus(id: number, status: "published" | "paused" | "closed", reason: string) {
  return act("POST", `/api/admin/adoption/listings/${id}/status`, { status, reason });
}
export async function withdrawApplication(id: number) {
  return act("POST", `/api/adoption/applications/${id}/withdraw`);
}
