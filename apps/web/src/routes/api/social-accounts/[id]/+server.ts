import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";

export const GET: RequestHandler = async ({ params }) => {
  const [account] = await db
    .select()
    .from(schema.socialAccounts)
    .where(eq(schema.socialAccounts.id, params.id))
    .limit(1);

  if (!account) {
    throw error(404, "Social account not found");
  }

  // Mask token for security
  let hasToken = false;
  let tokenSnippet = "";
  if (account.credentialData) {
    hasToken = true;
    try {
      const parsed = JSON.parse(account.credentialData);
      const rawToken = parsed.token || parsed.accessToken || "";
      tokenSnippet = rawToken ? `${rawToken.slice(0, 6)}...${rawToken.slice(-4)}` : "";
    } catch {
      tokenSnippet = `${account.credentialData.slice(0, 6)}...${account.credentialData.slice(-4)}`;
    }
  }

  return json({
    ...account,
    hasToken,
    tokenSnippet,
  });
};

export const PATCH: RequestHandler = async ({ params, request }) => {
  try {
    const body = await request.json();
    const [existing] = await db
      .select()
      .from(schema.socialAccounts)
      .where(eq(schema.socialAccounts.id, params.id))
      .limit(1);

    if (!existing) {
      throw error(404, "Social account not found");
    }

    const updates: Record<string, any> = {
      updatedAt: new Date(),
    };

    if (body.displayName !== undefined) updates.displayName = String(body.displayName);
    if (body.externalAccountId !== undefined) updates.externalAccountId = String(body.externalAccountId).trim();
    if (body.isActive !== undefined) updates.isActive = Boolean(body.isActive);

    // Metadata update (e.g. apiBaseUrl, defaultCollaborators)
    const currentMeta = (existing.metadata || {}) as Record<string, any>;
    const newMeta = { ...currentMeta };

    if (body.apiBaseUrl !== undefined) newMeta.apiBaseUrl = String(body.apiBaseUrl).trim();
    if (body.defaultCollaborators !== undefined) {
      const collabs = Array.isArray(body.defaultCollaborators)
        ? body.defaultCollaborators
        : String(body.defaultCollaborators)
            .split(/[, ]/)
            .map((s) => s.trim().replace(/^@/, ""))
            .filter(Boolean);
      newMeta.defaultCollaborators = collabs;
    }
    if (body.pageId !== undefined) newMeta.pageId = String(body.pageId).trim();
    updates.metadata = newMeta;

    // CredentialData update (if new token provided)
    if (body.token !== undefined && body.token.trim()) {
      const token = body.token.trim();
      let credObj: Record<string, any> = {};
      try {
        credObj = JSON.parse(existing.credentialData);
      } catch {
        credObj = { token: existing.credentialData };
      }
      credObj.token = token;
      credObj.accessToken = token;
      credObj.updatedAt = new Date().toISOString();
      updates.credentialData = JSON.stringify(credObj);
    }

    await db
      .update(schema.socialAccounts)
      .set(updates)
      .where(eq(schema.socialAccounts.id, params.id));

    const [updated] = await db
      .select()
      .from(schema.socialAccounts)
      .where(eq(schema.socialAccounts.id, params.id))
      .limit(1);

    return json({ success: true, account: updated });
  } catch (err: any) {
    return json({ success: false, error: err.message || "Failed to update account" }, { status: 400 });
  }
};
