"use server";

import { act } from "@/services/actions";

export async function cancelImport(id: number) {
  return act("POST", `/api/admin/imports/${id}/cancel`);
}
export async function rerunImport(id: number, dryRun: boolean) {
  return act<{ id: number }>("POST", `/api/admin/imports/${id}/rerun`, { dryRun });
}
export async function saveSource(fd: FormData) {
  return act("POST", "/api/admin/sources", fd);
}
export async function deleteSource(id: number) {
  return act("DELETE", `/api/admin/sources/${id}`);
}
export async function startMaintenanceJob(type: "duplicate_scan" | "refresh_stats" | "enrich_species" | "species_photos", entity?: "observation" | "rescue_report") {
  return act("POST", "/api/admin/jobs", { type, entity });
}
