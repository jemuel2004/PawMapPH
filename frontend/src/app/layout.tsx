import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Public_Sans } from "next/font/google";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { MotionProvider } from "@/components/layout/motion-provider";
import { NavProgress } from "@/components/layout/nav-progress";
import { TooltipProvider } from "@/components/ui/menu";
import { Toaster } from "@/components/ui/toaster";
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
  title: { default: "PawMap PH", template: "%s · PawMap PH" },
  description,
  applicationName: "PawMap PH",
  openGraph: { type: "website", siteName: "PawMap PH", locale: "en_PH", title: "PawMap PH", description },
  twitter: { card: "summary_large_image" },
  appleWebApp: { capable: true, title: "PawMap PH", statusBarStyle: "black-translucent" },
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
  // The theme cookie is read on the server so the first paint is already correct.
  const theme = (await cookies()).get("pawmap_theme")?.value;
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
        <MotionProvider>
          <TooltipProvider>{children}</TooltipProvider>
        </MotionProvider>
        <Toaster />
      </body>
    </html>
  );
}
