import { Clock, ShieldAlert } from "lucide-react";
import type { ManagedShelter } from "@pawmap/shared/types";

/** Explains what a shelter that isn't verified can and can't do yet. */
export function VerificationNotice({ shelter }: { shelter: ManagedShelter }) {
  if (shelter.verification_status === "verified") return null;
  const pending = shelter.verification_status === "pending";
  return (
    <div className={`mb-6 flex gap-3 rounded-lg border px-4 py-3 text-sm ${pending ? "border-info/30 bg-info-soft text-info-foreground" : "border-danger/30 bg-danger-soft text-danger-foreground"}`}>
      {pending ? <Clock className="mt-0.5 size-4 shrink-0" aria-hidden /> : <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden />}
      <div>
        <p className="font-medium">{pending ? "Waiting for verification" : shelter.verification_status === "suspended" ? "Your shelter is suspended" : "Your registration was not approved"}</p>
        <p className="mt-0.5">
          {pending
            ? "You can record animals and prepare listings now. Your shelter and its adoption listings become public once an administrator verifies them."
            : "Your shelter and listings are hidden from the public. Contact the PawMap team to resolve this."}
          {shelter.verification_note && <> Note from the team: “{shelter.verification_note}”</>}
        </p>
      </div>
    </div>
  );
}
