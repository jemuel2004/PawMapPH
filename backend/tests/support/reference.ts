// Loads the reference data every installation has (categories, notification events, sources).
import { sql } from "@/config/database";
import { seedReference } from "@/database/seeds/reference";

await seedReference();
await sql.end({ timeout: 5 });
