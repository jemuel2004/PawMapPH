"use client";

import { LoaderCircle, LogOut } from "lucide-react";
import { useTransition } from "react";
import { logoutAction } from "@/actions/auth";
import { DropdownMenuItem } from "@/components/ui/menu";
import { setFlash } from "./flash";

/**
 * Sign out from the account menu. A <form> inside the menu can't be used:
 * selecting an item closes the menu and removes the form before the browser
 * submits it, so the action is started directly and the menu stays open
 * (showing progress) until the redirect. The home page then confirms it with
 * a toast (flash.tsx).
 */
export function SignOutMenuItem() {
  const [pending, start] = useTransition();
  return (
    <DropdownMenuItem
      icon={pending ? <LoaderCircle className="animate-spin" /> : <LogOut />}
      aria-disabled={pending || undefined}
      onSelect={(e) => {
        e.preventDefault();
        if (pending) return;
        setFlash("You're signed out. See you soon!");
        start(() => logoutAction());
      }}
    >
      {pending ? "Signing out…" : "Sign out"}
    </DropdownMenuItem>
  );
}
