"use server";

import { act } from "@/services/actions";

export async function resolveDuplicates(fd: FormData) {
  return act("POST", "/api/admin/duplicates/resolve", fd);
}
