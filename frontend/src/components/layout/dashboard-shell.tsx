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
      {/* A floating forest bar on a frosted strip, lined up with the page content: sections as
          menus on desktop, a drawer on phones and tablets. Total height 4.5rem, 5.25rem from lg up
          (the admin map page fills the screen below it). */}
      <header className="no-print sticky top-0 z-30 bg-background/80 px-4 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] backdrop-blur-md sm:px-6 lg:px-8 lg:pt-[calc(0.75rem+env(safe-area-inset-top))]">
        <div className="on-nav mx-auto flex h-14 max-w-[1336px] items-center gap-2 rounded-2xl bg-nav bg-[linear-gradient(100deg,var(--nav-deep),var(--nav)_60%)] px-2 shadow-[inset_0_1px_0_rgb(255_255_255/0.07),0_16px_32px_-16px_rgb(9_33_26/0.6),0_4px_10px_-4px_rgb(0_0_0/0.22)] ring-1 ring-border sm:px-3 lg:h-16 lg:gap-4 lg:px-4 xl:gap-6">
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
