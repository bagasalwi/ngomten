import { db, schema } from "@mokusocial/database";
import { inArray } from "drizzle-orm";
import { activityDetails } from "../activity";

/** For Riwayat aktivitas: who each actor is ("@bagas") and which entries were undone already. */
export async function activityContext(auditLogs: Array<{ actorId: string | null; eventType: string; details: unknown }>) {
  const ids = [...new Set(auditLogs.map((log) => log.actorId).filter((id): id is string => Boolean(id) && id !== "system"))];
  const users = ids.length ? await db.select({ id: schema.users.id, name: schema.users.name, username: schema.users.username }).from(schema.users).where(inArray(schema.users.id, ids)) : [];
  const actorNames = Object.fromEntries(users.map((user) => [user.id, user.username ? `@${user.username}` : user.name]));
  const undone = auditLogs.filter((log) => log.eventType === "change.undone").map((log) => activityDetails(log.details).undoes).filter((id): id is string => typeof id === "string");
  return { actorNames, undone };
}
