import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getAiConfig } from "@mokusocial/database";
import { adminGuard } from "$lib/server/auth";
import { attemptWebSearch, hostOfUrl } from "@mokusocial/caption-engine";

/** A work every search service knows: the test is about the connection, not the answer. */
const TEST_QUERY = "Spirited Away Studio Ghibli";

/**
 * POST { apiBaseUrl?, apiKey?, searchApiKey? } — App Admin. Runs one web search the way a caption
 * does (Tavily with a key, else the AI proxy's /v1/search) and says what came back. Blank fields
 * use what is stored, so the form can be tested before or after saving.
 */
export const POST: RequestHandler = async ({ request, locals }) => {
  const denied = await adminGuard(locals);
  if (denied) return denied;
  const current = await getAiConfig();
  const body = await request.json().catch(() => ({}));
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

  const apiBase = text(body.apiBaseUrl) || current.apiBaseUrl;
  const searchApiKey = text(body.searchApiKey) || current.searchApiKey || "";
  // A stored key belongs to its endpoint: never send it to a new host.
  const sameHost = hostOfUrl(apiBase) === hostOfUrl(current.apiBaseUrl);
  const apiKey = text(body.apiKey) || (sameHost ? current.apiKey : "");
  if (!searchApiKey && !apiKey) {
    return json({ success: false, error: "Masukkan API key untuk endpoint baru, atau Tavily API key, sebelum menguji pencarian." }, { status: 400 });
  }

  const startTime = Date.now();
  const attempt = await attemptWebSearch(apiBase, apiKey, TEST_QUERY, 15000, searchApiKey);
  const latencyMs = Date.now() - startTime;
  if (attempt.web) {
    return json({ success: true, via: attempt.via, latencyMs, count: attempt.web.sources.length, firstTitle: attempt.web.sources[0]?.title ?? "" });
  }

  const tavily = attempt.via === "tavily";
  let error = "Layanan pencarian tidak bisa dihubungi (timeout atau jaringan). Coba lagi.";
  if (attempt.reason === "no_route") {
    error = "Provider Anthropic tidak punya pencarian web sendiri. Isi Tavily API key, lalu tes lagi.";
  } else if (attempt.reason === "http") {
    const refused = attempt.status === 401 || attempt.status === 403;
    if (tavily) error = refused ? `Tavily menolak kuncinya (HTTP ${attempt.status}). Periksa Tavily API key.` : `Tavily menjawab HTTP ${attempt.status}. Periksa kuota akun Tavily, lalu coba lagi.`;
    else error = attempt.status === 404 || attempt.status === 405
      ? `Proxy AI ini tidak punya endpoint /v1/search (HTTP ${attempt.status}). Isi Tavily API key supaya pencarian web berjalan.`
      : `Endpoint /v1/search proxy AI menjawab HTTP ${attempt.status}. Isi Tavily API key kalau proxy ini tidak menyediakan pencarian.`;
  } else if (attempt.reason === "empty") {
    error = "Pencarian terhubung, tetapi tidak mengembalikan hasil. Coba lagi sebentar lagi.";
  }
  return json({ success: false, via: attempt.via, latencyMs, error });
};
