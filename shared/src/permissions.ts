import type { Role } from "./constants";

/**
 * Role-based access control matrix. Each permission lists the roles that hold
 * it; checks happen on the server in pages, actions and route handlers.
 */
export const PERMISSIONS = {
  "map.view": { label: "View the public map and directories", roles: ["admin", "client", "rescuer", "shelter_manager"] },
  "map.precise_locations": { label: "See exact rescue locations", roles: ["admin", "rescuer"] },
  "records.sensitive_coordinates": { label: "See exact coordinates of sensitive species", roles: ["admin"] },
  "rescue.report": { label: "Submit rescue reports", roles: ["admin", "client", "rescuer", "shelter_manager"] },
  "rescue.review": { label: "Review, approve and assign rescue reports", roles: ["admin"] },
  "rescue.respond": { label: "Update assigned rescue cases", roles: ["rescuer"] },
  "lostfound.post": { label: "Post lost and found reports", roles: ["admin", "client", "rescuer", "shelter_manager"] },
  "lostfound.moderate": { label: "Moderate lost and found reports", roles: ["admin"] },
  "adoption.apply": { label: "Apply to adopt", roles: ["client"] },
  "shelter.manage": { label: "Manage own shelter, animals and listings", roles: ["shelter_manager"] },
  "adoption.monitor": { label: "Monitor all adoption listings and applications", roles: ["admin"] },
  "directory.manage": { label: "Manage shelters and veterinary services", roles: ["admin"] },
  "records.manage": { label: "Manage animal records and species", roles: ["admin"] },
  "datasets.manage": { label: "Import, validate and export datasets", roles: ["admin"] },
  "users.manage": { label: "Manage accounts and roles", roles: ["admin"] },
  "reports.export": { label: "Export data and print reports", roles: ["admin", "shelter_manager"] },
  "audit.view": { label: "View audit logs", roles: ["admin"] },
  "settings.manage": { label: "Change system settings", roles: ["admin"] },
} as const satisfies Record<string, { label: string; roles: Role[] }>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role | null | undefined, permission: Permission) {
  if (!role) return false;
  return (PERMISSIONS[permission].roles as readonly Role[]).includes(role);
}
