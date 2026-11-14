"use client";

import { RefreshCw } from "lucide-react";
import { useTransition } from "react";
import { reassignAreas } from "@/actions/settings";
import { Button } from "@/components/ui/button";
import { toastResult } from "@/utils/toast";

export function ReassignButton() {
  const [pending, start] = useTransition();
  return (
    <Button variant="secondary" size="sm" loading={pending} onClick={() => start(async () => toastResult(await reassignAreas()))} className="shrink-0">
      <RefreshCw /> Place unassigned records
    </Button>
  );
}
