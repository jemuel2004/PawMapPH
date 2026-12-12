import nodemailer, { type Transporter } from "nodemailer";
import { sql } from "@/config/database";
import { env } from "@/config/environment";
import { getSettings } from "@/lib/settings";
import { storage } from "@/lib/storage";

/**
 * Sends email through a mail server: the one in SMTP_HOST when the environment sets it, otherwise
 * the one saved on the Email settings page. Without either, development writes each message to
 * storage/outbox so the features can be tried, and production sends nothing (screens that need
 * email say so).
 */
export type MailMode = "smtp" | "preview" | "off";

export type MailServer = { host: string; port: number; secure: boolean; user: string; pass: string; from: string };

export type MailSetup = {
  mode: MailMode;
  /** Where the mail server comes from: the API's environment, or the Email settings page. */
  source: "environment" | "settings" | null;
  server: MailServer | null;
};

/** The settings key that holds the saved password. It isn't one of the settings, so it never leaves the API. */
export const MAIL_PASSWORD_KEY = "mail.password";

let password: { at: number; value: string } | null = null;

async function savedPassword() {
  if (password && Date.now() - password.at < 15_000) return password.value;
  const [row] = await sql<{ value: unknown }[]>`SELECT value FROM system_settings WHERE key = ${MAIL_PASSWORD_KEY}`;
  password = { at: Date.now(), value: typeof row?.value === "string" ? row.value : "" };
  return password.value;
}

/** Makes the next send read the saved password again. Needed after it changes. */
export const forgetMailPassword = () => {
  password = null;
};

/** The mail server to use now. Changes on the Email settings page reach every process within 15 seconds. */
export async function mailSetup(): Promise<MailSetup> {
  if (env.SMTP_HOST) {
    return {
      mode: "smtp",
      source: "environment",
      server: {
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE ? env.SMTP_SECURE === "true" : env.SMTP_PORT === 465,
        user: env.SMTP_USER ?? "",
        pass: env.SMTP_PASS ?? "",
        from: env.MAIL_FROM ?? "",
      },
    };
  }
  const s = await getSettings();
  if (s["mail.host"]) {
    return {
      mode: "smtp",
      source: "settings",
      server: { host: s["mail.host"], port: s["mail.port"], secure: s["mail.security"] === "tls", user: s["mail.user"], pass: await savedPassword(), from: s["mail.from"] },
    };
  }
  return { mode: env.NODE_ENV === "production" ? "off" : "preview", source: null, server: null };
}

export type Message = { subject: string; text: string; html: string };

// Names reserved for testing and documentation (RFC 2606, RFC 6761) never receive mail.
const RESERVED = /(^|\.)(test|invalid|example|localhost|local)$|(^|\.)example\.(com|net|org)$/i;

/** Whether a message to this address could arrive. Preview files can be written for any address. */
export function canDeliverTo(address: string, mode: MailMode) {
  if (mode === "off") return false;
  return mode === "preview" || !RESERVED.test(address.split("@").pop() ?? "");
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

let transport: { key: string; value: Transporter } | null = null;

/** One pooled connection per mail server; a changed server or password gets a new one. */
function smtp(server: MailServer) {
  const key = JSON.stringify(server);
  if (transport?.key === key) return transport.value;
  transport?.value.close();
  const local = /^(localhost|127\.|\[?::1)/.test(server.host);
  const value = nodemailer.createTransport({
    host: server.host,
    port: server.port,
    secure: server.secure,
    // Never hand over the password or a code without encryption.
    requireTLS: !server.secure && !local,
    auth: server.user ? { user: server.user, pass: server.pass } : undefined,
    pool: true,
    maxConnections: 2,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  transport = { key, value };
  return value;
}

async function sender(server: MailServer) {
  const name = (await getSettings())["site.name"];
  if (server.from) return server.from.includes("<") ? server.from : { name, address: server.from };
  if (server.user.includes("@")) return { name, address: server.user };
  return { name, address: `no-reply@${new URL(env.APP_URL).hostname}` };
}

function explain(err: unknown, server: MailServer) {
  const { code, responseCode, message } = err as { code?: string; responseCode?: number; message?: string };
  const address = `${server.host}:${server.port}`;
  if (code === "EAUTH") return new MailError("The mail server didn't accept the user name or password.");
  if (/wrong version number|unknown protocol|ssl3_get_record/i.test(message ?? "")) {
    return new MailError("The port and the encryption don't match: SSL/TLS goes with port 465, STARTTLS with 587, 2525 or 2587.");
  }
  if (code === "EENVELOPE" || (responseCode && responseCode >= 550 && responseCode < 560)) {
    return new MailError("The mail server refused the sender or the recipient's address. Many services only send from an address you've verified with them.", Boolean(responseCode && responseCode >= 500));
  }
  if (code === "ETLS") return new MailError(`The mail server at ${address} doesn't offer an encrypted connection.`);
  if (code === "EDNS") return new MailError(`No mail server was found at ${server.host}. Check the server name.`);
  return new MailError(`The mail server at ${address} couldn't be reached. Some hosts block ports 25, 465 and 587; port 2525 often works instead.`);
}

/** Checks that a mail server answers and accepts the sign-in, without sending anything. Null when it does. */
export async function testMailServer(server: MailServer): Promise<string | null> {
  const local = /^(localhost|127\.|\[?::1)/.test(server.host);
  const probe = nodemailer.createTransport({
    host: server.host,
    port: server.port,
    secure: server.secure,
    requireTLS: !server.secure && !local,
    auth: server.user ? { user: server.user, pass: server.pass } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  try {
    await probe.verify();
    return null;
  } catch (err) {
    console.error(`[mail] checking ${server.host}:${server.port} failed:`, (err as Error).message);
    return explain(err, server).message;
  } finally {
    probe.close();
  }
}

/** Sends one message now. Throws a MailError when the mail server doesn't take it. */
export async function sendMail(to: string, message: Message, opts: { kind: string; id?: string | number }) {
  const { mode, server } = await mailSetup();
  if (mode === "off") throw new MailError("This site has no mail server set up yet (Settings, Email).");
  if (mode === "preview" || !server) {
    const key = `outbox/${new Date().toISOString().replace(/[:.]/g, "-")}-${opts.kind}.html`;
    await storage.put(key, `<!-- To: ${to.replace(/--/g, "- -")} | Subject: ${message.subject} -->\n${message.html}`);
    // Development only: without a mail server the terminal is where the message can be read.
    console.log(`[mail] not sent (no mail server set up). To ${to}: ${message.subject}\n${message.text.replace(/^/gm, "  | ")}\n  saved as storage/${key}`);
    return;
  }
  try {
    await smtp(server).sendMail({
      from: await sender(server),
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
    throw explain(err, server);
  }
}
