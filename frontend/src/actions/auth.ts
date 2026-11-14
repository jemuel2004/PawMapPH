"use server";

import { redirect } from "next/navigation";
import { act } from "@/services/actions";

export async function loginAction(fd: FormData) {
  return act("POST", "/api/auth/login", fd);
}
export async function registerAction(fd: FormData) {
  return act("POST", "/api/auth/register", fd);
}
export async function logoutAction() {
  await act("POST", "/api/auth/logout");
  redirect("/");
}
