import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/layout-bits";
import { requireRole } from "@/services/auth";
import { RescuerProfileForm } from "./profile-form";
import { api } from "@/services/api-client";
import { type RescuerProfile } from "@pawmap/shared/types";

type ProfilePage = {
  profile: RescuerProfile;
  account: { phone: string | null };
};

export const metadata: Metadata = { title: "Profile and availability" };

export default async function RescuerProfilePage() {
  const user = await requireRole("rescuer");
  const { profile, account } = await api<ProfilePage>("/api/rescuer/profile");
  return (
    <div className="mx-auto max-w-4xl animate-fade-in">
      <PageHeader
        title="Profile and availability"
        description={<>Coordinators use your base and coverage to pick the nearest rescuer. Change your email or password in <Link href="/account/profile" className="text-primary hover:underline">account settings</Link>.</>}
      />
      <RescuerProfileForm fullName={user.fullName} phone={account.phone} profile={profile} />
    </div>
  );
}
