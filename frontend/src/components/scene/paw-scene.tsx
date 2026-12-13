"use client";

import { useEffect, useRef, useState } from "react";
import { useIsDark } from "@/components/layout/theme";
import { cn } from "@/utils";
import type { SceneVariant, World } from "./world";

type Device = Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };

/**
 * PawMap's 3D island (world.ts) as a backdrop. A painted sky shows at once; the island fades in
 * once three.js has loaded, after the page itself. It pauses off screen and in hidden tabs, holds
 * still for reduced motion, follows light and dark mode as day and night, and stays out on data
 * saver connections or where the browser can't draw 3D (the painted sky remains).
 *
 * Where the page has an element marked data-scene-stage (beside the backdrop, and placed from the same
 * corner), the island fills that space while the element shows; phone layouts use one to keep the
 * island clear of the text. Otherwise the island sits where world.ts frames it for the screen's shape.
 */
export function PawScene({ variant, className }: { variant: SceneVariant; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const world = useRef<World | null>(null);
  const dark = useIsDark();
  const darkNow = useRef(dark);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    darkNow.current = dark;
    world.current?.setNight(dark);
  }, [dark]);

  useEffect(() => {
    const box = host.current;
    const surface = canvas.current;
    const device = navigator as Device;
    if (!box || !surface || device.connection?.saveData) return;
    let gone = false;
    let made: World | null = null;
    let stop = () => {};
    import("./world")
      .then(({ createWorld }) => {
        if (gone) return;
        const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
        const lite = matchMedia("(pointer: coarse)").matches || (device.hardwareConcurrency ?? 8) <= 4 || (device.deviceMemory ?? 8) <= 4;
        try {
          made = createWorld(surface, { variant, night: darkNow.current, still, lite, onReady: () => setShown(true), onLost: () => setShown(false) });
        } catch {
          return; // No WebGL 2 here: the painted sky stays.
        }
        const w = made;
        world.current = w;
        const stage = box.parentElement?.querySelector<HTMLElement>("[data-scene-stage]");
        const fit = () =>
          w.resize(box.clientWidth, box.clientHeight, stage ? (stage.offsetWidth ? { x: stage.offsetLeft, y: stage.offsetTop, w: stage.offsetWidth, h: stage.offsetHeight } : null) : undefined);
        fit();
        const sized = new ResizeObserver(fit);
        sized.observe(box);
        if (stage) sized.observe(stage);
        let onScreen = true;
        const run = () => w.setActive(onScreen && !document.hidden);
        const seen = new IntersectionObserver(([entry]) => {
          onScreen = entry.isIntersecting;
          run();
        });
        seen.observe(box);
        document.addEventListener("visibilitychange", run);
        const fine = matchMedia("(pointer: fine)").matches;
        const move = (e: PointerEvent) => w.pointer((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
        if (fine) window.addEventListener("pointermove", move, { passive: true });
        run();
        stop = () => {
          sized.disconnect();
          seen.disconnect();
          document.removeEventListener("visibilitychange", run);
          window.removeEventListener("pointermove", move);
        };
      })
      .catch(() => {
        // The 3D code couldn't load (offline, say): the painted sky stays.
      });
    return () => {
      gone = true;
      stop();
      made?.dispose();
      world.current = null;
    };
  }, [variant]);

  return (
    <div ref={host} aria-hidden className={cn("scene-sky pointer-events-none overflow-hidden", className)}>
      <canvas ref={canvas} className={cn("block size-full transition-opacity duration-700 ease-out", shown ? "opacity-100" : "opacity-0")} />
    </div>
  );
}
