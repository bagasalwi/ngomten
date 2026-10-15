import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getAiConfig, saveAiConfig, toPublicAiConfig } from "@mokusocial/database";
import { adminGuard } from "$lib/server/auth";

export const GET: RequestHandler = async ({ locals }) => {
  const denied = await adminGuard(locals);
  if (denied) return denied;
  const cfg = await getAiConfig();
  return json({
    success: true,
    config: toPublicAiConfig(cfg),
  });
};

export const POST: RequestHandler = async ({ request, locals }) => {
  const denied = await adminGuard(locals);
  if (denied) return denied;
  try {
    const body = await request.json();
    const updates: Record<string, any> = {};

    if (body.provider !== undefined) updates.provider = String(body.provider).trim();
    if (body.apiBaseUrl !== undefined) updates.apiBaseUrl = String(body.apiBaseUrl).trim();
    if (body.apiKey !== undefined && String(body.apiKey).trim()) updates.apiKey = String(body.apiKey).trim();
    if (body.model !== undefined) updates.model = String(body.model).trim();
    if (body.temperature !== undefined) updates.temperature = parseFloat(body.temperature);
    if (body.maxTokens !== undefined) updates.maxTokens = parseInt(body.maxTokens, 10);
    // The caption prompt is per workspace (caption_profiles) since 0017; it is not a global setting.
    if (body.webSearch !== undefined) updates.webSearch = Boolean(body.webSearch);
    // Blank keeps the stored Tavily key; clearSearchApiKey removes it (search falls back to the proxy).
    if (body.searchApiKey !== undefined && String(body.searchApiKey).trim()) updates.searchApiKey = String(body.searchApiKey).trim();
    if (body.clearSearchApiKey === true) updates.searchApiKey = undefined;

    const saved = await saveAiConfig(updates);
    return json({
      success: true,
      message: "Konfigurasi AI berhasil disimpan.",
      config: toPublicAiConfig(saved),
    });
  } catch (err: any) {
    return json(
      {
        success: false,
        error: err.message || "Gagal menyimpan konfigurasi AI",
      },
      { status: 400 }
    );
  }
};
