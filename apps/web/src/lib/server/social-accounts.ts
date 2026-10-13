import { schema } from "@mokusocial/database";

type SocialAccountRow = typeof schema.socialAccounts.$inferSelect;

/** Columns that are safe to send to a browser: everything except the stored credentials. */
export const SOCIAL_ACCOUNT_PUBLIC_FIELDS = {
  id: schema.socialAccounts.id,
  platform: schema.socialAccounts.platform,
  displayName: schema.socialAccounts.displayName,
  externalAccountId: schema.socialAccounts.externalAccountId,
  credentialExpiresAt: schema.socialAccounts.credentialExpiresAt,
  metadata: schema.socialAccounts.metadata,
  isActive: schema.socialAccounts.isActive,
  createdAt: schema.socialAccounts.createdAt,
  updatedAt: schema.socialAccounts.updatedAt,
};

function storedToken(credentialData: string | null | undefined): string {
  if (!credentialData) return "";
  try {
    const parsed = JSON.parse(credentialData);
    return String(parsed?.token || parsed?.accessToken || "");
  } catch {
    return credentialData;
  }
}

/** A social account without `credentialData`; only whether a token exists and a short masked hint. */
export function publicSocialAccount(account: SocialAccountRow) {
  const { credentialData, ...rest } = account;
  const token = storedToken(credentialData);
  return {
    ...rest,
    hasToken: Boolean(credentialData),
    tokenSnippet: token.length >= 16 ? `${token.slice(0, 4)}…${token.slice(-4)}` : token ? "••••" : "",
  };
}
