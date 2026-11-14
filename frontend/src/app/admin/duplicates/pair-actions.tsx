"use client";

import { useTransition } from "react";
import { resolveDuplicates } from "@/actions/duplicates";
import { Button } from "@/components/ui/button";
import { toastResult } from "@/utils/toast";

export function PairActions({ id, dismissOnly }: { id: number; dismissOnly?: boolean }) {
  const [pending, start] = useTransition();
  const run = (status: "merge" | "dismiss") =>
    start(async () => {
      const fd = new FormData();
      fd.set("ids", String(id));
      fd.set("status", status);
      toastResult(await resolveDuplicates(fd));
    });
  return (
    <span className="ml-auto flex gap-2">
      <Button size="xs" variant="secondary" disabled={pending} onClick={() => run("dismiss")}>Not duplicates</Button>
      {!dismissOnly && <Button size="xs" disabled={pending} onClick={() => run("merge")}>Merge</Button>}
    </span>
  );
}
