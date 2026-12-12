import "server-only";
import { headers } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import { cache } from "react";
import type { Role } from "@pawmap/shared/constants";
import { can, type Permission } from "@pawmap/shared/permissions";
import type { SessionUser } from "@pawmap/shared/types";
import { api } from "@/services/api-client";

export type { SessionUser };

/** The signed-in user (from the API), or null. Fetched once per request. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const { user } = await api<{ user: SessionUser | null }>("/api/auth/me");
  return user;
});

/** Redirects to sign-in (returning here afterwards) when nobody is signed in. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) {
    const path = (await headers()).get("x-pathname") ?? "/";
    redirect(`/login?next=${encodeURIComponent(path)}`);
  }
  return user;
}

/** Renders the 403 page unless the signed-in user has one of the kinds of account. */
export async function requireRole(...roles: Role[]): Promise<SessionUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) forbidden();
  return user;
}

/** Renders the 403 page unless the signed-in user holds at least one of the permissions. */
export async function requirePermission(...anyOf: Permission[]): Promise<SessionUser> {
  const user = await requireUser();
  if (!can(user, ...anyOf)) forbidden();
  return user;
}

/** Shelter managers must be linked to a shelter before using shelter tools. */
export async function requireShelterManager(...anyOf: Permission[]): Promise<SessionUser & { shelterId: string }> {
  const user = anyOf.length ? await requirePermission(...anyOf) : await requireRole("shelter_manager");
  if (!user.shelterId) redirect("/shelter/setup");
  return user as SessionUser & { shelterId: string };
}
