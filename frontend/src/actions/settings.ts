"use server";

import { act } from "@/services/actions";

export async function saveSystemSettings(fd: FormData) {
  return act("PUT", "/api/admin/settings", fd);
}
export async function saveSecuritySettings(fd: FormData) {
  return act("PUT", "/api/admin/settings/security", fd);
}
export async function sendTestEmail() {
  return act("POST", "/api/admin/settings/mail/test");
}
export async function saveMailSettings(fd: FormData) {
  return act("PUT", "/api/admin/settings/mail", fd);
}
export async function removeMailSettings() {
  return act("DELETE", "/api/admin/settings/mail");
}
export async function saveBackupSettings(fd: FormData) {
  return act("PUT", "/api/admin/settings/backups", fd);
}
export async function saveCategory(fd: FormData) {
  return act("POST", "/api/admin/categories", fd);
}
export async function deleteCategory(id: number) {
  return act("DELETE", `/api/admin/categories/${id}`);
}
export async function reassignAreas() {
  return act("POST", "/api/admin/geography/reassign");
}
export async function createBackup() {
  return act("POST", "/api/admin/backups");
}
export async function verifyBackupNow(id: number) {
  return act("POST", `/api/admin/backups/${id}/verify`);
}
export async function deleteBackup(id: number) {
  return act("DELETE", `/api/admin/backups/${id}`);
}
