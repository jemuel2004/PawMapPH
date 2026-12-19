"use client";

import { ErrorView, type ErrorProps } from "@/components/shared/error-view";

export default function DashboardError(props: ErrorProps) {
  return <ErrorView {...props} compact home="/rescuer" />;
}
