import { roleValue, type RoleOption } from "@pawmap/shared/permissions";

const option = (r: RoleOption) => <option key={roleValue(r.baseRole, r.id)} value={roleValue(r.baseRole, r.id)}>{r.name}</option>;

/** The choices of a role picker. Roles that open the administration area are listed apart from the rest. */
export function RoleOptions({ roles }: { roles: RoleOption[] }) {
  const team = roles.filter((r) => r.baseRole === "staff" || r.baseRole === "admin");
  const others = roles.filter((r) => !team.includes(r));
  if (!team.length) return others.map(option);
  return (
    <>
      <optgroup label="Community and partners">{others.map(option)}</optgroup>
      <optgroup label="Administration area">{team.map(option)}</optgroup>
    </>
  );
}

/** The role a picker's value stands for. */
export const findRole = (roles: RoleOption[], value: string) => roles.find((r) => roleValue(r.baseRole, r.id) === value);
