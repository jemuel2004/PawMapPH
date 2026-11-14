"use server";

import { act } from "@/services/actions";

export async function updateProfile(fd: FormData) {
  return act("PATCH", "/api/account/profile", fd);
}
export async function changePassword(fd: FormData) {
  return act("POST", "/api/account/password", fd);
}
export async function signOutOtherDevices() {
  return act("POST", "/api/account/sessions/sign-out-others");
}
export async function markAllNotificationsRead() {
  return act("POST", "/api/notifications/read-all");
}
export async function deleteReadNotifications() {
  return act("DELETE", "/api/notifications/read");
}
