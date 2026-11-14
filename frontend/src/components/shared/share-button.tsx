"use client";

import Link from "next/link";
import { ArrowLeft, Check, Link2, Mail, Share2 } from "lucide-react";
import { useState } from "react";
import { buttonClass } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/menu";
import { toast } from "@/utils/toast";

/**
 * Shares the page being viewed. Phones get their own share sheet (Messenger,
 * Viber, SMS…); elsewhere a small menu offers copying the link, Facebook and
 * email. Lost-pet posts travel fastest when they are easy to pass on.
 */
export function ShareButton({ title, text }: { title: string; text?: string }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const onOpenChange = (next: boolean) => {
    // On touch devices, hand over to the system share sheet instead of opening the menu.
    if (next && typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
      navigator.share({ title, text, url: window.location.href }).catch(() => {});
      return;
    }
    setOpen(next);
    if (next) setCopied(false);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy the link. Copy it from the address bar instead.");
    }
  };

  const row = "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors duration-150 hover:bg-surface-muted";
  // Built on click: the address is only known in the browser.
  const openShare = (build: (url: string) => string) => () => {
    window.open(build(encodeURIComponent(window.location.href)), "_blank", "noopener,noreferrer");
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger className={buttonClass("secondary", "sm")}>
        <Share2 /> Share
      </PopoverTrigger>
      <PopoverContent align="end" className="w-60 p-1.5">
        <button type="button" onClick={copy} className={row}>
          {copied ? <Check className="size-4 animate-pop text-success" /> : <Link2 className="size-4 text-muted-foreground" />}
          {copied ? "Copied" : "Copy link"}
        </button>
        <button type="button" onClick={openShare((u) => `https://www.facebook.com/sharer/sharer.php?u=${u}`)} className={row}>
          <span className="flex size-4 items-center justify-center rounded-full bg-info text-[10px] font-bold leading-none text-white" aria-hidden>f</span>
          Share on Facebook
        </button>
        <button type="button" onClick={openShare((u) => `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(text ? `${text}\n\n` : "")}${u}`)} className={row}>
          <Mail className="size-4 text-muted-foreground" /> Send by email
        </button>
      </PopoverContent>
    </Popover>
  );
}

/** The row above a detail page's title: where you came from, and a way to pass the page on. */
export function DetailTop({ href, label, share, shareText }: { href: string; label: string; share?: string; shareText?: string }) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-3">
      <Link href={href} className="group -ml-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-muted-foreground transition-colors duration-150 hover:bg-surface-muted hover:text-foreground">
        <ArrowLeft className="size-4 transition-transform duration-200 ease-out group-hover:-translate-x-0.5" aria-hidden /> {label}
      </Link>
      {share && <ShareButton title={share} text={shareText} />}
    </div>
  );
}
