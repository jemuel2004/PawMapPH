"use server";

import { act } from "@/services/actions";

export async function submitRescueReport(fd: FormData) {
  return act<{ id: number; ref: string }>("POST", "/api/rescues", fd);
}
export async function cancelRescueReport(reportId: number, reason: string) {
  return act("POST", `/api/rescues/${reportId}/cancel`, { reason });
}
export async function addRescueNote(fd: FormData) {
  return act("POST", "/api/rescues/notes", fd);
}
export async function reviewRescueReport(fd: FormData) {
  return act("POST", "/api/admin/rescues/review", fd);
}
export async function assignRescuer(fd: FormData) {
  return act("POST", "/api/admin/rescues/assign", fd);
}
export async function adminSetRescueStatus(fd: FormData) {
  return act("POST", "/api/admin/rescues/status", fd);
}
export async function rescuerRespond(fd: FormData) {
  return act("POST", "/api/rescuer/cases/respond", fd);
}
export async function rescuerResolve(fd: FormData) {
  return act("POST", "/api/rescuer/cases/resolve", fd);
}
export async function markRescueDuplicate(reportId: number, originalId: number) {
  return act("POST", `/api/admin/rescues/${reportId}/merge`, { originalId });
}
