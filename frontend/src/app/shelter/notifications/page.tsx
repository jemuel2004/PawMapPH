import type { Metadata } from "next";
import { NotificationInbox } from "@/components/shared/notification-inbox";
import { PageHeader } from "@/components/ui/layout-bits";
import { requireRole } from "@/services/auth";

export const metadata: Metadata = { title: "Notifications" };

export default async function ShelterNotifications({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requireRole("shelter_manager");
  const page = Math.max(1, Number((await searchParams).page) || 1);
  return (
    <div className="mx-auto max-w-3xl animate-fade-in">
      <PageHeader title="Notifications" description="New applications, verification updates and messages from the PawMap team." />
      <NotificationInbox page={page} basePath="/shelter/notifications" />
    </div>
  );
}
