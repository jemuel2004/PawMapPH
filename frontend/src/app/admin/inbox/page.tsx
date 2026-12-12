import type { Metadata } from "next";
import { NotificationInbox } from "@/components/shared/notification-inbox";
import { PageHeader } from "@/components/ui/layout-bits";
import { requireRole } from "@/services/auth";

export const metadata: Metadata = { title: "My notifications" };

export default async function AdminInbox({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requireRole("admin", "staff");
  const page = Math.max(1, Number((await searchParams).page) || 1);
  return (
    <div className="mx-auto max-w-3xl animate-fade-in">
      <PageHeader title="My notifications" />
      <NotificationInbox page={page} basePath="/admin/inbox" />
    </div>
  );
}
