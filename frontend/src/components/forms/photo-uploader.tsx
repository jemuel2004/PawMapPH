"use client";

import { Check, ImagePlus, LoaderCircle, RotateCcw, Star, Upload, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useId, useRef, useState, type DragEvent } from "react";
import { toast } from "@/utils/toast";
import { cn } from "@/utils";

type Item = {
  key: string;
  file?: File;
  preview: string;
  progress: number;
  status: "uploading" | "done" | "error";
  id?: string;
  error?: string;
};

const ACCEPT = "image/jpeg,image/png,image/webp";
const MAX_MB = 10;
const SPRING = { type: "spring", stiffness: 520, damping: 40 } as const;

function upload(file: File, entity: string, onProgress: (p: number) => void) {
  return new Promise<{ id: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const fd = new FormData();
    fd.append("file", file);
    fd.append("entity", entity);
    xhr.open("POST", "/api/uploads");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      let body: { id?: string; error?: string } = {};
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        // non-JSON error page
      }
      if (xhr.status >= 200 && xhr.status < 300 && body.id) resolve({ id: body.id });
      else reject(new Error(body.error ?? "Upload failed. Please try again."));
    };
    xhr.onerror = () => reject(new Error("Upload failed. Check your connection."));
    xhr.send(fd);
  });
}

const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer.types).includes("Files");

/**
 * Uploads photos as soon as they are chosen or dropped (with progress), then
 * submits only their ids with the form as `name[]`, in the order shown. With
 * `cover`, the first photo is the main one: drag photos to reorder them, or
 * use the star. Photos are resized and stripped of location metadata on the
 * server.
 */
