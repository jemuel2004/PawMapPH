import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Public_Sans } from "next/font/google";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { CookieBanner } from "@/components/layout/cookie-banner";
import { MotionProvider } from "@/components/layout/motion-provider";
import { NavProgress } from "@/components/layout/nav-progress";
import { OpeningWatch } from "@/components/layout/opening-watch";
import { LoadingScreen } from "@/components/shared/loading-screen";
import { TooltipProvider } from "@/components/ui/menu";
import { Toaster } from "@/components/ui/toaster";
import { COOKIE_CHOICE } from "@/utils/cookie-consent";
import "@/styles/globals.css";

const publicSans = Public_Sans({
  subsets: ["latin"],
  variable: "--font-public-sans",
  display: "swap",
});

// Headings and large numbers (see --font-display in globals.css).
const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-bricolage",
  display: "swap",
});

const description =
  "Report animals in need, find lost pets, adopt from verified shelters, and explore where animals live across the Philippines.";

export const metadata: Metadata = {
  // The public address, so shared links carry absolute preview images. Set APP_URL in production.
  metadataBase: new URL(process.env.APP_URL || "http://localhost:3000"),
  title: { default: "AniMap PH", template: "%s · AniMap PH" },
  description,
  applicationName: "AniMap PH",
  openGraph: { type: "website", siteName: "AniMap PH", locale: "en_PH", title: "AniMap PH", description },
  twitter: { card: "summary_large_image" },
  appleWebApp: { capable: true, title: "AniMap PH", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    // The navigation bar color, so phone browser chrome blends into it.
    { media: "(prefers-color-scheme: light)", color: "#12372c" },
    { media: "(prefers-color-scheme: dark)", color: "#0f241d" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const jar = await cookies();
  // The theme cookie is read on the server so the first paint is already correct.
  const theme = jar.get("pawmap_theme")?.value;
  // The cookie notice is sent only until the visitor chooses (utils/cookie-consent.ts).
  const askAboutCookies = !jar.has(COOKIE_CHOICE);
  return (
    <html
      lang="en"
      data-theme={theme === "light" || theme === "dark" ? theme : undefined}
      className={`${publicSans.variable} ${bricolage.variable}`}
      suppressHydrationWarning
    >
      <body
        className="min-h-dvh bg-background font-sans text-base text-foreground antialiased"
        // Browser extensions such as Grammarly add attributes to <body> before React loads.
        // This only covers <body>'s own attributes, not the page inside it.
        suppressHydrationWarning
      >
        <Suspense fallback={null}>
          <NavProgress />
        </Suspense>
        <OpeningWatch />
        <MotionProvider>
          <TooltipProvider>
            {/* The loading screen goes out at once, before anything is asked of the API, so opening AniMap never
                shows a blank page, even while a sleeping API wakes up. It shows only when the site is opened:
                moving between pages keeps the current page on screen until the next one is ready. */}
            <Suspense fallback={<LoadingScreen />}>
              {children}
              {askAboutCookies && <CookieBanner />}
            </Suspense>
          </TooltipProvider>
        </MotionProvider>
        <Toaster />
      </body>
    </html>
  );
}
