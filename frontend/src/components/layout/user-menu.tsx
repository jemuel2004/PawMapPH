"use client";

import Link from "next/link";
import { Bell, ClipboardList, ExternalLink, Heart, LayoutDashboard, Search, UserRound } from "lucide-react";
import { Avatar } from "@/components/ui/layout-bits";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/menu";
import { ROLE_HOME, ROLE_LABELS, type Role } from "@pawmap/shared/constants";
import { SignOutMenuItem } from "./sign-out";
import { ThemeSwitcher } from "./theme";

export type MenuUser = { fullName: string; email: string; role: Role; avatarUrl?: string | null };

const DASHBOARD_LABEL: Record<Role, string> = {
  admin: "Admin dashboard",
  rescuer: "Rescuer dashboard",
  shelter_manager: "Shelter dashboard",
  client: "My account",
};

/** `inDashboard`: the menu sits in a dashboard's top bar, so its first link leads back to the public site. */
export function UserMenu({ user, compact, inDashboard }: { user: MenuUser; compact?: boolean; inDashboard?: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex items-center gap-2 rounded-full p-0.5 pr-1 transition-[background-color,scale] duration-150 hover:bg-surface-muted active:scale-[0.97] data-[state=open]:bg-surface-muted lg:pr-3"
        aria-label="Account menu"
      >
        <Avatar name={user.fullName} src={user.avatarUrl} />
        {!compact && (
          <span className="hidden max-w-36 truncate text-sm font-medium lg:block">{user.fullName.split(" ")[0]}</span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-64">
        <div className="px-2.5 py-2">
          <p className="truncate text-sm font-medium">{user.fullName}</p>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
          <p className="mt-1 text-xs text-subtle-foreground">{ROLE_LABELS[user.role]}</p>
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
          <Link href="/account/profile">Profile and password</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <div className="px-2.5 py-1.5">
          <p className="mb-1.5 text-xs text-subtle-foreground">Appearance</p>
          <ThemeSwitcher />
        </div>
        <DropdownMenuSeparator />
        <SignOutMenuItem />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
