import type { NextFunction, Request, Response } from "express";
import type { Role } from "@pawmap/shared/constants";
import type { Permission } from "@pawmap/shared/permissions";
import { requirePermission, requireRole, requireShelterManager, requireUser } from "@/lib/auth";

/** Route guard: someone must be signed in. */
export async function signedIn(_req: Request, _res: Response, next: NextFunction) {
  await requireUser();
  next();
}

/** Route guard: the signed-in user must have one of these roles. */
export function allow(...roles: Role[]) {
  return async (_req: Request, _res: Response, next: NextFunction) => {
    await requireRole(...roles);
    next();
  };
}

/** Route guard: the signed-in user's role must hold this permission. */
export function permit(permission: Permission) {
  return async (_req: Request, _res: Response, next: NextFunction) => {
    await requirePermission(permission);
    next();
  };
}

/** Route guard: a shelter manager linked to a shelter. */
export async function shelterManager(_req: Request, _res: Response, next: NextFunction) {
  await requireShelterManager();
  next();
}
