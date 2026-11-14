"use server";

import { act } from "@/services/actions";

export async function registerShelter(fd: FormData) {
  return act("POST", "/api/shelter/register", fd);
}
export async function updateShelterProfile(fd: FormData) {
  return act("PUT", "/api/shelter/profile", fd);
}
export async function updateCapacity(fd: FormData) {
  return act("PUT", "/api/shelter/capacity", fd);
}
export async function saveAnimal(fd: FormData) {
  return act<{ id: number }>("POST", "/api/shelter/animals", fd);
}
export async function setAnimalStatus(fd: FormData) {
  return act("POST", "/api/shelter/animals/status", fd);
}
export async function saveListing(fd: FormData) {
  return act("POST", "/api/shelter/listings", fd);
}
export async function setListingStatus(id: number, status: "published" | "paused" | "closed") {
  return act("POST", `/api/shelter/listings/${id}/status`, { status });
}
export async function updateApplication(fd: FormData) {
  return act("POST", "/api/shelter/applications/status", fd);
}
export async function saveApplicationNotes(fd: FormData) {
  return act("POST", "/api/shelter/applications/notes", fd);
}
export async function recordAdoption(fd: FormData) {
  return act("POST", "/api/shelter/adoptions", fd);
}
export async function addFollowup(fd: FormData) {
  return act("POST", "/api/shelter/adoptions/followups", fd);
}
