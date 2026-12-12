"use client";

import { Camera, Mail, ShieldCheck, Upload } from "lucide-react";
import { Avatar } from "@/components/ui/layout-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PhotoEditor } from "./photo-editor";

/**
 * The top of a profile page: a coloured band, the person's photo with a camera button on it,
 * their name, address and role, and the photo buttons.
 */
export function ProfileHero({ name, email, role, avatarUrl, since }: { name: string; email: string; role: string; avatarUrl: string | null; since: string }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs" aria-label="Your profile">
      <div className="banner h-24 sm:h-28" aria-hidden />
      <PhotoEditor
        kind="avatar"
        endpoint="/api/account/photo"
        currentUrl={avatarUrl}
        name={name}
        render={({ open, remove, removing, hasPhoto, label, removeLabel }) => (
          <div className="flex flex-col gap-4 px-5 pb-5 sm:flex-row sm:items-start sm:gap-5 sm:px-6">
            <div className="relative -mt-12 w-fit shrink-0">
              <Avatar name={name} src={avatarUrl} size="xl" className="shadow-md ring-4 ring-surface" />
              <button
                type="button"
                onClick={open}
                className="absolute bottom-0.5 right-0.5 flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md ring-2 ring-surface transition-transform hover:scale-105"
                aria-label={label}
              >
                <Camera className="size-4" aria-hidden />
              </button>
            </div>
            <div className="min-w-0 flex-1 sm:pt-3">
              <h2 className="truncate font-display text-xl font-semibold text-foreground">{name}</h2>
              <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
                <Mail className="size-3.5 shrink-0" aria-hidden />
                <span className="truncate">{email}</span>
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Badge tone="primary" icon={<ShieldCheck aria-hidden />}>{role}</Badge>
                <span className="text-xs text-subtle-foreground">Member since {since}</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 sm:pt-5">
              {hasPhoto && (
                <Button type="button" variant="ghost" onClick={remove} loading={removing}>{removeLabel}</Button>
              )}
              <Button type="button" variant="secondary" onClick={open}>
                <Upload aria-hidden /> {hasPhoto ? "Change photo" : "Upload photo"}
              </Button>
            </div>
          </div>
        )}
      />
    </section>
  );
}
