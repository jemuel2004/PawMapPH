import type { Metadata } from "next";
import { FormCard, PageIntro } from "@/components/shared/page-intro";
import { requirePermission } from "@/services/auth";
import { LostFoundForm } from "./form";

export const metadata: Metadata = { title: "Post a lost or found pet" };

export default async function NewLostFoundPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const user = await requirePermission("posts.create");
  const { kind } = await searchParams;
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
      <PageIntro className="mb-6" title="Post a lost or found pet" description="Your post goes on the map, and we suggest possible matches from nearby reports." />
      <FormCard>
        <LostFoundForm defaultKind={kind === "found" ? "found" : kind === "lost" ? "lost" : ""} defaultPhone={user.phone ?? ""} />
      </FormCard>
    </div>
  );
}
