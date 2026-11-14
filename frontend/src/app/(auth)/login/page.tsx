import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/services/auth";
import { ROLE_HOME } from "@pawmap/shared/constants";
import { safeNextPath } from "@pawmap/shared/redirects";
import { getPublicSettings } from "@/services/settings";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const user = await getCurrentUser();
  if (user) redirect(safeNextPath(next) ?? ROLE_HOME[user.role]);
  const settings = await getPublicSettings();

  return (
    // relative + overflow-hidden: the success state covers the whole card (auth-bits.tsx).
    <div className="rise relative overflow-hidden rounded-3xl border border-border bg-surface p-6 shadow-md sm:p-8">
      <h1 className="text-[1.75rem] font-bold leading-9">Welcome back</h1>
      <p className="mt-1.5 text-muted-foreground">Sign in to track your reports and applications.</p>
      <LoginForm next={next} demo={process.env.PAWMAP_DEMO === "1"} supportEmail={settings.contactEmail} />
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
