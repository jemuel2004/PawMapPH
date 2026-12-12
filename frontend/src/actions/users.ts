"use server";

import type { UserStatus } from "@pawmap/shared/constants";
import { act } from "@/services/actions";

export async function createUser(fd: FormData) {
  return act<{ password: string; id: string }>("POST", "/api/admin/users", fd);
}
export async function updateUserDetails(fd: FormData) {
  return act("PUT", "/api/admin/users", fd);
}
/** `role` is written as `roleValue` does, e.g. "client" or "staff:4". */
export async function changeUserRole(userId: string, role: string, shelterId: string | null) {
  return act("POST", `/api/admin/users/${userId}/role`, { role, shelterId });
}
export async function setUserStatus(userId: string, status: UserStatus, reason: string) {
  return act("POST", `/api/admin/users/${userId}/status`, { status, reason });
}
export async function resetUserPassword(userId: string) {
  return act<{ password: string }>("POST", `/api/admin/users/${userId}/reset-password`);
}
export async function setSensitiveAccess(userId: string, allowed: boolean) {
  return act("POST", `/api/admin/users/${userId}/sensitive-access`, { allowed });
}
