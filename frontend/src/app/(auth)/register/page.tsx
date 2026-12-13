import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { safeNextPath } from "@pawmap/shared/redirects";
import { getCurrentUser } from "@/services/auth";
import { getPublicSettings } from "@/services/settings";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Create an account" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  // Same destination the form uses, so a signed-in visitor isn't sent somewhere else.
  if (await getCurrentUser()) redirect(safeNextPath(next) ?? "/account");
  const settings = await getPublicSettings();

  return (
    // relative + overflow-hidden: the success state covers the whole card (auth-bits.tsx).
    <div className="relative overflow-hidden rounded-3xl border border-border/70 bg-surface/90 p-6 shadow-2xl backdrop-blur-xl sm:p-8">
      <h1 className="text-[1.75rem] font-bold leading-9">Create an account</h1>
      <p className="mt-1.5 text-muted-foreground">Free, and it takes about a minute.</p>
      {settings.registrationOpen ? (
        <RegisterForm next={next} />
      ) : (
        <p className="mt-6 rounded-xl bg-warning-soft p-4 text-sm text-warning-foreground">
          New sign-ups are paused right now. Please check back later.
        </p>
      )}
      <p className="mt-6 border-t border-border pt-5 text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"} className="link-grow font-medium text-primary">
          Sign in
        </Link>
      </p>
    </div>
  );
}
