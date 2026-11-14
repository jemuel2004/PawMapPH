"use server";

import { act } from "@/services/actions";

export async function submitFeedback(fd: FormData) {
  return act("POST", "/api/feedback", fd);
}
export async function respondToFeedback(fd: FormData) {
  return act("POST", "/api/admin/feedback/respond", fd);
}
