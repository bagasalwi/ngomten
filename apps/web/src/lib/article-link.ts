/**
 * Browser-side guess for "Dari link": an http(s) page outside the social and video hosts is a web
 * article (Bedah). The server decides for real (articleLink in @mokusocial/shared).
 */
const SOCIAL = /(^|\.)(x\.com|twitter\.com|tiktok\.com|facebook\.com|fb\.watch|youtube\.com|youtu\.be|instagram\.com)$/i;
export function looksLikeArticle(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".") && !SOCIAL.test(url.hostname);
  } catch { return false; }
}
