import type { Metadata } from "next";
import { requireUser } from "@/services/auth";
import { LostFoundForm } from "./form";

export const metadata: Metadata = { title: "Post a lost or found pet" };

export default async function NewLostFoundPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const user = await requireUser();
  const { kind } = await searchParams;
  return (
    <div className="rise mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
      <h1 className="text-3xl font-bold sm:text-4xl">Post a lost or found pet</h1>
      <p className="mt-2 max-w-2xl text-base text-muted-foreground sm:text-lg">
        Your post goes on the map, and we suggest possible matches from nearby reports.
      </p>
      <div className="mt-6 rounded-2xl border border-border bg-surface p-5 shadow-xs sm:p-8 [&>form]:mt-0">
        <LostFoundForm defaultKind={kind === "found" ? "found" : kind === "lost" ? "lost" : ""} defaultPhone={user.phone ?? ""} />
      </div>
    </div>
  );
}
