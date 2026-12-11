"use server";

import type { CodeChallenge } from "@pawmap/shared/types";
import { act } from "@/services/actions";

export async function updateProfile(fd: FormData) {
  return act("PATCH", "/api/account/profile", fd);
}
export async function changePassword(fd: FormData) {
  return act("POST", "/api/account/password", fd);
}
export async function changeEmail(fd: FormData) {
  return act<{ challenge: CodeChallenge | null }>("POST", "/api/account/email", fd);
}
export async function confirmEmail(fd: FormData) {
  return act("POST", "/api/account/email/confirm", fd);
}
export async function startTwoFactor() {
  return act<CodeChallenge>("POST", "/api/account/two-factor");
}
export async function confirmTwoFactor(fd: FormData) {
  return act("POST", "/api/account/two-factor/confirm", fd);
}
export async function turnOffTwoFactor(fd: FormData) {
  return act("DELETE", "/api/account/two-factor", fd);
}
export async function resendEmailCode() {
  return act<{ resendIn: number }>("POST", "/api/account/code/resend", { purpose: "email_change" });
}
export async function resendTwoFactorCode() {
  return act<{ resendIn: number }>("POST", "/api/account/code/resend", { purpose: "two_factor" });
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
