import { createHash, randomBytes } from "node:crypto";
import { db, schema } from "@ngomten/database";
import { and, desc, eq, isNull } from "drizzle-orm";

/**
 * Token API (0046): an agent works in one workspace with `Authorization: Bearer ngt_…`. The token
 * acts as the admin who made it, limited by its scopes; only its sha256 is stored.
 *
 * Scopes:
 * - content:read  — every GET (lists, content, outputs, downloads, caption runs)
 * - content:write — create, edit (title, type, origin, headline, category, source, caption), curate,
 *                   record downloads, caption runs
 * - render        — start renders
 * - delete        — move to Tempat sampah (and Hapus permanen for an admin's token)
 * - publish       — publish or mark posts (off unless chosen)
 */
export const API_SCOPES = ["content:read", "content:write", "render", "delete", "publish"] as const;
export type ApiScope = (typeof API_SCOPES)[number];
export const DEFAULT_SCOPES: ApiScope[] = ["content:read", "content:write", "render"];
export const SCOPE_LABEL: Record<ApiScope, string> = {
  "content:read": "Baca konten",
  "content:write": "Ubah konten",
  render: "Render",
  delete: "Hapus",
  publish: "Publikasikan",
};
export const isApiScope = (value: unknown): value is ApiScope => API_SCOPES.includes(value as ApiScope);

const TOKEN_PREFIX = "ngt_";
/** Tokens made before 9 Dec 2026 start with msk_; they keep working until they are revoked. */
const OLD_TOKEN_PREFIX = "msk_";
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const looksLikeToken = (value: string) => (value.startsWith(TOKEN_PREFIX) || value.startsWith(OLD_TOKEN_PREFIX)) && value.length > TOKEN_PREFIX.length + 20;

/** ngt_ + 40 random characters (≈ 233 bits). */
export function generateToken(): { token: string; hash: string; prefix: string } {
  const bytes = randomBytes(40);
  const body = Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join("");
  const token = `${TOKEN_PREFIX}${body}`;
  return { token, hash: hashToken(token), prefix: token.slice(0, 10) };
}

export interface ApiTokenView {
  id: string;
  name: string;
  prefix: string;
  scopes: ApiScope[];
  userId: string;
  createdBy: string | null;
  createdAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
}

function scopesOf(value: unknown): ApiScope[] {
  const raw = typeof value === "string" ? (() => { try { return JSON.parse(value); } catch { return []; } })() : value;
  return Array.isArray(raw) ? raw.filter(isApiScope) : [];
}

export function parseScopes(value: unknown): { scopes: ApiScope[] } | { error: string } {
  if (value === undefined) return { scopes: [...DEFAULT_SCOPES] };
  if (!Array.isArray(value) || value.some((scope) => !isApiScope(scope))) return { error: `scopes harus berisi: ${API_SCOPES.join(", ")}.` };
  const scopes = API_SCOPES.filter((scope) => value.includes(scope));
  if (!scopes.length) return { error: "Pilih minimal satu izin." };
  return { scopes };
}

export async function createApiToken(input: { workspaceId: string; userId: string; name: string; scopes: ApiScope[] }): Promise<{ token: string; view: ApiTokenView }> {
  const { token, hash, prefix } = generateToken();
  const now = new Date();
  const view: ApiTokenView = { id: `tok_${now.getTime()}_${Math.random().toString(36).slice(2, 8)}`, name: input.name, prefix, scopes: input.scopes, userId: input.userId, createdBy: input.userId, createdAt: now, lastUsedAt: null, revokedAt: null };
  await db.insert(schema.apiTokens).values({ id: view.id, workspaceId: input.workspaceId, userId: input.userId, name: input.name, tokenHash: hash, tokenPrefix: prefix, scopes: input.scopes, createdBy: input.userId, createdAt: now });
  return { token, view };
}

export async function listApiTokens(workspaceId: string): Promise<ApiTokenView[]> {
  const rows = await db.select().from(schema.apiTokens).where(eq(schema.apiTokens.workspaceId, workspaceId)).orderBy(desc(schema.apiTokens.createdAt));
  return rows.map((row) => ({ id: row.id, name: row.name, prefix: row.tokenPrefix, scopes: scopesOf(row.scopes), userId: row.userId, createdBy: row.createdBy, createdAt: row.createdAt, lastUsedAt: row.lastUsedAt, revokedAt: row.revokedAt }));
}

/** Cabut: the token stops at once. False when it is not this workspace's or already revoked. */
export async function revokeApiToken(workspaceId: string, tokenId: string, actorId: string): Promise<boolean> {
  const [row] = await db.select({ id: schema.apiTokens.id }).from(schema.apiTokens)
    .where(and(eq(schema.apiTokens.id, tokenId), eq(schema.apiTokens.workspaceId, workspaceId), isNull(schema.apiTokens.revokedAt))).limit(1);
  if (!row) return false;
  await db.update(schema.apiTokens).set({ revokedAt: new Date(), revokedBy: actorId }).where(eq(schema.apiTokens.id, tokenId));
  return true;
}

export interface ResolvedToken { id: string; name: string; scopes: ApiScope[]; workspaceId: string; userId: string }

/** The live token for a Bearer value (null when unknown or revoked); notes when it was last used. */
export async function resolveApiToken(value: string, now = new Date()): Promise<ResolvedToken | null> {
  if (!looksLikeToken(value)) return null;
  const [row] = await db.select().from(schema.apiTokens).where(eq(schema.apiTokens.tokenHash, hashToken(value))).limit(1);
  if (!row || row.revokedAt) return null;
  // At most one write a minute per token.
  if (!row.lastUsedAt || now.getTime() - new Date(row.lastUsedAt).getTime() > 60_000) {
    await db.update(schema.apiTokens).set({ lastUsedAt: now }).where(eq(schema.apiTokens.id, row.id)).catch(() => undefined);
  }
  return { id: row.id, name: row.name, scopes: scopesOf(row.scopes), workspaceId: row.workspaceId, userId: row.userId };
}

/** API paths a token may call; everything else (settings, members, tokens, social accounts) is refused. */
const TOKEN_PATHS = [/^\/api\/content(\/|$)/, /^\/api\/outputs\//, /^\/api\/slides\//, /^\/api\/captions\//, /^\/api\/renders\//, /^\/api\/assets\/[^/]+\/thumbnail$/, /^\/api\/workspace-prefs$/];
const PUBLISH_PATHS = [/^\/api\/outputs\/[^/]+\/(publish|manual-posts)$/, /^\/api\/content\/[^/]+\/publications$/];
const RENDER_PATHS = [/^\/api\/outputs\/[^/]+\/render$/, /^\/api\/content\/[^/]+\/outputs\/[^/]+\/render$/, /^\/api\/renders\//];

/** The scope a request needs, or null when tokens may not call that path at all. */
export function requiredScope(method: string, pathname: string): ApiScope | null {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (!TOKEN_PATHS.some((pattern) => pattern.test(path))) return null;
  const verb = method.toUpperCase();
  if (PUBLISH_PATHS.some((pattern) => pattern.test(path))) return "publish";
  if (verb === "GET" || verb === "HEAD") return "content:read";
  // Deleting a content, an output or a page needs "delete"; other DELETEs (discarding caption options) are edits.
  // Starting and stopping a render (DELETE …/render is "Batalkan render") both need "render".
  if (RENDER_PATHS.some((pattern) => pattern.test(path))) return "render";
  if (verb === "DELETE") return /^\/api\/(content|outputs|slides)\/[^/]+$/.test(path) ? "delete" : "content:write";
  return "content:write";
}
