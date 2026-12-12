import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { StatusScreen } from "@/components/shared/status-screen";
import { buttonClass } from "@/components/ui/button";
import { getCurrentUser } from "@/services/auth";
import { ROLE_HOME } from "@pawmap/shared/constants";

export default async function Forbidden() {
  const user = await getCurrentUser();
  return (
    <StatusScreen
      code="403"
      icon={<ShieldAlert />}
      title="You don't have access to this page"
      text={
        user
          ? `You're signed in as ${user.fullName}, and your role (${user.roleName}) doesn't include it. If you need it for your work, ask an administrator.`
          : "Sign in with an account that has access to this area."
      }
    >
      <Link href={user ? ROLE_HOME[user.role] : "/login"} className={buttonClass("primary", "md")}>
        {user ? "Go to my dashboard" : "Sign in"}
      </Link>
      <Link href="/" className={buttonClass("secondary", "md")}>Home</Link>
    </StatusScreen>
  );
}
