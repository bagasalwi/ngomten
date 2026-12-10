import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { requireAppAdmin } from "$lib/server/workspace";
import { composeMail, mailEnabled, sendMail } from "$lib/server/mail";

/** App Admin: a test email to their own address (the answer carries the SMTP error, without the password). */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const user = requireAppAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  if (!mailEnabled()) return json({ ok: false, error: "Email belum diatur: isi SMTP_HOST, SMTP_USER, SMTP_PASSWORD dan MAIL_FROM di .env server." }, { status: 503 });
  const result = await sendMail(composeMail({
    to: user.email,
    subject: "Ngomten: email uji",
    title: "Email dari Ngomten sudah jalan",
    paragraphs: [`Halo ${user.name}, ini email uji dari halaman Pengaturan.`, "Lupa password, undangan anggota, dan pemberitahuan masuk dari perangkat baru akan dikirim dengan cara yang sama."],
  }));
  return json(result.ok ? { ok: true, to: user.email } : { ok: false, error: result.error }, { status: result.ok ? 200 : 502 });
};
