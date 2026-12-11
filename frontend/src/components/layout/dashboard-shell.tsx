import type { ReactNode } from "react";
import { Suspense } from "react";
import { getPublicSettings } from "@/services/settings";
import type { SessionUser } from "@/services/auth";
import { api } from "@/services/api-client";
import { AnnouncementBar } from "./announcements";
import { DashboardBrand, DashboardSearch, MobileNav, TopNav, type NavArea } from "./dashboard-nav";
import { NotificationBell } from "./notification-bell";
import { UserMenu } from "./user-menu";

export async function DashboardShell({ area, user, children }: { area: NavArea; user: SessionUser; children: ReactNode }) {
  // Navigation badge counts and the bell's unread count.
  const [{ unread, counts }, { logoUrl }] = await Promise.all([
    api<{ unread: number; counts: Record<string, number> }>(`/api/app/shell?area=${area}`),
    getPublicSettings(),
  ]);
  const inbox = area === "admin" ? "/admin/inbox" : `/${area}/notifications`;

  return (
    <div className="min-h-dvh">
      {/* A forest bar across the full width of the screen, like the public site's: sections as
          menus on desktop, a drawer on phones and tablets. Height 3.5rem, 4rem from lg up, plus the
          phone's safe area (the admin map page fills the screen below it). */}
      <header className="on-nav no-print sticky top-0 z-30 bg-nav bg-[linear-gradient(100deg,var(--nav-deep),var(--nav)_60%)] pt-[env(safe-area-inset-top)] shadow-[inset_0_-1px_0_rgb(255_255_255/0.07),0_14px_30px_-16px_rgb(9_33_26/0.65)]">
        <div className="flex h-14 items-center gap-2 px-3 sm:px-5 lg:h-16 lg:gap-4 lg:px-8 xl:gap-6">
          <MobileNav area={area} counts={counts} logoUrl={logoUrl} />
          <DashboardBrand area={area} logoUrl={logoUrl} />
          <span className="hidden h-7 w-px shrink-0 bg-border lg:block" aria-hidden />
          <TopNav area={area} counts={counts} />
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <DashboardSearch area={area} />
            <NotificationBell initialUnread={unread} allHref={inbox} />
            <UserMenu user={{ fullName: user.fullName, email: user.email, role: user.role, avatarUrl: user.avatarUrl }} inDashboard />
          </div>
        </div>
      </header>
      <main id="main" className="page-enter mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8 print:max-w-none print:p-0">
        <Suspense fallback={null}>
          <AnnouncementBar scope="dashboard" />
        </Suspense>
        {children}
      </main>
    </div>
  );
}
