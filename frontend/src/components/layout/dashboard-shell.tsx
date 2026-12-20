import type { ReactNode } from "react";
import { Suspense } from "react";
import { getPublicSettings } from "@/services/settings";
import type { SessionUser } from "@/services/auth";
import { api } from "@/services/api-client";
import { AnnouncementBar } from "./announcements";
import { DashboardBrand, DashboardSearch, MobileNav, TopNav, type NavArea, type NavCounts } from "./dashboard-nav";
import { HeaderFrame } from "./header-frame";
import { NotificationBell } from "./notification-bell";
import { UserMenu } from "./user-menu";

export async function DashboardShell({ area, user, children }: { area: NavArea; user: SessionUser; children: ReactNode }) {
  // Navigation badge counts and the bell's unread count.
  const [{ unread, counts }, { logoUrl }] = await Promise.all([
    api<{ unread: number; counts: NavCounts }>(`/api/app/shell?area=${area}`),
    getPublicSettings(),
  ]);
  const inbox = area === "admin" ? "/admin/inbox" : `/${area}/notifications`;

  return (
    <div className="app-shell min-h-dvh">
      {/* The sections are menus on desktop, and a drawer on phones and tablets. */}
      <HeaderFrame className="gap-2 lg:gap-2.5 xl:gap-6">
        <MobileNav area={area} permissions={user.permissions} counts={counts} logoUrl={logoUrl} />
        <DashboardBrand area={area} logoUrl={logoUrl} inBar />
        <span className="hidden h-7 w-px shrink-0 bg-border lg:block" aria-hidden />
        <TopNav area={area} permissions={user.permissions} counts={counts} />
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <DashboardSearch area={area} permissions={user.permissions} />
          <NotificationBell initialUnread={unread} allHref={inbox} />
          <UserMenu user={{ fullName: user.fullName, email: user.email, role: user.role, roleName: user.roleName, avatarUrl: user.avatarUrl }} inDashboard />
        </div>
      </HeaderFrame>
      <main id="main" tabIndex={-1} className="page-enter mx-auto w-full max-w-[1400px] px-4 py-6 outline-none sm:px-6 lg:px-8 print:max-w-none print:p-0">
        <Suspense fallback={null}>
          <AnnouncementBar scope="dashboard" />
        </Suspense>
        {children}
      </main>
    </div>
  );
}
