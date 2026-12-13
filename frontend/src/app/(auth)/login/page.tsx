import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/services/auth";
import { ROLE_HOME } from "@pawmap/shared/constants";
import { safeNextPath } from "@pawmap/shared/redirects";
import { getPublicSettings } from "@/services/settings";
import { LoginForm, type Demo } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

const DEMO: Demo = {
  password: "PawMap#2026",
  accounts: [
    { label: "Administrator", email: "admin@pawmap.test" },
    { label: "Rescuer", email: "rescuer@pawmap.test" },
    { label: "Shelter manager", email: "shelter@pawmap.test" },
    { label: "Client", email: "client@pawmap.test" },
  ],
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const user = await getCurrentUser();
  if (user) redirect(safeNextPath(next) ?? ROLE_HOME[user.role]);
  const settings = await getPublicSettings();

  return (
    // relative + overflow-hidden: the success state covers the whole card (auth-bits.tsx).
    <div className="relative overflow-hidden rounded-3xl border border-border/70 bg-surface/90 p-6 shadow-2xl backdrop-blur-xl sm:p-8">
      <h1 className="text-[1.75rem] font-bold leading-9">Welcome back</h1>
      <p className="mt-1.5 text-muted-foreground">Sign in to track your reports and applications.</p>
      <LoginForm next={next} demo={process.env.PAWMAP_DEMO === "1" ? DEMO : null} supportEmail={settings.contactEmail} />
      {settings.registrationOpen && (
        <p className="mt-6 border-t border-border pt-5 text-center text-sm text-muted-foreground">
          New to PawMap PH?{" "}
          <Link href={next ? `/register?next=${encodeURIComponent(next)}` : "/register"} className="link-grow font-medium text-primary">
            Create an account
          </Link>
        </p>
      )}
    </div>
  );
}
