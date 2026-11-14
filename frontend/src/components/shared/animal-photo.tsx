"use client";

import { Bird, Cat, Dog, PawPrint, Rabbit } from "lucide-react";
import { useState } from "react";
import { cn } from "@/utils";

const ICONS = { dog: Dog, cat: Cat, rabbit: Rabbit, bird: Bird } as const;

/** Photo that shimmers while it loads and then fades in, or a quiet placeholder if missing or broken. */
export function AnimalPhoto({
  photoId,
  src,
  type,
  alt,
  className,
  sizes = "md",
}: {
  photoId?: string | null;
  src?: string | null;
  type?: string | null;
  alt: string;
  className?: string;
  sizes?: "sm" | "md" | "lg";
}) {
  const stored = src ?? (photoId ? `/api/files/${photoId}` : null);
  // Species photos from iNaturalist are stored at ~500px; a large slot (an animal's page) asks for its ~1024px rendition.
  const url = sizes === "lg" && stored ? stored.replace(/(inaturalist[^/]*\/photos\/\d+)\/medium\./, "$1/large.") : stored;
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  if (url && !failed) {
    return (
      <div className={cn("overflow-hidden bg-surface-sunken", !loaded && "shimmer", className)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={url}
          alt={alt}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={cn("size-full object-cover transition-opacity duration-300", loaded ? "opacity-100" : "opacity-0")}
          ref={(img) => {
            // Cached images can finish before React attaches onLoad.
            if (img?.complete && img.naturalWidth > 0) setLoaded(true);
          }}
        />
      </div>
    );
  }
  const Icon = (type && ICONS[type as keyof typeof ICONS]) || PawPrint;
  const iconSize = { sm: "size-6", md: "size-10", lg: "size-14" }[sizes];
  return (
    <div className={cn("flex items-center justify-center bg-surface-muted text-subtle-foreground", className)} role="img" aria-label={`${alt} (no photo yet)`}>
      <Icon className={cn(iconSize, "stroke-[1.25]")} aria-hidden />
    </div>
  );
}
