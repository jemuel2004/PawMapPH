"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { Avatar } from "@/components/ui/layout-bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { BrandMark } from "@/components/shared/brand";
import { toast } from "@/utils/toast";
import { cn } from "@/utils";
import { RoundCropper, type RoundCropperHandle } from "./round-cropper";

const MAX_INPUT_BYTES = 25 * 1024 * 1024;

type Kind = "avatar" | "logo";

const TEXT: Record<Kind, { choose: string; change: string; remove: string; title: string; hint: string }> = {
  avatar: {
    choose: "Add photo",
    change: "Change photo",
    remove: "Remove",
    title: "Profile photo",
    hint: "Drag to position, pinch or scroll to zoom. Your photo appears in a circle across PawMap.",
  },
  logo: {
    choose: "Upload logo",
    change: "Change logo",
    remove: "Use the built-in logo",
    title: "Site logo",
    hint: "Drag to position, pinch or scroll to zoom. The logo appears in a circle in the header, footer and dashboards.",
  },
};

/** What a custom layout gets to show its own photo buttons. */
export type PhotoControls = { open: () => void; remove: () => void; removing: boolean; hasPhoto: boolean; label: string; removeLabel: string };

/**
 * A round photo (profile picture or site logo) with an Instagram-style crop
 * dialog. Saves through `endpoint` (POST the image, DELETE to remove).
 * Pass `render` to lay out the photo and its buttons yourself; the dialog stays the same.
 */
export function PhotoEditor({ kind, endpoint, currentUrl, name, render }: {
  kind: Kind; endpoint: string; currentUrl: string | null; name: string; render?: (controls: PhotoControls) => ReactNode;
}) {
  const router = useRouter();
  const t = TEXT[kind];
  const [open, setOpen] = useState(false);
  const [src, setSrc] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const cropper = useRef<RoundCropperHandle>(null);
  const input = useRef<HTMLInputElement>(null);

  // Object URLs hold the whole file in memory; release each one when it's replaced.
  useEffect(() => () => void (src && URL.revokeObjectURL(src)), [src]);

  const choose = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Choose an image file (JPG, PNG or WebP).");
    if (file.size > MAX_INPUT_BYTES) return toast.error("That image is larger than 25 MB.", { description: "Choose a smaller photo." });
    setSrc(URL.createObjectURL(file));
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    choose(e.dataTransfer.files?.[0]);
  };

  const close = (next: boolean) => {
    setOpen(next);
    if (!next) setSrc(null);
  };

  const save = async () => {
    if (!cropper.current) return;
    setSaving(true);
    try {
      const blob = await cropper.current.toBlob();
      const body = new FormData();
      body.append("file", new File([blob], blob.type === "image/png" ? "photo.png" : "photo.webp", { type: blob.type }));
      const res = await fetch(endpoint, { method: "POST", body });
      const result = (await res.json().catch(() => null)) as { ok?: boolean; message?: string; error?: string } | null;
      if (!res.ok || !result?.ok) throw new Error(result?.message ?? result?.error ?? "The photo couldn't be saved.");
      toast.success(result.message ?? "Saved.");
      close(false);
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message || "The photo couldn't be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setRemoving(true);
    try {
      const res = await fetch(endpoint, { method: "DELETE" });
      const result = (await res.json().catch(() => null)) as { ok?: boolean; message?: string; error?: string } | null;
      if (!res.ok || !result?.ok) throw new Error(result?.message ?? result?.error ?? "It couldn't be removed.");
      toast.success(result.message ?? "Removed.");
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setRemoving(false);
    }
  };

  const dialog = (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent
        title={t.title}
        description={src ? t.hint : "JPG, PNG or WebP. You'll crop it to a circle next."}
        footer={
          <>
            <Button variant="ghost" onClick={() => close(false)} disabled={saving}>Cancel</Button>
            {src && <Button variant="ghost" onClick={() => input.current?.click()} disabled={saving}>Choose another</Button>}
            <Button onClick={save} loading={saving} disabled={!src}>Save</Button>
          </>
        }
      >
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/*" className="sr-only" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
        {src ? (
          <RoundCropper
            key={src}
            ref={cropper}
            src={src}
            onError={() => {
              toast.error("That image couldn't be opened.", { description: "Try a JPG or PNG photo." });
              setSrc(null);
            }}
          />
        ) : (
          <button
            type="button"
            onClick={() => input.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cn(
              "flex aspect-square w-full max-w-[320px] mx-auto flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 text-center transition-colors",
              dragging ? "border-primary bg-primary-soft/60" : "border-border-strong hover:border-primary hover:bg-surface-muted",
            )}
          >
            <span className="flex size-20 items-center justify-center rounded-full bg-surface-muted text-sm font-semibold text-muted-foreground">
              {kind === "avatar" ? "Photo" : "Logo"}
            </span>
            <span className="mt-4 text-sm font-medium">Choose a photo</span>
            <span className="mt-1 text-xs text-muted-foreground">or drag one here</span>
          </button>
        )}
      </DialogContent>
    </Dialog>
  );

  if (render) {
    return (
      <>
        {render({ open: () => setOpen(true), remove, removing, hasPhoto: !!currentUrl, label: currentUrl ? t.change : t.choose, removeLabel: t.remove })}
        {dialog}
      </>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-4">
      {kind === "avatar" ? (
        <Avatar name={name} src={currentUrl} size="xl" className="shadow-sm ring-4 ring-surface" />
      ) : (
        <span className="flex size-24 items-center justify-center rounded-full bg-surface-muted ring-4 ring-surface">
          <BrandMark src={currentUrl} className="size-20" />
        </span>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
          {currentUrl ? t.change : t.choose}
        </Button>
        {currentUrl && (
          <Button type="button" variant="ghost" onClick={remove} loading={removing}>
            {t.remove}
          </Button>
        )}
      </div>
      {dialog}
    </div>
  );
}
