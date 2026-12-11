/**
 * Gets people signed in again when the website can't, e.g. when the mail server is
 * down and everyone needs a code. Run it on the server:
 *
 *   npm run auth:recover -w backend -- unlock name@example.ph      end a sign-in pause
 *   npm run auth:recover -w backend -- codes-off name@example.ph   stop asking one account for codes
 *   npm run auth:recover -w backend -- codes-off                   codes become each person's choice again
 */
import { audit } from "@/lib/audit";
import { clearCooldowns } from "@/lib/auth/throttle";
import { getSettings, saveSettings } from "@/lib/settings";
import { sql } from "@/config/database";

const USAGE = "Usage: npm run auth:recover -w backend -- unlock <email> | codes-off [email]";

async function findAccount(email: string) {
  const [user] = await sql<{ id: string; email: string }[]>`SELECT id, email::text FROM users WHERE email = ${email}`;
  if (!user) throw new Error(`No account uses ${email}.`);
  return user;
}

async function main() {
  const [command, email] = process.argv.slice(2);
  if (command === "unlock" && email) {
    const user = await findAccount(email);
    await clearCooldowns(user.email);
    await audit({ actor: null, action: "auth.unlocked", entityType: "user", entityId: user.id, summary: `Ended the sign-in pause for ${user.email} from the server` });
    console.log(`${user.email} can try signing in again now.`);
  } else if (command === "codes-off" && email) {
    const user = await findAccount(email);
    await sql`UPDATE users SET two_factor = false WHERE id = ${user.id}`;
    await audit({ actor: null, action: "account.two_factor_off", entityType: "user", entityId: user.id, summary: `Turned off sign-in codes for ${user.email} from the server` });
    const required = (await getSettings())["security.two_factor"] !== "optional";
    console.log(`Sign-in codes are off for ${user.email}.${required ? " The site's rule may still ask for one: run codes-off without an address to change that." : ""}`);
  } else if (command === "codes-off") {
    await saveSettings({ "security.two_factor": "optional" }, null);
    await audit({ actor: null, action: "settings.updated", entityType: "settings", summary: "Made sign-in codes optional from the server" });
    console.log("Sign-in codes are each person's choice again. Running servers notice within 15 seconds.");
  } else {
    console.error(USAGE);
    process.exitCode = 1;
  }
}

main()
  .catch((err) => {
    console.error((err as Error).message);
    process.exitCode = 1;
  })
  .finally(() => sql.end({ timeout: 5 }));
