import type { Metadata } from "next";
import { Panel } from "@/components/ui/layout-bits";
import { PhotoEditor } from "@/components/shared/photo-editor";
import { requireUser } from "@/services/auth";
import { formatDate } from "@pawmap/shared/format";
import { EmailForm, PasswordForm, ProfileForm, SessionsPanel, SignInCodes, type AccountSecurity, type Session } from "./forms";
import { api } from "@/services/api-client";

type Profile = {
  details: { notify_email: boolean; created_at: Date; last_login_at: Date | null };
  sessions: Session[];
  security: AccountSecurity;
};

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  const user = await requireUser();
  const { details, sessions, security } = await api<Profile>("/api/account/profile");

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-6">
        <Panel title="Profile photo" description="Shown in a circle next to your name across PawMap.">
          <PhotoEditor kind="avatar" endpoint="/api/account/photo" currentUrl={user.avatarUrl} name={user.fullName} />
        </Panel>
        <Panel title="Your details" description={`${user.roleName} · member since ${formatDate(details.created_at)}`}>
          <ProfileForm fullName={user.fullName} email={user.email} phone={user.phone ?? ""} notifyEmail={details.notify_email} canChangeEmail={user.role === "admin"} emailsWork={security.emailsWork} />
        </Panel>
        {user.role === "admin" && (
          <Panel title="Sign-in email" description="The address you sign in with. Confirm the change with your current password.">
            <EmailForm email={user.email} pending={security.pending?.purpose === "email_change" ? security.pending : null} />
          </Panel>
        )}
        <Panel title="Change password" description="You'll stay signed in here; other devices are signed out.">
          <PasswordForm mustChange={user.mustChangePassword} />
        </Panel>
        <Panel title="Sign-in codes" description="A second step when signing in, by email.">
          <SignInCodes email={user.email} security={security} />
        </Panel>
      </div>
      <SessionsPanel sessions={sessions} />
    </div>
  );
}
