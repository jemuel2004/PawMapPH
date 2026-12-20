import Link from "next/link";
import { Flag } from "lucide-react";
import { offers } from "@pawmap/shared/permissions";
import { buttonClass } from "@/components/ui/button";
import { getCurrentUser } from "@/services/auth";
import { buildQuery, cn } from "@/utils";

/** "Suggest a correction" on a species, shelter or clinic page. Left out for people whose role doesn't include it. */
export async function CorrectionLink({ target, id, label, size = "sm", className }: {
  target: "species" | "shelter" | "vet_service"; id: string | number; label: string; size?: "sm" | "md"; className?: string;
}) {
  if (!offers(await getCurrentUser(), "corrections.create")) return null;
  return (
    <Link href={`/feedback${buildQuery({ target, id, label })}`} className={buttonClass("ghost", size, cn("text-muted-foreground", className))}>
      <Flag /> Suggest a correction
    </Link>
  );
}
