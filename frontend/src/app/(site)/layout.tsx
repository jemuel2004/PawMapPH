import { Suspense } from "react";
import { AnnouncementBar } from "@/components/layout/announcements";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";

export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="app-shell flex min-h-dvh flex-col">
      <SiteHeader />
      <Suspense fallback={null}>
        <AnnouncementBar scope="site" />
      </Suspense>
      <main id="main" tabIndex={-1} className="page-enter flex-1 outline-none">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
