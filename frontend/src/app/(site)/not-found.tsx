import Link from "next/link";
import { MapPinX } from "lucide-react";
import { StatusScreen } from "@/components/shared/status-screen";
import { buttonClass } from "@/components/ui/button";

export default function SiteNotFound() {
  return (
    <StatusScreen compact code="404" icon={<MapPinX />} title="We couldn't find that page" text="The link may be outdated, or the record was removed.">
      <Link href="/" className={buttonClass("primary", "md")}>Go home</Link>
      <Link href="/map" className={buttonClass("secondary", "md")}>Open the map</Link>
    </StatusScreen>
  );
}
