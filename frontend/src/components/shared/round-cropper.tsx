"use client";

import { Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type Ref } from "react";
import { cn } from "@/utils";

/** How far in the user may zoom, relative to the smallest zoom that fills the circle. */
const MAX_ZOOM = 6;

/**
 * The crop, independent of how big the crop frame is on screen: the zoom
 * (1 = the image's short side just fills the circle) and the image pixel that
 * sits at the centre of the circle.
 */
type Crop = { zoom: number; cx: number; cy: number };
type Size = { w: number; h: number };

function clampCrop(c: Crop, img: Size): Crop {
  const zoom = Math.min(Math.max(c.zoom, 1), MAX_ZOOM);
  const half = Math.min(img.w, img.h) / (2 * zoom);
  return {
    zoom,
    cx: Math.min(Math.max(c.cx, half), img.w - half),
    cy: Math.min(Math.max(c.cy, half), img.h - half),
  };
}

/** Renders the crop at outSize × outSize, stepping down in halves so large photos stay crisp. */
export async function renderCrop(img: HTMLImageElement, crop: Crop, natural: Size, outSize = 1024): Promise<Blob> {
  const side = Math.min(natural.w, natural.h) / crop.zoom;
  let source: CanvasImageSource = img;
  let sx = crop.cx - side / 2;
  let sy = crop.cy - side / 2;
  let sSide = side;
  while (sSide > outSize * 2) {
    const half = Math.round(sSide / 2);
    const step = document.createElement("canvas");
    step.width = step.height = half;
    const ctx = step.getContext("2d")!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, sx, sy, sSide, sSide, 0, 0, half, half);
    source = step;
    sx = 0;
    sy = 0;
    sSide = half;
  }
  const out = document.createElement("canvas");
  out.width = out.height = outSize;
  const ctx = out.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, sx, sy, sSide, sSide, 0, 0, outSize, outSize);
  // WebP keeps uploads small; browsers that can't encode it fall back to lossless PNG.
  const type = out.toDataURL("image/webp").startsWith("data:image/webp") ? "image/webp" : "image/png";
  return new Promise((resolve, reject) =>
    out.toBlob((b) => (b ? resolve(b) : reject(new Error("The cropped image couldn't be created."))), type, 0.95),
  );
}

/**
 * Instagram-style round crop: drag to move, pinch or scroll to zoom, or use the
 * slider and the keyboard (arrows move, + and - zoom, 0 resets). A rule-of-thirds
 * grid shows while adjusting. The ref's toBlob() renders the crop for upload.
 */
export type RoundCropperHandle = { toBlob: () => Promise<Blob> };

