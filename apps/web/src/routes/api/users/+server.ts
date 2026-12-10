import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@ngomten/database";
import { isWorkspaceRole } from "@ngomten/database";
import { requireAdmin } from "$lib/server/auth";
import {
  USER_PUBLIC_FIELDS,
  findDuplicateUser,
  hasUnsupportedUserFields,
  isSameOrigin,
  validateUserInput,
} from "$lib/server/users";
import { getWorkspace, setMember } from "$lib/server/workspace-admin";
import { listUsers, parseTier } from "$lib/server/user-directory";
import { audit, temporaryPassword } from "$lib/server/members";

function authError(error: unknown) {
  return error instanceof Error && error.message === "FORBIDDEN" ? json({ error: "Forbidden" }, { status: 403 }) : json({ error: "Unauthorized" }, { status: 401 });
}

export const GET: RequestHandler = async ({ locals, url }) => {
  try { await requireAdmin((locals as any).user || null); } catch (err) { return authError(err); }
  return json(await listUsers({
    q: url.searchParams.get("q") || "",
    tier: parseTier(url.searchParams.get("tier")),
    page: Number(url.searchParams.get("page") || 1) || 1,
    limit: Number(url.searchParams.get("limit") || 25) || 25,
  }));
};

/**
 * A new account { name, username, email, password?, confirmPassword?, workspaceId?, workspaceRole? }.
 * Without a password the server makes a one-time one (returned once). With a workspace the
 * account joins it at once.
 */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  let actor;
  try { actor = await requireAdmin((locals as any).user || null); } catch (err) { return authError(err); }
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "Invalid input" }, { status: 400 });
  }
  const { workspaceId, workspaceRole, ...fields } = body as Record<string, unknown>;
  if (hasUnsupportedUserFields(fields)) return json({ error: "Unsupported user fields." }, { status: 400 });
  const generated = !fields.password ? temporaryPassword() : "";
  const workspace = typeof workspaceId === "string" && workspaceId ? await getWorkspace(workspaceId) : null;
  if (workspaceId && !workspace) return json({ error: "Workspace tidak ditemukan.", fields: { workspaceId: "Pilih workspace yang ada." } }, { status: 400 });
  if (workspace && !isWorkspaceRole(workspaceRole)) return json({ error: "Pilih peran di workspace: Admin atau Creator." }, { status: 400 });
  const { errors, values } = validateUserInput(generated ? { ...fields, password: generated, confirmPassword: generated } : fields, true);
  if (Object.keys(errors).length) return json({ error: "Periksa kembali isian yang ditandai.", fields: errors }, { status: 400 });
  const duplicate = await findDuplicateUser(values.username, values.email);
  if (duplicate.length) {
    const fields: Record<string, string> = {};
    if (duplicate.some((user) => user.username?.toLowerCase() === values.username.toLowerCase())) fields.username = "Username sudah dipakai.";
    if (duplicate.some((user) => user.email.toLowerCase() === values.email.toLowerCase())) fields.email = "Email sudah dipakai.";
    return json({ error: "Username atau email sudah dipakai.", fields }, { status: 409 });
  }
  try {
    const id = "usr_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8);
    const passwordHash = await Bun.password.hash(values.password, { algorithm: "argon2id" });
    const createdAt = new Date();
    // A password the App Admin typed is a temporary one: the owner chooses their own at first sign-in.
    await db.insert(schema.users).values({ id, name: values.name, username: values.username, email: values.email, passwordHash, role: "editor", mustChangePassword: true, createdAt });
    if (workspace && isWorkspaceRole(workspaceRole)) {
      await setMember(workspace.id, id, workspaceRole);
      await audit("workspace.member_added", workspace.id, actor.id, { userId: id, role: workspaceRole, created: true, byAppAdmin: true });
    }
    return json({
      user: { id, name: values.name, username: values.username, email: values.email, role: "editor", createdAt },
      ...(generated ? { temporaryPassword: generated } : {}),
    }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (err: any) {
    if (err?.code === "ER_DUP_ENTRY" || err?.cause?.code === "ER_DUP_ENTRY") return json({ error: "Username atau email sudah dipakai." }, { status: 409 });
    console.error("User creation failed", err);
    return json({ error: "Akun gagal dibuat. Coba lagi." }, { status: 500 });
  }
};
