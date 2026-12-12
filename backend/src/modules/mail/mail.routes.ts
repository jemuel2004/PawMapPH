import { Router } from "express";
import { claimRelayJob } from "@/lib/email/relay";

/** The website's half of the mail relay (lib/email/relay.ts): a ticket from the API, traded once for its job. */
export const mailRoutes = Router();

mailRoutes.post("/mail-relay/claim", async (req, res) => {
  const job = await claimRelayJob((req.body as { ticket?: unknown } | undefined)?.ticket);
  res.set("Cache-Control", "no-store");
  if (!job) {
    res.status(404).json({ error: "This ticket is unknown, used or expired.", code: "not_found" });
    return;
  }
  res.json(job);
});
