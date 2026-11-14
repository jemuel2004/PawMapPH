"use client";

import { CircleQuestionMark, TriangleAlert } from "lucide-react";
import { useState, useTransition, type ReactNode } from "react";
import { Button } from "./button";
import { Dialog, DialogContent, DialogTrigger } from "./dialog";
import { toastResult } from "@/utils/toast";

type Result = { ok: boolean; message?: string };

/**
 * Asks before a destructive or important action, runs it, shows a toast with
 * the real result, and keeps the dialog open (with the error) if it fails.
 */
export function ConfirmDialog({
  trigger,
  title,
  description,
  confirmLabel = "Confirm",
  tone = "primary",
  onConfirm,
  successMessage,
  children,
  open: controlledOpen,
  onOpenChange,
}: {
  /** Omit when the dialog is opened from elsewhere (e.g. a menu item) via `open`. */
  trigger?: ReactNode;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  tone?: "primary" | "danger";
  onConfirm: () => Promise<Result | void>;
  successMessage?: string;
  children?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (o: boolean) => {
    if (controlledOpen === undefined) setInternalOpen(o);
    onOpenChange?.(o);
  };
  const [pending, startTransition] = useTransition();

  const run = () =>
    startTransition(async () => {
      try {
        const result = (await onConfirm()) ?? { ok: true };
        toastResult(result, successMessage);
        if (result.ok) setOpen(false);
      } catch {
        toastResult({ ok: false, message: "We couldn't reach the server. Check your connection and try again." });
      }
    });

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent
        size="sm"
        title={title}
        description={description}
        icon={tone === "danger" ? <TriangleAlert /> : <CircleQuestionMark />}
        tone={tone}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button variant={tone === "danger" ? "danger" : "primary"} onClick={run} loading={pending}>
              {confirmLabel}
            </Button>
          </>
        }
      >
        {children}
      </DialogContent>
    </Dialog>
  );
}
