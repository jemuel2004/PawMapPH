"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Shows a one-time temporary password with a copy button. */
export function TempPassword({ password, note }: { password: string; note?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-lg border border-success/40 bg-success-soft p-4">
      <p className="text-sm font-medium text-success-foreground">Temporary password</p>
      <div className="mt-2 flex items-center gap-2">
        <code className="rounded bg-surface px-3 py-1.5 font-mono text-base tracking-wide">{password}</code>
        <Button
          size="sm"
          variant="secondary"
          onClick={async () => {
            await navigator.clipboard.writeText(password).catch(() => {});
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
        >
          {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <p className="mt-2 text-xs text-success-foreground/90">{note ?? "Share it privately. It won't be shown again, and the person must choose a new password after signing in."}</p>
    </div>
  );
}
