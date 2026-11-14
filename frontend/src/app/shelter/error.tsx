"use client";

import { ErrorView } from "@/components/shared/error-view";

export default function DashboardError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorView {...props} compact home="/shelter" />;
}
