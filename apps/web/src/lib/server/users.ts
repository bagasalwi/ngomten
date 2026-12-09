import { db, schema } from "@ngomten/database";
import { and, eq, ne, or } from "drizzle-orm";

export const USER_PUBLIC_FIELDS = {
  id: schema.users.id,
  name: schema.users.name,
  username: schema.users.username,
  email: schema.users.email,
  role: schema.users.role,
  createdAt: schema.users.createdAt,
};

export const USER_INPUT_FIELDS = new Set(["name", "username", "email", "password", "confirmPassword"]);

export type UserFieldErrors = Partial<Record<"name" | "username" | "email" | "password" | "confirmPassword" | "form", string>>;

export function normalizeUsername(value: string): string {
  return value.trim();
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function validateUserInput(input: Record<string, unknown>, requirePassword: boolean) {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const username = typeof input.username === "string" ? normalizeUsername(input.username) : "";
  const email = typeof input.email === "string" ? normalizeEmail(input.email) : "";
  const password = typeof input.password === "string" ? input.password : "";
  const confirmPassword = typeof input.confirmPassword === "string" ? input.confirmPassword : "";
  const errors: UserFieldErrors = {};

  if (!name || name.length > 255) errors.name = "Nama wajib diisi (maksimal 255 karakter).";
  if (!/^[A-Za-z0-9_-]{3,64}$/.test(username)) errors.username = "Username 3–64 karakter: huruf, angka, garis bawah, atau tanda hubung.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255) errors.email = "Masukkan alamat email yang valid.";
  if (requirePassword || password) {
    if (password.length < 12 || password.length > 128) errors.password = "Password 12–128 karakter.";
    if (password !== confirmPassword) errors.confirmPassword = "Kedua password tidak sama.";
  } else if (confirmPassword) {
    errors.password = "Isi password baru dulu sebelum mengulanginya.";
  }

  return { errors, values: { name, username, email, password } };
}

export function hasUnsupportedUserFields(input: Record<string, unknown>): boolean {
  return Object.keys(input).some((key) => !USER_INPUT_FIELDS.has(key));
}

export function isSameOrigin(request: Request, requestUrl: URL): boolean {
  // An API token (checked in hooks.server.ts before any route runs) carries no cookie to forge.
  if (/^Bearer\s+(ngt|msk)_/i.test(request.headers.get("authorization") || "")) return true;
  return request.headers.get("origin") === requestUrl.origin;
}

export async function findDuplicateUser(username: string, email: string, excludeId?: string) {
  const duplicateCondition = or(eq(schema.users.username, username), eq(schema.users.email, email));
  return db
    .select({ id: schema.users.id, username: schema.users.username, email: schema.users.email })
    .from(schema.users)
    .where(excludeId ? and(duplicateCondition, ne(schema.users.id, excludeId)) : duplicateCondition)
    .limit(2);
}
