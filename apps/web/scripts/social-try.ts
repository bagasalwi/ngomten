// Try one real social account, outside the job queue (operators only; reads the database).
//
//   bun --env-file=../../.env scripts/social-try.ts --workspace <id> --platform instagram --check
//   bun --env-file=../../.env scripts/social-try.ts --workspace <id> --platform tiktok --publish <storage key> --caption "Uji"
//
// --check   asks the platform whether the saved session still works (no post).
// --publish posts one file that is already in storage (e.g. social/<workspace>/up_….jpg or a
//           render), exactly as the worker would (Instagram: --kind photo|carousel|video|reels|story).
// Never prints sessions, passwords or proxies. Connect the account in Akun publikasi first (the
// login itself needs the person: Instagram may ask for a code, TikTok for the login window).
import { db, schema } from "@mokusocial/database";
import { and, eq } from "drizzle-orm";
import { getStorageProvider, LocalStorageProvider } from "@mokusocial/storage";
import { decryptSecret, encryptSecret, socialService } from "@mokusocial/publishing";

const arg = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
const workspace = arg("workspace"), platform = arg("platform");
if (!workspace || (platform !== "instagram" && platform !== "tiktok")) { console.error("Need --workspace <id> --platform instagram|tiktok"); process.exit(2); }
const [account] = await db.select().from(schema.socialAccounts).where(and(eq(schema.socialAccounts.workspaceId, workspace), eq(schema.socialAccounts.platform, platform))).limit(1);
if (!account?.secretData) { console.error(`No connected ${platform} account in ${workspace}. Connect it in Akun publikasi.`); process.exit(1); }
const secret = decryptSecret<any>(account.secretData);
const service = socialService();
console.log(`Account @${account.username} (${platform}), status ${account.status}, proxy ${account.proxyHint || "none"}`);

if (process.argv.includes("--check")) {
  const result = await service.post<any>(platform === "instagram" ? "/ig/check" : "/tt/check", { settings: secret.settings, account: secret.account, proxy: secret.proxy || null });
  if (platform === "instagram" && result.settings) await db.update(schema.socialAccounts).set({ secretData: encryptSecret({ ...secret, settings: result.settings }) }).where(eq(schema.socialAccounts.id, account.id));
  console.log(result.ok ? "Session OK" : `Session NOT OK: ${result.message} (${result.errorClass || "?"})`);
  process.exit(result.ok ? 0 : 1);
}

const key = arg("publish");
if (!key) { console.error("Use --check or --publish <storage key>"); process.exit(2); }
const storage = getStorageProvider();
if (!(storage instanceof LocalStorageProvider)) throw new Error("local storage only");
const file = storage.getAbsoluteFilePath(key);
const caption = arg("caption") || "Uji publikasi Mokusocial";
const result = platform === "instagram"
  ? await service.post<any>("/ig/publish", { settings: secret.settings, username: account.username, password: secret.password || null, proxy: secret.proxy || null, kind: arg("kind") || "photo", files: [file], caption, options: {} }, 20 * 60_000)
  : await service.post<any>("/tt/publish", { account: secret.account, username: account.username, proxy: secret.proxy || null, file, caption, options: { visibility: arg("visibility") || "private" } }, 20 * 60_000);
if (platform === "instagram" && result.settings) await db.update(schema.socialAccounts).set({ secretData: encryptSecret({ ...secret, settings: result.settings }) }).where(eq(schema.socialAccounts.id, account.id));
console.log(result.outcome === "published" ? `Published: ${result.result?.url || result.result?.id}` : `${result.outcome}: ${result.message} (${result.errorClass || "?"})`);
process.exit(result.outcome === "published" ? 0 : 1);
