import { redirect } from "next/navigation";

/** Downloads are on the Reports and exports page; this keeps older links and bookmarks working. */
export default function ExportsPage() {
  redirect("/admin/reports");
}
