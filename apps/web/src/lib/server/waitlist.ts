import { db, schema } from "@mokusocial/database";
import { count, eq, gt } from "drizzle-orm";

/** When an App Admin last opened the Waitlist page (app_settings, one row per admin). */
const seenKey = (userId: string) => `waitlist.seen.${userId}`;

export async function waitlistSeenAt(userId: string): Promise<Date | null> {
  const [row] = await db.select().from(schema.appSettings).where(eq(schema.appSettings.key, seenKey(userId))).limit(1);
  const at = row?.value?.at ? new Date(String(row.value.at)) : null;
  return at && !Number.isNaN(at.getTime()) ? at : null;
}

/** Sign-ups since this admin last looked (all of them before the first visit). */
export async function waitlistNewCount(userId: string): Promise<number> {
  const seen = await waitlistSeenAt(userId);
  const [{ total }] = await db.select({ total: count() }).from(schema.waitlistSignups)
    .where(seen ? gt(schema.waitlistSignups.createdAt, seen) : undefined);
  return Number(total) || 0;
}

export async function markWaitlistSeen(userId: string, at = new Date()): Promise<void> {
  const value = { at: at.toISOString() };
  await db.insert(schema.appSettings)
    .values({ key: seenKey(userId), value, description: "Last time this App Admin opened the waitlist" })
    .onDuplicateKeyUpdate({ set: { value, updatedAt: new Date() } });
}
