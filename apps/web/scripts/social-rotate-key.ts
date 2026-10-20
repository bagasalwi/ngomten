// Re-encrypt every social account secret with the current SOCIAL_SECRETS_KEY.
//
// Key rotation:
//   1. In .env, set SOCIAL_SECRETS_KEY_OLD to the current key and SOCIAL_SECRETS_KEY to a new one
//      (openssl rand -base64 32), then restart web, worker and social-service.
//   2. Run:  bun --env-file=../../.env scripts/social-rotate-key.ts
//   3. Remove SOCIAL_SECRETS_KEY_OLD from .env and restart again.
// Prints counts only, never a secret.
import { db, schema } from "@mokusocial/database";
import { eq, isNotNull } from "drizzle-orm";
import { decryptSecret, encryptSecret } from "@mokusocial/publishing";

const rows = await db.select({ id: schema.socialAccounts.id, secretData: schema.socialAccounts.secretData }).from(schema.socialAccounts).where(isNotNull(schema.socialAccounts.secretData));
let rotated = 0, failed = 0;
for (const row of rows) {
  try {
    const value = decryptSecret(row.secretData!);
    await db.update(schema.socialAccounts).set({ secretData: encryptSecret(value) }).where(eq(schema.socialAccounts.id, row.id));
    rotated++;
  } catch {
    failed++;
  }
}
console.log(`Re-encrypted ${rotated} account secret(s); ${failed} could not be decrypted with SOCIAL_SECRETS_KEY or SOCIAL_SECRETS_KEY_OLD.`);
process.exit(failed ? 1 : 0);
