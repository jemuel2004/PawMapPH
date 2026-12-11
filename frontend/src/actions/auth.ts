"use server";

import { redirect } from "next/navigation";
import { act } from "@/services/actions";

export async function loginAction(fd: FormData) {
  return act("POST", "/api/auth/login", fd);
}
export async function registerAction(fd: FormData) {
  return act("POST", "/api/auth/register", fd);
}
export async function verifyCodeAction(fd: FormData) {
  return act("POST", "/api/auth/verify", fd);
}
export async function resendCodeAction() {
  return act<{ resendIn: number }>("POST", "/api/auth/resend");
}
export async function cancelSignInAction() {
  await act("POST", "/api/auth/cancel");
  redirect("/login");
}
export async function logoutAction() {
  await act("POST", "/api/auth/logout");
  redirect("/");
}
