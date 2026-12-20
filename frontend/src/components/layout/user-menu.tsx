"use client";

import Link from "next/link";
import { Bell, ClipboardList, ExternalLink, Heart, LayoutDashboard, Search, UserRound } from "lucide-react";
import { Avatar } from "@/components/ui/layout-bits";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/menu";
import { cn } from "@/utils";
import { ROLE_HOME, type Role } from "@pawmap/shared/constants";
import { SignOutMenuItem } from "./sign-out";
import { ThemeMenuItems } from "./theme";

export type MenuUser = { fullName: string; email: string; role: Role; roleName: string; avatarUrl?: string | null };

const DASHBOARD_LABEL: Record<Role, string> = {
  admin: "Admin dashboard",
  staff: "Staff dashboard",
  rescuer: "Rescuer dashboard",
  shelter_manager: "Shelter dashboard",
  client: "My account",
};

/** `inDashboard`: the menu sits in a dashboard's top bar, so its first link leads back to the public site. */
export function UserMenu({ user, compact, inDashboard }: { user: MenuUser; compact?: boolean; inDashboard?: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "flex items-center gap-2 rounded-full p-0.5 pr-1 transition-[background-color,scale] duration-150 hover:bg-surface-muted active:scale-[0.97] data-[state=open]:bg-surface-muted",
          !compact && (inDashboard ? "xl:pr-3" : "lg:pr-3"),
        )}
      >
        <Avatar name={user.fullName} src={user.avatarUrl} />
        {!compact && (
          // A dashboard's bar has its menus in it as well, so there the name waits for a wider screen.
          <span className={cn("hidden max-w-36 truncate text-sm font-medium", inDashboard ? "xl:block" : "lg:block")}>{user.fullName.split(" ")[0]}</span>
        )}
        <span className="sr-only"> account menu</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-64">
        <div className="px-2.5 py-2">
          <p className="truncate text-sm font-medium">{user.fullName}</p>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
          <p className="mt-1 text-xs text-subtle-foreground">{user.roleName}</p>
        </div>
        <DropdownMenuSeparator />
        {inDashboard ? (
          <DropdownMenuItem asChild icon={<ExternalLink />}>
            <Link href="/">View public site</Link>
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem asChild icon={<LayoutDashboard />}>
            <Link href={ROLE_HOME[user.role]}>{DASHBOARD_LABEL[user.role]}</Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild icon={<ClipboardList />}>
          <Link href="/account/reports">My rescue reports</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild icon={<Search />}>
          <Link href="/account/lost-found">My lost and found posts</Link>
        </DropdownMenuItem>
        {user.role === "client" && (
          <DropdownMenuItem asChild icon={<Heart />}>
            <Link href="/account/applications">Adoption applications</Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild icon={<Bell />}>
          <Link href="/notifications">Notifications</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild icon={<UserRound />}>
          <Link href={user.role === "admin" || user.role === "staff" ? "/admin/settings/profile" : "/account/profile"}>Profile and password</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Appearance</DropdownMenuLabel>
        <ThemeMenuItems />
        <DropdownMenuSeparator />
        <SignOutMenuItem />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
