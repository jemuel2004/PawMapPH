import type { Role } from "@pawmap/shared/constants";
import { can, type Permission } from "@pawmap/shared/permissions";
import { HttpError, forbidden, unauthorized } from "@/utils/http-error";
import { getCurrentUser, type SessionUser } from "./session";

export { getCurrentUser, type SessionUser };

/**
 * Guards for services and routes. They throw HttpErrors (401, 403, 409) that the
 * error handler turns into JSON; the frontend maps them to sign-in, the 403
 * page, or shelter setup.
 */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw unauthorized();
  return user;
}

export async function requireRole(...roles: Role[]): Promise<SessionUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) throw forbidden();
  return user;
}

/** Someone who holds this permission (or any one of several). */
export async function requirePermission(...anyOf: Permission[]): Promise<SessionUser> {
  const user = await requireUser();
  if (!can(user, ...anyOf)) throw forbidden();
  return user;
}

/**
 * A shelter manager linked to a shelter, holding the permission when one is given. Everything
 * they read or change is limited to that shelter.
 */
export async function requireShelterManager(...anyOf: Permission[]): Promise<SessionUser & { shelterId: string }> {
  const user = anyOf.length ? await requirePermission(...anyOf) : await requireRole("shelter_manager");
  if (!user.shelterId) throw new HttpError(409, "Register your shelter first.", "shelter_setup_required");
  return user as SessionUser & { shelterId: string };
}
