import nodemailer from "nodemailer";
import type Mail from "nodemailer/lib/mailer";
import { BACKEND_URL } from "@/services/api-client";

/**
 * Talks to the mail server for the API, whose host may block the mail ports (Render's free plan
 * blocks 25, 465 and 587, and Gmail takes mail on nothing else). The API posts a one-time ticket;
 * the job (the server and the message) comes from the API itself in exchange for it, so nobody
 * else can make this send anything. See backend/src/lib/email/relay.ts.
 */
export const maxDuration = 60;

type MailServer = { host: string; port: number; secure: boolean; user: string; pass: string };
type Job = { op: "verify"; server: MailServer } | { op: "send"; server: MailServer; message: Mail.Options };

/** A problem on the way to the mail server, as opposed to the mail server's own answer. */
const relayProblem = (message: string, status: number) => Response.json({ ok: false, error: { code: "ERELAY", message } }, { status });

export async function POST(request: Request) {
  const { ticket } = ((await request.json().catch(() => null)) ?? {}) as { ticket?: unknown };
  if (typeof ticket !== "string" || !/^[0-9a-f]{64}$/.test(ticket)) return relayProblem("A ticket is required.", 400);

  const claim = await fetch(`${BACKEND_URL}/api/mail-relay/claim`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ticket }),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null);
  if (!claim?.ok) {
    return relayProblem(claim ? "The API didn't recognize the ticket." : `The website couldn't reach the API at ${BACKEND_URL} (BACKEND_URL).`, 502);
  }
  const job = (await claim.json()) as Job;

  const { server } = job;
  const transport = nodemailer.createTransport({
    host: server.host,
    port: server.port,
    secure: server.secure,
    // Never hand over the password or a code without encryption.
    requireTLS: !server.secure,
    auth: server.user ? { user: server.user, pass: server.pass } : undefined,
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  try {
    if (job.op === "verify") await transport.verify();
    else await transport.sendMail(job.message);
    return Response.json({ ok: true });
  } catch (err) {
    // What the mail server said, for the API to explain to the administrator.
    const { message, code, responseCode, response } = err as { message?: string; code?: string; responseCode?: number; response?: string };
    return Response.json({ ok: false, error: { message, code, responseCode, response } });
  } finally {
    transport.close();
  }
}
