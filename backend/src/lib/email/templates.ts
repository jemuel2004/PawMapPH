import { env } from "@/config/environment";
import type { Message } from "./mailer";

/**
 * The emails PawMap sends, each as HTML and plain text. One plain layout with
 * inline styles and no pictures, so it reads the same in every mail app.
 */
const SITE_URL = env.APP_URL.replace(/\/$/, "");
export const siteLink = (path: string) => `${SITE_URL}${path}`;

type Content = {
  site: string;
  heading: string;
  greeting?: string;
  paragraphs: string[];
  /** A one-time code, shown large. */
  code?: string;
  facts?: [label: string, value: string][];
  button?: { label: string; url: string };
  after?: string[];
  /** Why the person gets this message. */
  footer: string;
};

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function layout(c: Content) {
  const p = (text: string) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#1d1b16">${escape(text)}</p>`;
  const facts = c.facts?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 20px;border-top:1px solid #e4dccb">${c.facts
        .map(
          ([label, value]) =>
            `<tr><td style="padding:10px 12px 10px 0;border-bottom:1px solid #e4dccb;font-size:13px;color:#5d574b;white-space:nowrap;vertical-align:top">${escape(label)}</td>` +
            `<td style="padding:10px 0;border-bottom:1px solid #e4dccb;font-size:14px;color:#1d1b16;width:100%">${escape(value)}</td></tr>`,
        )
        .join("")}</table>`
    : "";
  const code = c.code
    ? `<p style="margin:6px 0 20px;padding:16px;border-radius:10px;background:#e2ede5;text-align:center;font-size:30px;font-weight:700;letter-spacing:8px;color:#12392f;font-family:Consolas,Menlo,monospace">${escape(c.code)}</p>`
    : "";
  const button = c.button
    ? `<p style="margin:8px 0 20px"><a href="${escape(c.button.url)}" style="display:inline-block;padding:11px 20px;border-radius:8px;background:#1d5c4d;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none">${escape(c.button.label)}</a></p>`
    : "";
  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="color-scheme" content="light"><title>${escape(c.heading)}</title></head>` +
    `<body style="margin:0;padding:0;background:#f2ece1;${FONT}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 14px">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px">` +
    `<tr><td style="padding:0 4px 14px;font-size:17px;font-weight:700;color:#1d5c4d">${escape(c.site)}</td></tr>` +
    `<tr><td style="padding:26px 24px 12px;border:1px solid #e4dccb;border-radius:14px;background:#ffffff">` +
    `<h1 style="margin:0 0 14px;font-size:21px;line-height:1.3;color:#1d1b16">${escape(c.heading)}</h1>` +
    `${c.greeting ? p(c.greeting) : ""}${c.paragraphs.map(p).join("")}${code}${facts}${button}${(c.after ?? []).map(p).join("")}</td></tr>` +
    `<tr><td style="padding:14px 4px 0;font-size:12px;line-height:1.5;color:#5d574b">${escape(c.footer)}</td></tr>` +
    `</table></td></tr></table></body></html>`
  );
}

function plain(c: Content) {
  return [
    c.heading,
    "",
    ...(c.greeting ? [c.greeting, ""] : []),
    ...c.paragraphs.flatMap((t) => [t, ""]),
    ...(c.code ? [`    ${c.code}`, ""] : []),
    ...(c.facts?.length ? [...c.facts.map(([l, v]) => `${l}: ${v}`), ""] : []),
    ...(c.button ? [`${c.button.label}: ${c.button.url}`, ""] : []),
    ...(c.after ?? []).flatMap((t) => [t, ""]),
    "--",
    `${c.site}. ${c.footer}`,
  ].join("\n");
}

// One line, so a name can never add headers to a message.
const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim();
const build = (subject: string, c: Content): Message => ({ subject: oneLine(subject), html: layout(c), text: plain(c) });
const firstName = (name: string) => oneLine(name).split(" ")[0] || "there";

