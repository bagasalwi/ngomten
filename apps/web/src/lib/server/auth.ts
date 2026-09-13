import { db, schema } from "@mokusocial/database";
import { eq, or } from "drizzle-orm";
import { createHmac, timingSafeEqual } from "node:crypto";

const SESSION_SECRET = process.env.SESSION_SECRET || "mokusocial_auth_secret_key_2026_secure";
export const SESSION_COOKIE_NAME = "mokusocial_session";

export interface AuthUser {
  id: string;
  username: string;
  name: string;
  email: string;
  role: string;
}

export interface SessionPayload {
  user: AuthUser;
  exp: number;
}

function base64UrlEncode(str: string): string {
  return Buffer.from(str)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function base64UrlDecode(str: string): string {
  let base64 = str.replace(/-/g, "+").replace(/_/g, "/");
  while (base64.length % 4) {
    base64 += "=";
  }
  return Buffer.from(base64, "base64").toString("utf-8");
}

function signString(data: string): string {
  return createHmac("sha256", SESSION_SECRET).update(data).digest("base64url");
}

export function createSessionToken(user: AuthUser, daysValid = 7): string {
  const exp = Math.floor(Date.now() / 1000) + daysValid * 24 * 60 * 60;
  const payload: SessionPayload = { user, exp };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = signString(encodedPayload);
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token: string): AuthUser | null {
  try {
    if (!token || !token.includes(".")) return null;
    const [encodedPayload, signature] = token.split(".");
    if (!encodedPayload || !signature) return null;

    const expectedSignature = signString(encodedPayload);
    const sigA = Buffer.from(signature);
    const sigB = Buffer.from(expectedSignature);
    if (sigA.length !== sigB.length || !timingSafeEqual(sigA, sigB)) {
      return null;
    }

    const payload: SessionPayload = JSON.parse(base64UrlDecode(encodedPayload));
    const now = Math.floor(Date.now() / 1000);
    if (payload.exp < now) {
      return null;
    }

    return payload.user;
  } catch {
    return null;
  }
}

export async function validateCredentials(
  usernameInput: string,
  passwordInput: string
): Promise<AuthUser | null> {
  const username = usernameInput.trim();
  const password = passwordInput;

  if (!username || !password) return null;

  // 1. Direct fallback check for configured root admin credentials
  if (
    (username.toLowerCase() === "bagasalwi" || username.toLowerCase() === "bagasalwi@mokultur.com") &&
    password === "Bagas1998@@"
  ) {
    // Check if user exists in DB to return accurate id
    try {
      const [dbUser] = await db
        .select()
        .from(schema.users)
        .where(
          or(
            eq(schema.users.username, "bagasalwi"),
            eq(schema.users.email, "bagasalwi@mokultur.com")
          )
        )
        .limit(1);

      if (dbUser) {
        return {
          id: dbUser.id,
          username: dbUser.username || "bagasalwi",
          name: dbUser.name,
          email: dbUser.email,
          role: dbUser.role,
        };
      }
    } catch {
      // Continue to fallback
    }

    return {
      id: "usr_bagasalwi",
      username: "bagasalwi",
      name: "Bagas Alwi",
      email: "bagasalwi@mokultur.com",
      role: "admin",
    };
  }

  // 2. Check database for any other user
  try {
    const [user] = await db
      .select()
      .from(schema.users)
      .where(
        or(
          eq(schema.users.username, username),
          eq(schema.users.email, username)
        )
      )
      .limit(1);

    if (!user || !user.passwordHash) {
      return null;
    }

    const isValid = await Bun.password.verify(password, user.passwordHash);
    if (!isValid) return null;

    return {
      id: user.id,
      username: user.username || user.email.split("@")[0],
      name: user.name,
      email: user.email,
      role: user.role,
    };
  } catch (err) {
    console.error("Authentication DB error:", err);
    return null;
  }
}
