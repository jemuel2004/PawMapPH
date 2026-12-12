import type { LucideIcon } from "lucide-react";
import { cn } from "@/utils";

export type TileTone = "teal" | "blue" | "orange" | "green" | "amber" | "pink" | "violet" | "red" | "accent" | "slate";

const SIZES = {
  sm: "size-9 rounded-xl [&>svg]:size-[1.125rem]",
  md: "size-11 rounded-xl [&>svg]:size-5",
  lg: "size-12 rounded-2xl [&>svg]:size-6",
} as const;

/** An icon on a soft coloured square (.tile in globals.css). Decorative: the text beside it says what it is. */
export function IconTile({ icon: Icon, tone = "teal", size = "md", className }: { icon: LucideIcon; tone?: TileTone; size?: keyof typeof SIZES; className?: string }) {
  return (
    <span className={cn("tile", SIZES[size], className)} data-tone={tone === "teal" ? undefined : tone} aria-hidden>
      <Icon strokeWidth={1.75} />
    </span>
  );
}
