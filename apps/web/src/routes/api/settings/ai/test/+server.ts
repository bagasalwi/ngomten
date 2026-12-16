import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getAiConfig, validateAiConfig } from "@ngomten/database";
import { adminGuard } from "$lib/server/auth";
import { postChatCompletion } from "@ngomten/shared/src/ai-chat";
import { aiReady } from "@ngomten/shared";

export const POST: RequestHandler = async ({ request, locals }) => {
  const denied = await adminGuard(locals);
  if (denied) return denied;
  const current = await getAiConfig();
  const body = await request.json().catch(() => ({}));

  const provider = typeof body.provider === "string" && body.provider.trim() ? body.provider.trim() : current.provider;
  const apiBase = body.apiBaseUrl?.trim() || current.apiBaseUrl;
  const apiKey = body.apiKey?.trim() || current.apiKey;
  const model = body.model?.trim() || current.model;
  const temperature = typeof body.temperature === "number" ? body.temperature : current.temperature;
  const validationError = validateAiConfig({ provider, apiBaseUrl: apiBase, model, temperature });
  if (validationError) return json({ success: false, error: validationError }, { status: 400 });
  if (apiBase.replace(/\/+$/, "") !== current.apiBaseUrl.replace(/\/+$/, "") && !body.apiKey?.trim() && !aiReady("", apiBase)) {
    return json({ success: false, error: "Masukkan API key untuk endpoint baru sebelum menguji koneksi." }, { status: 400 });
  }

  if (!aiReady(apiKey, apiBase)) {
    return json(
      {
        success: false,
        error: "API Key belum diisi. Isi API Key, atau pakai server AI di mesin ini (mis. Ollama di http://127.0.0.1:11434/v1) yang tidak butuh key.",
      },
      { status: 400 }
    );
  }

  const startTime = Date.now();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const controller = new AbortController();
    timeout = setTimeout(() => controller.abort(), 20000);

    // The main model only (no backup model): this tests what is typed in the form.
    const { response: res } = await postChatCompletion({
      provider, apiBase, apiKey, model, signal: controller.signal,
      body: {
        messages: [
          {
            role: "system",
            content: "You are a helpful assistant. Reply in one short friendly sentence.",
          },
          {
            role: "user",
            content: "Tes koneksi sistem Ngomten. Apakah kamu aktif?",
          },
        ],
        temperature: Math.min(Math.max(temperature, 0), 1),
        max_tokens: 60,
      },
    });

    const latencyMs = Date.now() - startTime;

    if (!res.ok) {
      const errBody = await res.text();
      let msg = `HTTP ${res.status}: ${res.statusText}`;
      try {
        const parsed = JSON.parse(errBody);
        msg = parsed.error?.message || parsed.message || msg;
      } catch {
        if (errBody) msg += ` - ${errBody.slice(0, 100)}`;
      }
      return json({
        success: false,
        latencyMs,
        error: msg,
      });
    }

    const data = (await res.json()) as any;
    const responseText = data?.choices?.[0]?.message?.content?.trim() || "Koneksi berhasil tanpa pesan.";

    return json({
      success: true,
      latencyMs,
      model,
      responseText,
      message: `Berhasil terhubung ke model ${model} dalam ${latencyMs}ms!`,
    });
  } catch (err: any) {
    const latencyMs = Date.now() - startTime;
    return json({
      success: false,
      latencyMs,
      error: err.name === "AbortError" ? "Koneksi timeout setelah 20 detik." : err.message || "Gagal menghubungi endpoint AI.",
    });
  } finally {
    if (timeout) clearTimeout(timeout);
  }
};
