/** The landing page's waitlist: one email per person, checked the same way in the browser and on the server. */
export const WAITLIST_EMAIL_MAX = 320;

/** A tidy, lower-case address, or null when it does not look like an email. */
export function normalizeWaitlistEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  if (!email || email.length > WAITLIST_EMAIL_MAX) return null;
  return /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/.test(email) ? email : null;
}
