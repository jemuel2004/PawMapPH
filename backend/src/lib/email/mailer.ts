import nodemailer, { type Transporter } from "nodemailer";
import { env } from "@/config/environment";
import { getSettings } from "@/lib/settings";
import { storage } from "@/lib/storage";

/**
 * Sends email through the mail server in SMTP_HOST. Without one, development
 * writes each message to storage/outbox so the features can be tried, and
 * production sends nothing (screens that need email say so).
 */
export type MailMode = "smtp" | "preview" | "off";
export const mailMode: MailMode = env.SMTP_HOST ? "smtp" : env.NODE_ENV === "production" ? "off" : "preview";

export type Message = { subject: string; text: string; html: string };

// Names reserved for testing and documentation (RFC 2606, RFC 6761) never receive mail.
const RESERVED = /(^|\.)(test|invalid|example|localhost|local)$|(^|\.)example\.(com|net|org)$/i;

/** Whether a message to this address could arrive. Preview files can be written for any address. */
export function canDeliverTo(address: string) {
  if (mailMode === "off") return false;
  return mailMode === "preview" || !RESERVED.test(address.split("@").pop() ?? "");
}

/** A failure explained for an administrator. The mail server's own words stay in the server log. */
export class MailError extends Error {
  constructor(
    message: string,
    /** The server refused this message for good, so trying again won't help. */
    public permanent = false,
  ) {
    super(message);
  }
}

let transport: Transporter | null = null;

function smtp() {
  const secure = env.SMTP_SECURE ? env.SMTP_SECURE === "true" : env.SMTP_PORT === 465;
  const local = /^(localhost|127\.|\[?::1)/.test(env.SMTP_HOST!);
  transport ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure,
    // Never hand over the password or a code without encryption.
    requireTLS: !secure && !local,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS ?? "" } : undefined,
    pool: true,
    maxConnections: 2,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return transport;
}

async function sender() {
  const name = (await getSettings())["site.name"];
  if (env.MAIL_FROM) return env.MAIL_FROM.includes("<") ? env.MAIL_FROM : { name, address: env.MAIL_FROM };
  if (env.SMTP_USER?.includes("@")) return { name, address: env.SMTP_USER };
  return { name, address: `no-reply@${new URL(env.APP_URL).hostname}` };
}

function explain(err: unknown) {
  const { code, responseCode } = err as { code?: string; responseCode?: number };
  const server = `${env.SMTP_HOST}:${env.SMTP_PORT}`;
  if (code === "EAUTH") return new MailError("The mail server didn't accept the user name or password (SMTP_USER, SMTP_PASS).");
  if (code === "EENVELOPE" || (responseCode && responseCode >= 550 && responseCode < 560)) {
    return new MailError("The mail server refused the sender or the recipient's address.", Boolean(responseCode && responseCode >= 500));
  }
  if (code === "ETLS") return new MailError(`The mail server at ${server} doesn't offer an encrypted connection.`);
  return new MailError(`The mail server at ${server} couldn't be reached.`);
}

/** Sends one message now. Throws a MailError when the mail server doesn't take it. */
export async function sendMail(to: string, message: Message, opts: { kind: string; id?: string | number }) {
  if (mailMode === "off") throw new MailError("This site has no mail server set up (SMTP_HOST).");
  if (mailMode === "preview") {
    const key = `outbox/${new Date().toISOString().replace(/[:.]/g, "-")}-${opts.kind}.html`;
    await storage.put(key, `<!-- To: ${to.replace(/--/g, "- -")} | Subject: ${message.subject} -->\n${message.html}`);
    // Development only: without a mail server the terminal is where the message can be read.
    console.log(`[mail] not sent (no SMTP_HOST). To ${to}: ${message.subject}\n${message.text.replace(/^/gm, "  | ")}\n  saved as storage/${key}`);
    return;
  }
  try {
    await smtp().sendMail({
      from: await sender(),
      to,
      subject: message.subject,
      text: message.text,
      html: message.html,
      // The same id on a repeated send lets mail apps show the message once.
      messageId: opts.id ? `<${opts.kind}.${opts.id}@${new URL(env.APP_URL).hostname}>` : undefined,
      headers: { "Auto-Submitted": "auto-generated", "X-Auto-Response-Suppress": "All" },
    });
  } catch (err) {
    console.error(`[mail] ${opts.kind} message failed:`, (err as Error).message);
    throw explain(err);
  }
}
