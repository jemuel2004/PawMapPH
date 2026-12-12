import { ROLE_LABELS, type Role } from "./constants";

/**
 * What people may do, written as `module.action`. Which permissions a role holds is stored in
 * the database (access_roles) and changed under Users > Roles and permissions, with no code
 * change. This file says which permissions exist, what each one means and which kinds of
 * account can hold it. The API checks them on every request; the website uses the same list
 * to show only the menus, pages and buttons someone can use.
 */
export const PERMISSION_ACTIONS = {
  view: "View",
  create: "Create",
  edit: "Edit",
  delete: "Delete",
  approve: "Approve",
  manage: "Manage",
  export: "Export",
} as const;
export type PermissionAction = keyof typeof PERMISSION_ACTIONS;

type ModuleDefinition = {
  label: string;
  /** Kinds of account that can hold these permissions. Administrators always hold all of theirs. */
  roles: readonly Role[];
  actions: Partial<Record<PermissionAction, string>>;
};

const ADMINISTRATION = ["admin", "staff"] as const;
const EVERYONE = ["admin", "staff", "client", "rescuer", "shelter_manager"] as const;

export const PERMISSION_MODULES = {
  // --- Administration area -------------------------------------------------
  rescues: {
    label: "Rescue reports",
    roles: ADMINISTRATION,
    actions: {
      view: "See every rescue report, with exact locations, photos and contact details",
      edit: "Change a report's status and add notes to it",
      approve: "Approve or reject reports, assign rescuers and settle duplicates",
      export: "Download rescue reports",
    },
  },
  lostfound: {
    label: "Lost and found",
    roles: ADMINISTRATION,
    actions: {
      view: "See every post, including hidden ones",
      approve: "Hide, restore and close posts",
    },
  },
  adoptions: {
    label: "Adoptions",
    roles: ADMINISTRATION,
    actions: {
      view: "See the adoption listings and applications of every shelter",
      approve: "Take listings down and put them back",
      export: "Download adoptions",
    },
  },
  feedback: {
    label: "Feedback",
    roles: ADMINISTRATION,
    actions: {
      view: "Read corrections, suggestions and problem reports",
      edit: "Answer them and change their status",
    },
  },
  records: {
    label: "Animal records",
    roles: ADMINISTRATION,
    actions: {
      view: "See animal records and the map management page",
      create: "Add records",
      edit: "Change records and move them on the map",
      delete: "Delete records",
      approve: "Verify or reject records, and settle duplicates",
      export: "Download animal records",
    },
  },
  species: {
    label: "Species",
    roles: ADMINISTRATION,
    actions: {
      view: "See the species list",
      edit: "Change names, categories, photos and sensitivity",
      export: "Download the species list",
    },
  },
  datasets: {
    label: "Datasets",
    roles: ADMINISTRATION,
    actions: {
      view: "See imports, data sources and background jobs",
      create: "Import data files",
      manage: "Change data sources, and cancel or repeat imports",
    },
  },
  shelters: {
    label: "Shelters",
    roles: ADMINISTRATION,
    actions: {
      view: "See every shelter in the directory",
      create: "Add shelters",
      edit: "Change shelter details",
      approve: "Verify or reject shelters",
      manage: "Choose who manages a shelter",
      export: "Download the shelter directory",
    },
  },
  services: {
    label: "Veterinary services",
    roles: ADMINISTRATION,
    actions: {
      view: "See every veterinary service in the directory",
      create: "Add services",
      edit: "Change service details",
      approve: "Verify or reject services",
      export: "Download the service directory",
    },
  },
  analytics: {
    label: "Analytics",
    roles: ADMINISTRATION,
    actions: { view: "See analytics and print summary reports" },
  },
  users: {
    label: "Users",
    roles: ADMINISTRATION,
    actions: {
      view: "See accounts and their activity",
      create: "Create client, rescuer and shelter manager accounts",
      edit: "Change the details and role of those accounts",
      manage: "Suspend and reactivate those accounts, and issue temporary passwords",
      export: "Download the list of accounts",
    },
  },
  notifications: {
    label: "Notifications",
    roles: ADMINISTRATION,
    actions: {
      view: "See announcements and notification types",
      create: "Publish and change announcements",
      delete: "Delete announcements",
      manage: "Choose which notifications are sent and how they read",
    },
  },
  settings: {
    label: "Settings",
    roles: ADMINISTRATION,
    actions: {
      view: "See general settings, categories and geography",
      manage: "Change them",
    },
  },
  backups: {
    label: "Backups",
    roles: ADMINISTRATION,
    actions: {
      view: "See the list of backups",
      create: "Make a backup and check it",
      delete: "Delete backups",
      manage: "Change the daily schedule and how many backups are kept",
    },
  },
  audit: {
    label: "Audit logs",
    roles: ADMINISTRATION,
    actions: {
      view: "See who did what, and when",
      export: "Download the audit log",
    },
  },

  // --- Rescuers --------------------------------------------------------------
  cases: {
    label: "Assigned rescue cases",
    roles: ["rescuer"],
    actions: {
      view: "See the cases assigned to them, and their rescue history",
      edit: "Accept, update and close those cases",
    },
  },
  rescue_locations: {
    label: "Rescue map",
    roles: ["rescuer"],
    actions: { view: "See the exact location of every open rescue report on the map" },
  },

  // --- Shelter managers (always their own shelter only) ----------------------
  shelter: {
    label: "Shelter profile",
    roles: ["shelter_manager"],
    actions: { edit: "Change the shelter's profile and capacity" },
  },
  shelter_animals: {
    label: "Animals in care",
    roles: ["shelter_manager"],
    actions: {
      view: "See the shelter's animals",
      create: "Add animals",
      edit: "Change animals and their status",
      export: "Download the animal list",
    },
  },
  shelter_listings: {
    label: "Adoption listings",
    roles: ["shelter_manager"],
    actions: {
      view: "See the shelter's listings",
      create: "Add listings",
      edit: "Change, publish and pause listings",
    },
  },
  shelter_applications: {
    label: "Adoption applications",
    roles: ["shelter_manager"],
    actions: {
      view: "See applications and applicants' details",
      approve: "Review, approve and reject applications, and keep notes",
    },
  },
  shelter_adoptions: {
    label: "Adoption history",
    roles: ["shelter_manager"],
    actions: {
      view: "See completed adoptions",
      create: "Record adoptions and follow-ups",
      export: "Download the adoption history",
    },
  },

  // --- Community ---------------------------------------------------------------
  reporting: {
    label: "Reporting animals",
    roles: EVERYONE,
    actions: { create: "Report an animal that needs rescue" },
  },
  posts: {
    label: "Lost and found posts",
    roles: EVERYONE,
    actions: { create: "Post lost and found pets, and message people who posted" },
  },
  corrections: {
    label: "Corrections and suggestions",
    roles: EVERYONE,
    actions: { create: "Send corrections, suggestions and problem reports" },
  },
  adopting: {
    label: "Adopting",
    roles: ["client"],
    actions: { create: "Apply to adopt a pet" },
  },
} as const satisfies Record<string, ModuleDefinition>;