export function RoundCropper({
  src,
  ref,
  onError,
  className,
}: {
  src: string;
  ref?: Ref<RoundCropperHandle>;
  onError?: () => void;
  className?: string;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [frame, setFrame] = useState(0);
  const [natural, setNatural] = useState<Size | null>(null);
  const [crop, setCrop] = useState<Crop | null>(null);
  const [adjusting, setAdjusting] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  // The frame follows the dialog's width.
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setFrame(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const current = useMemo(() => (natural ? (crop ?? { zoom: 1, cx: natural.w / 2, cy: natural.h / 2 }) : null), [natural, crop]);
  const scale = natural && frame ? (frame / Math.min(natural.w, natural.h)) * (current?.zoom ?? 1) : 1;

  useImperativeHandle(ref, () => ({
    toBlob: () => {
      if (!natural || !current || !imgRef.current) return Promise.reject(new Error("The photo hasn't loaded yet."));
      return renderCrop(imgRef.current, current, natural);
    },
  }), [natural, current]);

  const update = useCallback(
    (fn: (c: Crop) => Crop) => {
      if (!natural) return;
      setCrop((c) => clampCrop(fn(c ?? { zoom: 1, cx: natural.w / 2, cy: natural.h / 2 }), natural));
    },
    [natural],
  );

  /** Zooms keeping the image point under (px, py), in frame pixels, where it is. */
  const zoomAt = useCallback(
    (nextZoom: (zoom: number) => number, px: number, py: number) => {
      if (!natural || !frame) return;
      update((c) => {
        const s = (frame / Math.min(natural.w, natural.h)) * c.zoom;
        const zoom = Math.min(Math.max(nextZoom(c.zoom), 1), MAX_ZOOM);
        const s2 = (frame / Math.min(natural.w, natural.h)) * zoom;
        const ix = c.cx + (px - frame / 2) / s;
        const iy = c.cy + (py - frame / 2) / s;
        return { zoom, cx: ix - (px - frame / 2) / s2, cy: iy - (py - frame / 2) / s2 };
      });
    },
    [natural, frame, update],
  );

  // Wheel and trackpad pinch zoom (a native listener, so the page doesn't scroll).
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      zoomAt((z) => z * factor, e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const local = (e: PointerEvent) => {
    const r = frameRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!natural) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    setAdjusting(true);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const map = pointers.current;
    const prev = map.get(e.pointerId);
    if (!prev || !natural || !frame) return;
    const next = local(e);
    if (map.size === 1) {
      update((c) => {
        const s = (frame / Math.min(natural.w, natural.h)) * c.zoom;
        return { ...c, cx: c.cx - (next.x - prev.x) / s, cy: c.cy - (next.y - prev.y) / s };
      });
    } else if (map.size === 2) {
      const other = [...map.entries()].find(([id]) => id !== e.pointerId)![1];
      const before = Math.hypot(prev.x - other.x, prev.y - other.y);
      const after = Math.hypot(next.x - other.x, next.y - other.y);
      if (before > 0) {
        const mid = { x: (next.x + other.x) / 2, y: (next.y + other.y) / 2 };
        zoomAt((z) => z * (after / before), mid.x, mid.y);
      }
    }
    map.set(e.pointerId, next);
  };

  const onPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) setAdjusting(false);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!natural || !frame) return;
    const step = e.shiftKey ? 40 : 10;
    const pan = (dx: number, dy: number) =>
      update((c) => {
        const s = (frame / Math.min(natural.w, natural.h)) * c.zoom;
        return { ...c, cx: c.cx - dx / s, cy: c.cy - dy / s };
      });
    const keys: Record<string, () => void> = {
      ArrowLeft: () => pan(step, 0),
      ArrowRight: () => pan(-step, 0),
      ArrowUp: () => pan(0, step),
      ArrowDown: () => pan(0, -step),
      "+": () => zoomAt((z) => z * 1.1, frame / 2, frame / 2),
      "=": () => zoomAt((z) => z * 1.1, frame / 2, frame / 2),
      "-": () => zoomAt((z) => z / 1.1, frame / 2, frame / 2),
      "0": () => setCrop(null),
    };
    const fn = keys[e.key];
    if (fn) {
      e.preventDefault();
      fn();
    }
  };

  // The slider is logarithmic, so each step feels like the same amount of zoom.
  const slider = Math.round((Math.log(current?.zoom ?? 1) / Math.log(MAX_ZOOM)) * 100);
  const setSlider = (v: number) => frame && zoomAt(() => Math.pow(MAX_ZOOM, v / 100), frame / 2, frame / 2);

  return (
    <div className={cn("space-y-4", className)}>
      <div
        ref={frameRef}
        tabIndex={0}
        role="application"
        aria-label="Crop area. Drag to move the photo, pinch or scroll to zoom. Arrow keys move, plus and minus zoom, 0 resets."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onKeyDown={onKeyDown}
        className="relative mx-auto aspect-square w-full max-w-[320px] cursor-grab touch-none select-none overflow-hidden rounded-2xl bg-neutral-900 outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2 active:cursor-grabbing"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL, drawn with transforms */}
        <img
          ref={imgRef}
          src={src}
          alt=""
          draggable={false}
          onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          onError={onError}
          className="pointer-events-none absolute left-0 top-0 max-w-none origin-top-left select-none will-change-transform"
          style={
            natural && current && frame
              ? {
                  width: natural.w,
                  height: natural.h,
                  transform: `translate3d(${frame / 2 - current.cx * scale}px, ${frame / 2 - current.cy * scale}px, 0) scale(${scale})`,
                }
              : { opacity: 0 }
          }
        />
        {/* Everything outside the circle is dimmed. */}
        <div aria-hidden className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_9999px_rgba(0,0,0,0.58)] ring-2 ring-white/90" />
        <div
          aria-hidden
          className={cn("pointer-events-none absolute inset-0 overflow-hidden rounded-full transition-opacity duration-300", adjusting ? "opacity-100" : "opacity-0")}
        >
          <div className="absolute inset-y-0 left-1/3 w-px bg-white/50" />
          <div className="absolute inset-y-0 left-2/3 w-px bg-white/50" />
          <div className="absolute inset-x-0 top-1/3 h-px bg-white/50" />
          <div className="absolute inset-x-0 top-2/3 h-px bg-white/50" />
        </div>
        {!natural && <div className="absolute inset-0 animate-shimmer bg-neutral-800" aria-hidden />}
      </div>

      <div className="mx-auto flex max-w-[320px] items-center gap-3">
        <button
          type="button"
          onClick={() => setSlider(Math.max(0, slider - 10))}
          className="rounded-md p-1.5 text-muted-foreground hover:bg-surface-muted hover:text-foreground disabled:opacity-40"
          aria-label="Zoom out"
          disabled={!natural || slider <= 0}
        >
          <Minus className="size-4" />
        </button>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={slider}
          onChange={(e) => setSlider(Number(e.target.value))}
          disabled={!natural}
          aria-label="Zoom"
          className="h-1.5 flex-1 cursor-pointer accent-[var(--primary)]"
        />
        <button
          type="button"
          onClick={() => setSlider(Math.min(100, slider + 10))}
          className="rounded-md p-1.5 text-muted-foreground hover:bg-surface-muted hover:text-foreground disabled:opacity-40"
          aria-label="Zoom in"
          disabled={!natural || slider >= 100}
        >
          <Plus className="size-4" />
        </button>
      </div>
    </div>
  );
}
