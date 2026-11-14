import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

export * from "@pawmap/shared/text";

// Our type scale adds "2xs" (globals.css). Without this, tailwind-merge would
// read text-2xs as a text color and drop it (or the real color) when merging.
const twMerge = extendTailwindMerge({ extend: { theme: { text: ["2xs"] } } });

/** Merges Tailwind class names, letting later ones win. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
