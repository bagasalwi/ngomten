/**
 * App Admin accounts from the server's shell, for when nobody can sign in any more.
 *
 *   bun --env-file=.env scripts/admin.ts list
 *   bun --env-file=.env scripts/admin.ts create <username> <email> [--name "Nama"]
 *   bun --env-file=.env scripts/admin.ts reset-password <username> [--no-2fa]
 *
 * create and reset-password print a temporary password once; the owner must choose their own at
 * the next sign-in. reset-password also signs that account out everywhere, and --no-2fa turns its
 * two-step verification off (for a lost phone without recovery codes).
 */
import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db, poolConnection, schema } from "../packages/database/src";

const [command, ...rest] = process.argv.slice(2);
const flag = (name: string) => rest.includes(name);
const option = (name: string) => { const i = rest.indexOf(name); return i >= 0 ? rest[i + 1] : undefined; };
const positional = rest.filter((arg, i) => !arg.startsWith("--") && !(i > 0 && rest[i - 1] === "--name"));
const usage = "Pakai: admin.ts list | create <username> <email> [--name \"Nama\"] | reset-password <username> [--no-2fa]";
// 18 characters from an alphabet without look-alikes (no 0/O, 1/l/I).
const temporaryPassword = () => [...randomBytes(18)].map((b) => "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 56]).join("");

let code = 0;
try {
  if (command === "list") {
    const admins = await db.select({ username: schema.users.username, email: schema.users.email, name: schema.users.name }).from(schema.users).where(eq(schema.users.role, "admin"));
    console.log(admins.length ? admins.map((a) => `${a.username ?? "-"}\t${a.email}\t${a.name}`).join("\n") : "Belum ada App Admin.");
  } else if (command === "create") {
    const [usernameRaw, emailRaw] = positional;
    const username = (usernameRaw || "").trim().toLowerCase();
    const email = (emailRaw || "").trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,64}$/.test(username) || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error(usage);
    const [taken] = await db.select({ id: schema.users.id }).from(schema.users).where(sql`${schema.users.username} = ${username} OR ${schema.users.email} = ${email}`).limit(1);
    if (taken) throw new Error("Username atau email itu sudah dipakai. Untuk akun yang ada, pakai reset-password.");
    const password = temporaryPassword();
    await db.insert(schema.users).values({
      id: `usr_${username.replace(/[^a-z0-9]+/g, "_")}_${randomBytes(3).toString("hex")}`,
      email, username, name: (option("--name") || username).trim(), role: "admin", mustChangePassword: true,
      passwordHash: await Bun.password.hash(password, { algorithm: "argon2id" }),
    });
    console.log(`App Admin "${username}" dibuat.\nPassword sementara (sekali tampil): ${password}\nPemiliknya wajib menggantinya saat masuk.`);
  } else if (command === "reset-password") {
    const username = (positional[0] || "").trim().toLowerCase();
    if (!username) throw new Error(usage);
    const [user] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.username, username)).limit(1);
    if (!user) throw new Error(`Tidak ada akun dengan username "${username}". Lihat: admin.ts list`);
    const password = temporaryPassword();
    await db.update(schema.users).set({
      passwordHash: await Bun.password.hash(password, { algorithm: "argon2id" }),
      mustChangePassword: true, sessionVersion: sql`${schema.users.sessionVersion} + 1`, updatedAt: new Date(),
    }).where(eq(schema.users.id, user.id));
    if (flag("--no-2fa")) await db.delete(schema.userTwoFactor).where(eq(schema.userTwoFactor.userId, user.id));
    console.log(`Password "${username}" direset; akun ini keluar dari semua perangkat${flag("--no-2fa") ? " dan verifikasi dua langkahnya dimatikan" : ""}.\nPassword sementara (sekali tampil): ${password}`);
  } else {
    throw new Error(usage);
  }
} catch (cause) {
  console.error(cause instanceof Error ? cause.message : cause);
  code = 1;
} finally {
  await poolConnection.end();
}
process.exit(code);
