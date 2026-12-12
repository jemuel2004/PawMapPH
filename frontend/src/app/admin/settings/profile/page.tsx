import type { Metadata } from "next";
import { formatDate } from "@pawmap/shared/format";
import { EmailForm, ProfileForm, type AccountSecurity } from "@/app/(site)/account/profile/forms";
import { ProfileHero } from "@/components/shared/profile-hero";
import { Panel } from "@/components/ui/layout-bits";
import { api } from "@/services/api-client";
import { requireUser } from "@/services/auth";

type Profile = {
  details: { notify_email: boolean; created_at: Date; last_login_at: Date | null };
  security: AccountSecurity;
};

export const metadata: Metadata = { title: "My profile" };

export default async function MyProfile() {
  const user = await requireUser();
  const { details, security } = await api<Profile>("/api/account/profile");
  return (
    <div className="space-y-5">
      <ProfileHero name={user.fullName} email={user.email} role={user.roleName} avatarUrl={user.avatarUrl} since={formatDate(details.created_at)} />
      <Panel title="Personal details" description="How you appear to the team, and where to reach you.">
        <ProfileForm fullName={user.fullName} email={user.email} phone={user.phone ?? ""} notifyEmail={details.notify_email} canChangeEmail={user.role === "admin"} emailsWork={security.emailsWork} />
      </Panel>
      {user.role === "admin" && (
        <Panel title="Sign-in email" description="Confirm a new address with your current password.">
          <EmailForm email={user.email} pending={security.pending?.purpose === "email_change" ? security.pending : null} />
        </Panel>
      )}
    </div>
  );
}
