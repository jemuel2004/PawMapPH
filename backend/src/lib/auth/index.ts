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

export async function requirePermission(permission: Permission): Promise<SessionUser> {
  const user = await requireUser();
  if (!can(user.role, permission)) throw forbidden();
  return user;
}

/** Shelter managers must be linked to a shelter before using shelter tools. */
export async function requireShelterManager(): Promise<SessionUser & { shelterId: string }> {
  const user = await requireRole("shelter_manager");
  if (!user.shelterId) throw new HttpError(409, "Register your shelter first.", "shelter_setup_required");
  return user as SessionUser & { shelterId: string };
}
