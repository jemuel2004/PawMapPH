"use server";

import { act } from "@/services/actions";

export async function createRecord(fd: FormData) {
  return act("POST", "/api/admin/records", fd);
}
export async function updateRecord(fd: FormData) {
  return act("PUT", "/api/admin/records", fd);
}
export async function moveRecord(id: string, lat: number, lng: number) {
  return act("POST", `/api/admin/records/${id}/move`, { lat, lng });
}
export async function setRecordVerification(fd: FormData) {
  return act("POST", "/api/admin/records/verification", fd);
}
export async function deleteRecord(id: string) {
  return act("DELETE", `/api/admin/records/${id}`);
}
