"use server";

import { act } from "@/services/actions";

export async function updateSpecies(fd: FormData) {
  return act("PUT", "/api/admin/species", fd);
}
export async function refreshSpeciesInfo(id: number) {
  return act("POST", `/api/admin/species/${id}/refresh`);
}
