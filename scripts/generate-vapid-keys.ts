/**
 * Prints a new VAPID key pair for push notifications (nothing is written anywhere).
 *
 *   bun scripts/generate-vapid-keys.ts
 *
 * Put the three lines in the server's .env (web and worker read the same file) and restart both.
 * Keep the pair for good: a new pair ends every browser's subscription (people turn it on again).
 */
import { generateVapidKeys } from "../packages/content-engine/src/push/web-push";

const keys = generateVapidKeys();
console.log(`VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${keys.privateKey}`);
console.log("VAPID_SUBJECT=mailto:admin@example.com");
