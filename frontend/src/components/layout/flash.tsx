"use client";

import { useEffect } from "react";
import { toast } from "@/utils/toast";

const KEY = "pawmap:flash";

/** Leaves a message for the next page to show (e.g. "signed out", shown after the redirect home). */
export function setFlash(message: string) {
  try {
    sessionStorage.setItem(KEY, message);
  } catch {
    // Storage unavailable (private mode): the message is simply not shown.
  }
}

/**
 * Shows the message left by the previous page, once. It checks when the page
 * frame appears and again whenever the visitor signs in or out, because
 * signing out from a public page keeps the same frame on screen.
 */
export function Flash({ signedIn }: { signedIn: boolean }) {
  useEffect(() => {
    try {
      const message = sessionStorage.getItem(KEY);
      if (!message) return;
      sessionStorage.removeItem(KEY);
      toast.success(message);
    } catch {
      // Nothing to show.
    }
  }, [signedIn]);
  return null;
}
