import type { ReactNode } from "react";
import { SubNav } from "@/components/layout/sub-nav";
import { Avatar } from "@/components/ui/layout-bits";
import { requireUser } from "@/services/auth";

export default async function AccountLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const items = [
    { href: "/account", label: "Overview", exact: true },
    { href: "/account/reports", label: "Rescue reports" },
    { href: "/account/lost-found", label: "Lost and found" },
    ...(user.role === "client" ? [{ href: "/account/applications", label: "Adoption applications" }] : []),
    { href: "/account/feedback", label: "Corrections" },
    { href: "/account/profile", label: "Profile" },
  ];
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="rise mb-7 border-b border-border">
        <div className="mb-5 flex items-center gap-4">
          <Avatar name={user.fullName} src={user.avatarUrl} size="lg" className="size-14 text-base ring-4 ring-surface" />
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold sm:text-3xl">My account</h1>
            <p className="truncate text-sm text-muted-foreground">{user.fullName} · {user.email}</p>
          </div>
        </div>
        <SubNav items={items} />
      </div>
      {children}
    </div>
  );
}