type Modules = typeof PERMISSION_MODULES;
export type PermissionModule = keyof Modules;
export type Permission = { [M in PermissionModule]: `${M}.${keyof Modules[M]["actions"] & string}` }[PermissionModule];

/** The modules as a plain list, for screens that show them. */
export const permissionModules = (Object.entries(PERMISSION_MODULES) as [PermissionModule, ModuleDefinition][]).map(([key, m]) => ({ key, ...m }));

/** What settles each queue of the Verification page. Someone sees the queues their role settles. */
export const VERIFICATION_QUEUES = {
  rescues: "rescues.approve",
  shelters: "shelters.approve",
  services: "services.approve",
  records: "records.approve",
  lostfound: "lostfound.approve",
} as const satisfies Record<string, Permission>;
export const VERIFICATION_PERMISSIONS: readonly Permission[] = Object.values(VERIFICATION_QUEUES);

/** Every permission an account of this kind can hold. */
export function permissionsFor(role: Role): Permission[] {
  return permissionModules
    .filter((m) => m.roles.includes(role))
    .flatMap((m) => Object.keys(m.actions).map((action) => `${m.key}.${action}` as Permission));
}

/** What opens the "Reports and exports" page: the printed summary, or any download of the administration area. */
export const REPORT_PERMISSIONS: readonly Permission[] = ["analytics.view", ...permissionsFor("admin").filter((p) => p.endsWith(".export"))];

/**
 * The permissions an account really has, from the list stored for its role. Anything its kind of
 * account can't hold is ignored, and being allowed to change something includes seeing it.
 * Administrators hold everything in their area.
 */
export function effectivePermissions(role: Role, stored: readonly string[]): Permission[] {
  const possible = permissionsFor(role);
  if (role === "admin") return possible;
  const held = new Set(stored);
  return possible.filter((p) => {
    if (held.has(p)) return true;
    const [module, action] = p.split(".");
    return action === "view" && possible.some((other) => other.startsWith(`${module}.`) && held.has(other));
  });
}

/** Whether someone holds a permission (or any one of several). */
export function can(user: { permissions: readonly Permission[] } | null | undefined, ...anyOf: Permission[]): boolean {
  return Boolean(user && anyOf.some((p) => user.permissions.includes(p)));
}

/**
 * Whether a public page offers something that needs an account: to visitors, who sign in on the
 * way there, and to people who hold the permission.
 */
export const offers = (user: { permissions: readonly Permission[] } | null | undefined, permission: Permission) => !user || can(user, permission);

/** A role as a screen shows it in a picker. `id` is missing for administrators, whose role isn't stored. */
export type RoleOption = { id: number | null; baseRole: Role; name: string; description: string; isDefault: boolean };

/** A stored role, with who changed it and how many people have it. */
export type AccessRole = {
  id: number;
  baseRole: Exclude<Role, "admin">;
  name: string;
  description: string;
  permissions: Permission[];
  isDefault: boolean;
  updatedAt: Date;
  updatedBy: string | null;
  people: number;
};

/**
 * How a picker writes a role: the kind of account alone for its default role ("client"),
 * or with the role's id for any other ("staff:4").
 */
export const roleValue = (baseRole: Role, id: number | null) => (id ? `${baseRole}:${id}` : baseRole);

/** The reverse of `roleValue`, or null when the text isn't one. */
export function readRoleValue(value: unknown): { role: Role; accessRoleId: number | null } | null {
  const match = typeof value === "string" ? /^([a-z_]+)(?::(\d{1,9}))?$/.exec(value) : null;
  if (!match || !(match[1] in ROLE_LABELS)) return null;
  return { role: match[1] as Role, accessRoleId: match[2] ? Number(match[2]) : null };
}
