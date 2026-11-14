"use client";

import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";

/** Motion's animations follow the device's reduced-motion setting, like the CSS ones do. */
export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
