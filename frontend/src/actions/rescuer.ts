"use server";

import type { RescuerAvailability } from "@pawmap/shared/constants";
import { act } from "@/services/actions";

export async function updateRescuerProfile(fd: FormData) {
  return act("PUT", "/api/rescuer/profile", fd);
}
export async function setAvailability(value: RescuerAvailability) {
  return act("PUT", "/api/rescuer/availability", { availability: value });
}
