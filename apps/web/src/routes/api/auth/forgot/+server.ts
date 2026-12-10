import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { eq, or } from "drizzle-orm";
import { db, schema } from "@ngomten/database";
import { isSameOrigin } from "$lib/server/users";
import { clientAddress, LIMITS, rateLimited } from "$lib/server/rate-limit";
import { appUrl, composeMail, mailEnabled, sendMail } from "$lib/server/mail";
import { authTokenPath, createAuthToken } from "$lib/server/auth-tokens";
import { auditAccount } from "$lib/server/account";

/**
 * Lupa password: emails a link (30 minutes) to the account's address. The answer is the same
 * whether or not the account exists, so the form cannot be used to find accounts. Without email
 * on this server it says so (the admin hands out a temporary password instead).
 */
export const POST: RequestHandler = async ({ request, url, getClientAddress }) => {
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  if (!mailEnabled()) return json({ success: false, mail: false, error: "Server ini belum bisa mengirim email. Minta admin workspace Anda membuat password sementara." }, { status: 503 });
  const body = await request.json().catch(() => null);
  const account = typeof body?.account === "string" ? body.account.trim().slice(0, 255) : "";
  if (!account) return json({ success: false, error: "Isi username atau email akun Anda." }, { status: 400 });
  if (rateLimited(`forgot-ip:${clientAddress(request, getClientAddress)}`, LIMITS.forgotByAddress)) {
    return json({ success: false, error: "Terlalu banyak permintaan. Tunggu 15 menit lalu coba lagi." }, { status: 429, headers: { "Retry-After": "900" } });
  }
  const sent = { success: true, message: "Kalau akun itu ada, link untuk membuat password baru sudah dikirim ke emailnya. Link berlaku 30 menit." };
  if (rateLimited(`forgot-account:${account.toLowerCase()}`, LIMITS.forgotByAccount)) return json(sent);
  const [user] = await db.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email, username: schema.users.username })
    .from(schema.users).where(or(eq(schema.users.username, account), eq(schema.users.email, account.toLowerCase()))).limit(1);
  if (!user) return json(sent);
  const token = await createAuthToken(user.id, "reset");
  const result = await sendMail(composeMail({
    to: user.email,
    subject: "Ngomten: buat password baru",
    title: "Buat password baru",
    paragraphs: [
      `Halo ${user.name}, ada permintaan untuk membuat password baru akun @${user.username || user.email.split("@")[0]}.`,
      "Buka link di bawah dalam 30 menit. Link hanya bisa dipakai sekali.",
    ],
    button: { label: "Buat password baru", url: appUrl(authTokenPath(token), url.origin) },
    footnote: "Kalau Anda tidak memintanya, abaikan email ini: password Anda tidak berubah.",
  }));
  await auditAccount("account.reset_link_sent", user.id, null, { delivered: result.ok });
  return json(sent);
};