export function PhotoUploader({
  entity,
  name = "photoIds",
  max = 5,
  existing = [],
  onBusyChange,
  label = "Add photos",
  cover = false,
}: {
  entity: string;
  name?: string;
  max?: number;
  existing?: { id: string; url: string }[];
  onBusyChange?: (busy: boolean) => void;
  label?: string;
  /** The first photo is the one shown on cards and lists; lets people choose it. */
  cover?: boolean;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>(() =>
    existing.map((e) => ({ key: e.id, preview: e.url, progress: 1, status: "done" as const, id: e.id })),
  );
  // Files dragged in from outside, and the photo being dragged to a new position.
  const [fileDrag, setFileDrag] = useState(false);
  const fileDragDepth = useRef(0);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const lastMove = useRef(0);

  const busy = items.some((i) => i.status === "uploading");
  useEffect(() => onBusyChange?.(busy), [busy, onBusyChange]);
  useEffect(
    () => () => items.forEach((i) => i.file && URL.revokeObjectURL(i.preview)),
    // revoke object URLs only on unmount
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const start = useCallback(
    (item: Item) => {
      if (!item.file) return;
      upload(item.file, entity, (p) => setItems((list) => list.map((i) => (i.key === item.key ? { ...i, progress: p } : i))))
        .then(({ id }) => setItems((list) => list.map((i) => (i.key === item.key ? { ...i, status: "done", progress: 1, id } : i))))
        .catch((err: Error) => {
          setItems((list) => list.map((i) => (i.key === item.key ? { ...i, status: "error", error: err.message } : i)));
          toast.error(err.message);
        });
    },
    [entity],
  );

  const addFiles = (files: FileList | File[]) => {
    const room = max - items.length;
    const list = Array.from(files);
    if (list.length > room) toast.warning(`You can add up to ${max} photos.`, { description: room > 0 ? `Only the first ${room} were added.` : undefined });
    const accepted: Item[] = [];
    for (const file of list.slice(0, Math.max(0, room))) {
      if (!ACCEPT.split(",").includes(file.type)) {
        toast.error(`${file.name} isn't a JPG, PNG or WebP image.`);
        continue;
      }
      if (file.size > MAX_MB * 1024 * 1024) {
        toast.error(`${file.name} is larger than ${MAX_MB} MB.`);
        continue;
      }
      accepted.push({ key: `${file.name}-${file.size}-${Math.random()}`, file, preview: URL.createObjectURL(file), progress: 0, status: "uploading" });
    }
    if (!accepted.length) return;
    setItems((prev) => [...prev, ...accepted]);
    accepted.forEach(start);
  };

  const remove = async (item: Item) => {
    setItems((list) => list.filter((i) => i.key !== item.key));
    if (item.file) URL.revokeObjectURL(item.preview);
    // Unattached uploads can be deleted right away; attached ones are removed on save.
    if (item.id && item.file) fetch(`/api/uploads/${item.id}`, { method: "DELETE" }).catch(() => {});
  };

  const retry = (item: Item) => {
    setItems((list) => list.map((i) => (i.key === item.key ? { ...i, status: "uploading", progress: 0, error: undefined } : i)));
    start({ ...item, status: "uploading" });
  };

  /** Moves the photo `key` to where `toKey` is (or to the front). */
  const move = (key: string, toKey: string | null) =>
    setItems((list) => {
      const from = list.findIndex((i) => i.key === key);
      const to = toKey === null ? 0 : list.findIndex((i) => i.key === toKey);
      if (from < 0 || to < 0 || from === to) return list;
      const next = list.slice();
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    });

  const sortable = cover && items.length > 1;

  return (
    <div
      className="relative"
      onDragEnter={(e) => {
        if (!hasFiles(e)) return;
        fileDragDepth.current++;
        setFileDrag(true);
      }}
      onDragOver={(e) => hasFiles(e) && e.preventDefault()}
      onDragLeave={(e) => {
        if (hasFiles(e) && --fileDragDepth.current <= 0) {
          fileDragDepth.current = 0;
          setFileDrag(false);
        }
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        fileDragDepth.current = 0;
        setFileDrag(false);
        addFiles(e.dataTransfer.files);
      }}
    >
      <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">
        <AnimatePresence initial={false} mode="popLayout">
          {items.map((item, index) => {
            const draggable = sortable && item.status === "done";
            return (
              // The motion wrapper animates position (layout), entrance and exit; the inner
              // element takes the browser's own drag events, which Motion doesn't pass through.
              <motion.div
                key={item.key}
                layout
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                transition={SPRING}
                className="aspect-square"
              >
                <div
                  draggable={draggable}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", item.key);
                    setDragKey(item.key);
                  }}
                  onDragEnter={() => {
                    // Photos slide aside as the dragged one passes; the pause stops them swapping back mid-slide.
                    if (!dragKey || dragKey === item.key || Date.now() - lastMove.current < 260) return;
                    lastMove.current = Date.now();
                    move(dragKey, item.key);
                  }}
                  onDragOver={(e) => dragKey && e.preventDefault()}
                  onDrop={(e) => dragKey && e.preventDefault()}
                  onDragEnd={() => setDragKey(null)}
                  className={cn(
                    "group relative size-full overflow-hidden rounded-xl border border-border bg-surface-sunken transition-[opacity,box-shadow,scale] duration-150",
                    draggable && "cursor-grab active:cursor-grabbing",
                    dragKey === item.key && "scale-95 opacity-40 ring-2 ring-primary",
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.preview} alt="" draggable={false} className={cn("size-full object-cover transition-opacity duration-300", item.status !== "done" && "opacity-55")} />
                  {item.status === "uploading" && (
                    <>
                      <LoaderCircle className="absolute left-1/2 top-1/2 size-6 -translate-x-1/2 -translate-y-1/2 animate-spin text-white drop-shadow" />
                      <div className="absolute inset-x-2 bottom-2 h-1.5 overflow-hidden rounded-full bg-black/35" role="progressbar" aria-valuenow={Math.round(item.progress * 100)} aria-label="Upload progress">
                        <div className="h-full rounded-full bg-white transition-[width] duration-200 ease-out" style={{ width: `${Math.max(8, item.progress * 100)}%` }} />
                      </div>
                    </>
                  )}
                  {/* A check that pops in when an upload finishes, then fades away. */}
                  {item.status === "done" && item.file && (
                    <span className="pointer-events-none absolute left-1/2 top-1/2 flex size-9 -translate-x-1/2 -translate-y-1/2 animate-confirm items-center justify-center rounded-full bg-success text-white shadow-md" aria-hidden>
                      <Check className="size-5" strokeWidth={3} />
                    </span>
                  )}
                  {item.status === "error" && (
                    <button
                      type="button"
                      onClick={() => retry(item)}
                      className="absolute inset-0 flex animate-fade-in flex-col items-center justify-center gap-1 bg-danger/75 text-xs font-semibold text-white"
                      aria-label="Upload failed. Retry"
                    >
                      <RotateCcw className="size-5" /> Retry
                    </button>
                  )}
                  {cover && index === 0 && item.status === "done" && (
                    <span className="pointer-events-none absolute bottom-1.5 left-1.5 flex animate-scale-in items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-2xs font-semibold text-white">
                      <Star className="size-3 fill-current" aria-hidden /> Main
                    </span>
                  )}
                  {cover && index > 0 && item.status === "done" && (
                    <button
                      type="button"
                      onClick={() => move(item.key, null)}
                      className="absolute left-1.5 top-1.5 rounded-full bg-black/60 p-1.5 text-white opacity-0 transition-[opacity,background-color] duration-150 hover:bg-black/80 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-90"
                      aria-label="Make this the main photo"
                      title="Make this the main photo"
                    >
                      <Star className="size-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => remove(item)}
                    className="absolute right-1.5 top-1.5 rounded-full bg-black/60 p-1.5 text-white transition-colors duration-150 hover:bg-black/80"
                    aria-label="Remove photo"
                  >
                    <X className="size-3.5" />
                  </button>
                  {item.status === "done" && item.id && <input type="hidden" name={`${name}[]`} value={item.id} />}
                </div>
              </motion.div>
            );
          })}
          {items.length < max && (
            <motion.label
              key="add"
              layout
              transition={SPRING}
              htmlFor={inputId}
              className="group flex aspect-square cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-border-strong text-center text-xs font-medium text-muted-foreground transition-colors duration-150 hover:border-primary hover:bg-primary-soft hover:text-primary-soft-foreground"
            >
              <ImagePlus className="size-6 transition-transform duration-200 ease-out group-hover:-translate-y-0.5 group-hover:scale-110" aria-hidden />
              <span>{label}</span>
            </motion.label>
          )}
        </AnimatePresence>
      </div>

      {/* Shown while files are dragged over the uploader. */}
      {fileDrag && (
        <div className="pointer-events-none absolute -inset-2 z-10 flex animate-scale-in flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary bg-primary-soft/95 text-sm font-semibold text-primary-soft-foreground">
          <Upload className="size-7 animate-float" aria-hidden />
          {items.length < max ? "Drop photos to upload" : `You already have ${max} photos`}
        </div>
      )}

      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={ACCEPT}
        multiple
        className="sr-only"
        onChange={(e) => {
          if (e.target.files) addFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <p className="mt-2 text-xs text-muted-foreground">
        Up to {max} photos, JPG, PNG or WebP, {MAX_MB} MB each.{sortable ? " Drag to reorder; the first one is the main photo." : ""} Location data is removed automatically.
      </p>
    </div>
  );
}
