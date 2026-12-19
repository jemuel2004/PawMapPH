"use client";

import { ErrorView, type ErrorProps } from "@/components/shared/error-view";

export default function SiteError(props: ErrorProps) {
  return <ErrorView {...props} compact />;
}
