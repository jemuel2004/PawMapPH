import Link from "next/link";
import { SearchX } from "lucide-react";
import { StatusScreen } from "@/components/shared/status-screen";
import { buttonClass } from "@/components/ui/button";

export default function DashboardNotFound() {
  return (
    <StatusScreen compact code="404" icon={<SearchX />} title="That record isn't here" text="It may have been removed, or the link is outdated.">
      <Link href="/rescuer" className={buttonClass("primary", "md")}>Back to dashboard</Link>
    </StatusScreen>
  );
}
