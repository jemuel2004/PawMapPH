"use server";

import { act } from "@/services/actions";

export async function saveRole(fd: FormData) {
  const id = Number(fd.get("id"));
  return id ? act("PUT", `/api/admin/roles/${id}`, fd) : act("POST", "/api/admin/roles", fd);
}
export async function deleteRole(id: number) {
  return act("DELETE", `/api/admin/roles/${id}`);
}
