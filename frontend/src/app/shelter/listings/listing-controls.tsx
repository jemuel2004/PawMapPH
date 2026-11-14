"use client";

import { Ellipsis, Eye, Pause, Pencil, Send, X } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { setListingStatus } from "@/actions/shelter";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menu";
import { toastResult } from "@/utils/toast";

/** Row menu for a listing: edit, publish or pause, view publicly, close. */
export function ListingMenu({ id, name, status, publicVisible }: { id: number; name: string; status: string; publicVisible: boolean }) {
  const [pending, start] = useTransition();
  const [confirmClose, setConfirmClose] = useState(false);
  const run = (to: "published" | "paused") => start(async () => toastResult(await setListingStatus(id, to)));
  if (status === "closed") return null;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${name}'s listing`} disabled={pending}><Ellipsis /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem asChild><Link href={`/shelter/listings/${id}`}><Pencil /> Edit listing</Link></DropdownMenuItem>
          {status !== "published" && <DropdownMenuItem icon={<Send />} onSelect={() => run("published")}>Publish</DropdownMenuItem>}
          {status === "published" && <DropdownMenuItem icon={<Pause />} onSelect={() => run("paused")}>Pause applications</DropdownMenuItem>}
          {status === "published" && publicVisible && (
            <DropdownMenuItem asChild><Link href={`/adopt/${id}`} target="_blank"><Eye /> View public page</Link></DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem tone="danger" icon={<X />} onSelect={() => setConfirmClose(true)}>Close listing</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={confirmClose}
        onOpenChange={setConfirmClose}
        title={`Close ${name}'s listing?`}
        description="The listing is removed from the adoption page. Open applications stay open so you can finish reviewing them."
        confirmLabel="Close listing"
        tone="danger"
        onConfirm={() => setListingStatus(id, "closed")}
      />
    </>
  );
}
