import { Suspense } from "react";
import { AnnouncementBar } from "@/components/layout/announcements";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";

export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only z-50 rounded-md bg-surface px-3 py-2 focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Skip to content
      </a>
      <SiteHeader />
      <Suspense fallback={null}>
        <AnnouncementBar scope="site" />
      </Suspense>
      <main id="main" className="page-enter flex-1">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
