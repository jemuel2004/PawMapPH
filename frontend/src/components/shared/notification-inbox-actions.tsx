"use client";

import { CheckCheck, Trash } from "lucide-react";
import { useTransition } from "react";
import { deleteReadNotifications, markAllNotificationsRead } from "@/actions/account";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toastResult } from "@/utils/toast";

export function InboxActions({ hasUnread, hasRead }: { hasUnread: boolean; hasRead: boolean }) {
  const [pending, start] = useTransition();
  return (
    <div className="flex gap-2">
      {hasUnread && (
        <Button variant="secondary" size="sm" loading={pending} onClick={() => start(async () => toastResult(await markAllNotificationsRead()))}>
          {!pending && <CheckCheck />} Mark all as read
        </Button>
      )}
      {hasRead && (
        <ConfirmDialog
          trigger={<Button variant="ghost" size="sm"><Trash /> Clear read</Button>}
          title="Clear read notifications?"
          description="Read notifications are deleted. Unread ones stay."
          confirmLabel="Clear"
          tone="danger"
          onConfirm={deleteReadNotifications}
        />
      )}
    </div>
  );
}
