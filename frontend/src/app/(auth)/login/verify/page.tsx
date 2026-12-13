import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ROLE_HOME } from "@pawmap/shared/constants";
import type { CodeChallenge } from "@pawmap/shared/types";
import { api } from "@/services/api-client";
import { getCurrentUser } from "@/services/auth";
import { VerifyForm } from "./verify-form";

export const metadata: Metadata = { title: "Enter your code" };

/** Second step of signing in: the code from the email. Only shown after the right password. */
export default async function VerifyPage() {
  const user = await getCurrentUser();
  if (user) redirect(ROLE_HOME[user.role]);
  const { challenge } = await api<{ challenge: CodeChallenge | null }>("/api/auth/challenge");
  if (!challenge) redirect("/login");

  return (
    <div className="relative overflow-hidden rounded-3xl border border-border/70 bg-surface/90 p-6 shadow-2xl backdrop-blur-xl sm:p-8">
      <h1 className="text-[1.75rem] font-bold leading-9">Check your email</h1>
      <p className="mt-1.5 text-muted-foreground">One more step: enter the code we just sent, so we know it&apos;s you.</p>
      <VerifyForm challenge={challenge} />
    </div>
  );
}
