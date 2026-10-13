import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getAiConfig, validateAiConfig } from "@mokusocial/database";
import { adminGuard } from "$lib/server/auth";

export const POST: RequestHandler = async ({ request, locals }) => {
  const denied = await adminGuard(locals);
  if (denied) return denied;
  const current = await getAiConfig();
  const body = await request.json().catch(() => ({}));

  const apiBase = body.apiBaseUrl?.trim() || current.apiBaseUrl;
  const apiKey = body.apiKey?.trim() || current.apiKey;
  const model = body.model?.trim() || current.model;
  const temperature = typeof body.temperature === "number" ? body.temperature : current.temperature;
  const validationError = validateAiConfig({ apiBaseUrl: apiBase, model, temperature });
  if (validationError) return json({ success: false, error: validationError }, { status: 400 });
  if (apiBase.replace(/\/+$/, "") !== current.apiBaseUrl.replace(/\/+$/, "") && !body.apiKey?.trim()) {
    return json({ success: false, error: "Masukkan API key untuk endpoint baru sebelum menguji koneksi." }, { status: 400 });
  }

  if (!apiKey) {
    return json(
      {
        success: false,
        error: "API Key belum diisi. Harap masukkan API Key sebelum menguji koneksi.",
      },
      { status: 400 }
    );
  }

  const startTime = Date.now();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const controller = new AbortController();
    timeout = setTimeout(() => controller.abort(), 20000);

    const res = await fetch(`${apiBase.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: "system",
            content: "You are a helpful assistant. Reply in one short friendly sentence.",
          },
          {
            role: "user",
            content: "Tes koneksi sistem Mokusocial. Apakah kamu aktif?",
          },
        ],
        temperature: Math.min(Math.max(temperature, 0), 1),
        max_tokens: 60,
      }),
      signal: controller.signal,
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
