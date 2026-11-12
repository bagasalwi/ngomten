/**
 * "Sumber gambar" in a caption (12 Nov 2026): the credit line for pictures found with Cari gambar
 * ("Sumber gambar: CBR, Reddit"), kept as the last of the caption's Hak cipta lines. Pure and
 * without imports, so the caption's own parser (which also runs in the browser) can read it.
 */
const clean = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");

export const IMAGE_CREDIT_LABEL = "Sumber gambar";

export function isImageCreditLine(line: unknown): boolean {
  return typeof line === "string" && /^sumber gambar\s*:/i.test(line.trim());
}

export const uniqueSites = (sites: readonly unknown[]) => [...new Set(sites.map((site) => clean(site, 80)).filter(Boolean))];

/** "Sumber gambar: CBR, Reddit", or "" without a site. */
export function imageCreditLine(sites: readonly string[]): string {
  const names = uniqueSites(sites);
  return names.length ? `${IMAGE_CREDIT_LABEL}: ${names.join(", ")}` : "";
}

/** The Hak cipta lines with the credit as their last line (an older credit replaced; none when ""). */
export function withImageCredit(lines: readonly string[], credit: string): string[] {
  const kept = lines.filter((line) => !isImageCreditLine(line));
  return credit ? [...kept, credit] : kept;
}

const sitesOfLine = (line: string) => uniqueSites(line.replace(/^[^:]*:/, "").split(","));
const sameSites = (a: string[], b: string[]) => a.length === b.length && a.every((site) => b.includes(site));

/**
 * What a caption's Hak cipta lines become when the web pictures its designs use are `sites`, or
 * null to leave the caption alone. The caption follows the pictures only when they change: the
 * sites it last followed are `recorded` (a caption without a record is read from its own line),
 * so a line the person reworded or removed stays that way until another picture is used.
 */
export function nextImageCredit(input: { copyright: readonly string[]; recorded: readonly string[] | null | undefined; sites: readonly string[] }): { copyright: string[]; sites: string[] } | null {
  const sites = uniqueSites(input.sites);
  const line = input.copyright.find(isImageCreditLine);
  const recorded = Array.isArray(input.recorded) ? uniqueSites(input.recorded) : line ? sitesOfLine(line) : [];
  if (sameSites(recorded, sites)) return null;
  return { copyright: withImageCredit(input.copyright, imageCreditLine(sites)), sites };
}
