import type { Metadata } from "next";
import { NotificationInbox } from "@/components/shared/notification-inbox";
import { requireUser } from "@/services/auth";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requireUser();
  const page = Math.max(1, Number((await searchParams).page) || 1);
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="mb-6 text-3xl font-bold sm:text-4xl">Notifications</h1>
      <NotificationInbox page={page} basePath="/notifications" />
    </div>
  );
}
