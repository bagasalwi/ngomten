import nodemailer from "nodemailer";

/**
 * Email from the app (Lupa password, invites, sign-ins from a new device, the test message).
 * Optional: without SMTP_HOST the features that need it say so and fall back (admins hand out a
 * temporary password, as before). Never log the password; errors are reported without it.
 *
 *   SMTP_HOST=mail.example.com   SMTP_PORT=465 (default)   SMTP_SECURE=true (default on 465)
 *   SMTP_USER=no-reply@example.com   SMTP_PASSWORD=…   MAIL_FROM="Ngomten <no-reply@example.com>"
 */
export interface MailConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  from: string;
}

type Env = Record<string, string | undefined>;

export function mailConfig(env: Env = process.env): MailConfig | null {
  const host = (env.SMTP_HOST || "").trim();
  if (!host) return null;
  const port = Number.parseInt(env.SMTP_PORT || "", 10) || 465;
  const secure = env.SMTP_SECURE ? /^(1|true|yes|on)$/i.test(env.SMTP_SECURE.trim()) : port === 465;
  const user = (env.SMTP_USER || "").trim();
  const from = (env.MAIL_FROM || "").trim() || (user.includes("@") ? `Ngomten <${user}>` : "");
  if (!from) return null;
  return { host, port, secure, user, password: env.SMTP_PASSWORD || "", from };
}

export const mailEnabled = (env: Env = process.env) => mailConfig(env) !== null;

/** What the settings page may show (never the password). */
export function publicMailConfig(env: Env = process.env) {
  const config = mailConfig(env);
  return config ? { enabled: true, host: config.host, port: config.port, secure: config.secure, from: config.from } : { enabled: false as const };
}

/** The app's address for links in email: PUBLIC_APP_URL, else the request's origin. */
export function appUrl(path: string, origin?: string, env: Env = process.env): string {
  const base = (env.PUBLIC_APP_URL || env.APP_URL || origin || "").replace(/\/+$/, "");
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export type MailResult = { ok: true } | { ok: false; error: string };

export interface MailTransport {
  send(config: MailConfig, message: MailMessage): Promise<void>;
}

const smtpTransport: MailTransport = {
  async send(config, message) {
    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: config.user ? { user: config.user, pass: config.password } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    await transporter.sendMail({ from: config.from, to: message.to, subject: message.subject, text: message.text, html: message.html });
  },
};

let transport: MailTransport = smtpTransport;
/** Tests swap the SMTP transport for a recorder. */
export function setMailTransport(next: MailTransport | null) {
  transport = next ?? smtpTransport;
}

/** Sends one message; never throws. The error text leaves the password out. */
export async function sendMail(message: MailMessage, env: Env = process.env): Promise<MailResult> {
  const config = mailConfig(env);
  if (!config) return { ok: false, error: "Email belum diatur di server ini." };
  try {
    await transport.send(config, message);
    return { ok: true };
  } catch (error: any) {
    const text = String(error?.message || error || "unknown error").split(config.password || "\u0000").join("***").slice(0, 300);
    console.warn("[Mail] Not sent:", text);
    return { ok: false, error: text };
  }
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

/** One plain message in the app's look: a title, short paragraphs, an optional button, a footnote. */
export function composeMail(input: { to: string; subject: string; title: string; paragraphs: string[]; button?: { label: string; url: string }; footnote?: string }): MailMessage {
  const text = [
    input.title,
    "",
    ...input.paragraphs.flatMap((paragraph) => [paragraph, ""]),
    ...(input.button ? [`${input.button.label}: ${input.button.url}`, ""] : []),
    ...(input.footnote ? [input.footnote, ""] : []),
    "— Ngomten",
  ].join("\n");
  const html = `<!doctype html><html lang="id"><body style="margin:0;padding:24px;background:#FFF6E5;font-family:Inter,Segoe UI,Arial,sans-serif;color:#1A1A1A">
<div style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid #EADFCB;border-radius:14px;padding:28px">
<p style="margin:0 0 20px;font-family:Georgia,serif;font-style:italic;font-weight:600;font-size:20px">ngomten</p>
<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3">${escapeHtml(input.title)}</h1>
${input.paragraphs.map((paragraph) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.55">${escapeHtml(paragraph)}</p>`).join("\n")}
${input.button ? `<p style="margin:22px 0"><a href="${escapeHtml(input.button.url)}" style="display:inline-block;background:#1A1A1A;color:#FFF6E5;text-decoration:none;padding:11px 18px;border-radius:10px;font-weight:600;font-size:15px">${escapeHtml(input.button.label)}</a></p>
<p style="margin:0 0 14px;font-size:13px;line-height:1.5;color:#5E554A;word-break:break-all">${escapeHtml(input.button.url)}</p>` : ""}
${input.footnote ? `<p style="margin:18px 0 0;font-size:13px;line-height:1.5;color:#5E554A">${escapeHtml(input.footnote)}</p>` : ""}
</div></body></html>`;
  return { to: input.to, subject: input.subject, text, html };
}
