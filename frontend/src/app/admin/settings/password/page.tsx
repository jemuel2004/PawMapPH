import type { Metadata } from "next";
import { KeyRound } from "lucide-react";
import { PasswordForm, SessionsPanel, SignInCodes, type AccountSecurity, type Session } from "@/app/(site)/account/profile/forms";
import { SettingsHeading } from "@/components/layout/settings-nav";
import { Panel } from "@/components/ui/layout-bits";
import { api } from "@/services/api-client";
import { requireUser } from "@/services/auth";

type Profile = { sessions: Session[]; security: AccountSecurity };

export const metadata: Metadata = { title: "Password and sign-in" };

export default async function PasswordAndSignIn() {
  const user = await requireUser();
  const { sessions, security } = await api<Profile>("/api/account/profile");
  return (
    <div className="space-y-5">
      <SettingsHeading icon={KeyRound} tone="amber" title="Password & sign-in" description="Keep your account yours." />
      <Panel title="Change password" description="Other devices are signed out; this one stays signed in.">
        <PasswordForm mustChange={user.mustChangePassword} />
      </Panel>
      <Panel title="Sign-in codes" description="A second step by email after your password.">
        <SignInCodes email={user.email} security={security} />
      </Panel>
      <SessionsPanel sessions={sessions} />
    </div>
  );
}
