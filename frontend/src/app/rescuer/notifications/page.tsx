import type { Metadata } from "next";
import { NotificationInbox } from "@/components/shared/notification-inbox";
import { PageHeader } from "@/components/ui/layout-bits";
import { requireRole } from "@/services/auth";

export const metadata: Metadata = { title: "Notifications" };

export default async function RescuerNotifications({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requireRole("rescuer");
  const page = Math.max(1, Number((await searchParams).page) || 1);
  return (
    <div className="mx-auto max-w-3xl animate-fade-in">
      <PageHeader title="Notifications" description="New assignments, notes from reporters and messages from coordinators." />
      <NotificationInbox page={page} basePath="/rescuer/notifications" />
    </div>
  );
}
