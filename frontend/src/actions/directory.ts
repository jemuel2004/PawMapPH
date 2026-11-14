"use server";

import type { VerificationStatus } from "@pawmap/shared/constants";
import { act } from "@/services/actions";

export async function saveShelter(fd: FormData) {
  return act("POST", "/api/admin/shelters", fd);
}
export async function setShelterVerification(id: string, status: VerificationStatus, note: string | null) {
  return act("POST", `/api/admin/shelters/${id}/verification`, { status, note });
}
export async function linkShelterManager(shelterId: string, email: string) {
  return act("POST", `/api/admin/shelters/${shelterId}/managers`, { email });
}
export async function unlinkShelterManager(userId: string) {
  return act("DELETE", `/api/admin/shelters/managers/${userId}`);
}
export async function saveService(fd: FormData) {
  return act("POST", "/api/admin/services", fd);
}
export async function setServiceVerification(fd: FormData) {
  return act("POST", "/api/admin/services/verification", fd);
}
