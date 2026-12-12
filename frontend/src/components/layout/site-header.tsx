import Link from "next/link";
import { Siren } from "lucide-react";
import { Logo } from "@/components/shared/brand";
import { CommandPalette, type PalettePage } from "@/components/shared/command-palette";
import { buttonClass } from "@/components/ui/button";
import { getCurrentUser } from "@/services/auth";
import { api } from "@/services/api-client";
import { getPublicSettings } from "@/services/settings";
import { ROLE_HOME } from "@pawmap/shared/constants";
import { offers } from "@pawmap/shared/permissions";
import { Flash } from "./flash";
import { HeaderFrame } from "./header-frame";
import { NotificationBell } from "./notification-bell";
import { MobileTabBar, SiteNavLinks } from "./site-nav";
import { ThemeToggle } from "./theme";
import { UserMenu } from "./user-menu";

/**
 * Public navigation: a full-width bar with the main sections on wide screens;
 * on phones and tablets the sections move to a tab bar at the bottom edge.
 */
export async function SiteHeader() {
  const user = await getCurrentUser();
  const [unread, { logoUrl, hotline }] = await Promise.all([
    user ? api<{ unread: number }>("/api/app/shell?area=site").then((r) => r.unread) : 0,
    getPublicSettings(),
  ]);

  const canReport = offers(user, "reporting.create");

  // What the search palette can jump to (it also searches records through the API).
  const pages: PalettePage[] = [
    { label: "Home", href: "/" },
    { label: "Animal map", href: "/map", keywords: "rescues wildlife locations near me" },
    { label: "Animal directory", href: "/animals", keywords: "species wildlife" },
    { label: "Adopt a pet", href: "/adopt", keywords: "adoption dogs cats" },
    { label: "Lost and found pets", href: "/lost-found", keywords: "missing" },
    { label: "Vets and shelters", href: "/services", keywords: "clinic veterinary hospital rescue group" },
    ...(canReport ? [{ label: "Report an animal in need", href: "/report", group: "Action", keywords: "rescue injured stray" }] : []),
    ...(offers(user, "posts.create") ? [{ label: "Post a lost or found pet", href: "/lost-found/new", group: "Action", keywords: "missing" }] : []),
    ...(offers(user, "corrections.create") ? [{ label: "Send a correction", href: "/feedback", group: "Action", keywords: "feedback wrong information" }] : []),
    ...(user
      ? [
          ...(user.role === "client" ? [] : [{ label: "My dashboard", href: ROLE_HOME[user.role], group: "Account" }]),
          { label: "My account", href: "/account", group: "Account" },
          { label: "My rescue reports", href: "/account/reports", group: "Account", keywords: "track status" },
          { label: "My lost and found posts", href: "/account/lost-found", group: "Account" },
          { label: "Notifications", href: "/notifications", group: "Account" },
          { label: "Profile and password", href: "/account/profile", group: "Account", keywords: "photo settings" },
        ]
      : [
          { label: "Sign in", href: "/login", group: "Account", keywords: "log in" },
          { label: "Create an account", href: "/register", group: "Account", keywords: "sign up register" },
        ]),
  ];

  return (
    <>
      <HeaderFrame>
        <Logo className="mr-1 lg:mr-2" src={logoUrl} />
        <SiteNavLinks />
        <div className="ml-auto flex items-center gap-1 lg:gap-1.5">
          <CommandPalette pages={pages} compact />
          {canReport && (
            <Link href="/report" className={buttonClass("accent", "sm", "group mx-1 hidden lg:inline-flex")}>
              <Siren /> Report a rescue
            </Link>
          )}
          {user ? (
            <>
              <NotificationBell initialUnread={unread} />
              <UserMenu user={{ fullName: user.fullName, email: user.email, role: user.role, roleName: user.roleName, avatarUrl: user.avatarUrl }} />
            </>
          ) : (
            <>
              <ThemeToggle className="hidden lg:inline-flex" />
              <Link href="/login" className={buttonClass("ghost", "sm")}>Sign in</Link>
              <Link href="/register" className={buttonClass("secondary", "sm", "hidden xl:inline-flex")}>Create account</Link>
            </>
          )}
        </div>
      </HeaderFrame>
      <MobileTabBar signedIn={Boolean(user)} canReport={canReport} hotline={hotline} />
      <Flash signedIn={Boolean(user)} />
    </>
  );
}