const CODE_PURPOSES = {
  login: {
    subject: (site: string) => `Your ${site} sign-in code`,
    heading: "Your sign-in code",
    intro: "Enter this code to finish signing in.",
    warning: "If you didn't try to sign in, someone may know your password. Don't share this code, and change your password.",
  },
  two_factor: {
    subject: (site: string) => `Confirm your email for ${site}`,
    heading: "Confirm your email",
    intro: "Enter this code to turn on sign-in codes for your account.",
    warning: "If you didn't ask for this, you can ignore this message. Nothing changes without the code.",
  },
  email_change: {
    subject: (site: string) => `Confirm your new email for ${site}`,
    heading: "Confirm your new email",
    intro: "Enter this code to start signing in with this address.",
    warning: "If you didn't ask for this, you can ignore this message. Nothing changes without the code.",
  },
} as const;

export function codeEmail(d: { site: string; name: string; code: string; minutes: number; purpose: keyof typeof CODE_PURPOSES }) {
  const t = CODE_PURPOSES[d.purpose];
  return build(t.subject(d.site), {
    site: d.site,
    heading: t.heading,
    greeting: `Hi ${firstName(d.name)},`,
    paragraphs: [`${t.intro} It works once and expires in ${d.minutes} minutes.`],
    code: d.code,
    after: [`${d.site} will never ask you for this code by phone or message.`, t.warning],
    footer: "You get this message because someone entered your email and password, or asked to confirm this address.",
  });
}

export function loginAlertEmail(d: {
  site: string; name: string; email: string; when: string; device: string; location: string | null; ip: string | null; contact: string; usesCodes: boolean;
}) {
  return build(`New sign-in to your ${d.site} account`, {
    site: d.site,
    heading: "New sign-in to your account",
    greeting: `Hi ${firstName(d.name)},`,
    paragraphs: ["Your account was just signed in to. If this was you, there's nothing you need to do."],
    facts: [
      ["Account", `${oneLine(d.name)} (${d.email})`],
      ["When", `${d.when} (Philippine time)`],
      ["Device", d.device],
      ...(d.location ? [["Near", d.location] as [string, string]] : []),
      ...(d.ip ? [["IP address", d.ip] as [string, string]] : []),
    ],
    after: [
      "If this wasn't you, change your password right away. That also signs out every other device.",
      ...(d.usesCodes ? [] : ["You can also turn on sign-in codes on the same page, so a password alone isn't enough."]),
      `Can't get into your account? Write to ${d.contact}.`,
    ],
    button: { label: "Check my account", url: siteLink("/account/profile") },
    footer: "This message goes out each time your account is signed in to. We never ask for your password or codes by email.",
  });
}

export function emailChangedEmail(d: { site: string; name: string; newEmail: string; contact: string }) {
  return build(`Your ${d.site} sign-in email was changed`, {
    site: d.site,
    heading: "Your sign-in email was changed",
    greeting: `Hi ${firstName(d.name)},`,
    paragraphs: [`Your account now uses ${d.newEmail} to sign in. This address no longer works for it.`],
    after: [`If you didn't expect this, write to ${d.contact} right away.`],
    footer: "Sent to your previous address so a change never goes unnoticed.",
  });
}

export function notificationEmail(d: { site: string; name: string; title: string; body: string; link: string | null }) {
  return build(`${d.title} · ${d.site}`, {
    site: d.site,
    heading: oneLine(d.title),
    greeting: `Hi ${firstName(d.name)},`,
    paragraphs: d.body ? [d.body] : [],
    button: { label: "Open in PawMap", url: siteLink(d.link ?? "/notifications") },
    footer: "You get these because email updates are on in your profile. Turn them off there at any time.",
  });
}

export function testEmail(d: { site: string; name: string }) {
  return build(`${d.site} email is working`, {
    site: d.site,
    heading: "Email is working",
    greeting: `Hi ${firstName(d.name)},`,
    paragraphs: ["This is the test message you asked for. Sign-in codes and alerts can now reach people by email."],
    footer: "Sent from Settings, Security.",
  });
}
