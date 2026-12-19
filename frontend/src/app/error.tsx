"use client";

import { ErrorView, type ErrorProps } from "@/components/shared/error-view";

export default function ErrorPage(props: ErrorProps) {
  return <ErrorView {...props} />;
}
