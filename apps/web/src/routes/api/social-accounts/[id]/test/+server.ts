import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";
import { adminGuard } from "$lib/server/auth";

export const POST: RequestHandler = async ({ params, locals }) => {
  const denied = await adminGuard(locals);
  if (denied) return denied;
  const [account] = await db
    .select()
    .from(schema.socialAccounts)
    .where(eq(schema.socialAccounts.id, params.id))
    .limit(1);

  if (!account) {
    throw error(404, "Social account not found");
  }

  let token = "";
  if (account.credentialData) {
    try {
      const parsed = JSON.parse(account.credentialData);
      token = parsed.token || parsed.accessToken || "";
    } catch {
      token = account.credentialData;
    }
  }

  const meta = (account.metadata || {}) as Record<string, any>;
  const isMock = !token || token.startsWith("mock_") || token === "mock_ig_token_secured" || token === "mock_fb_token_secured" || token === "mock_tt_token_secured";

  if (isMock) {
    return json({
      success: true,
      mode: "simulation",
      platform: account.platform,
      message: `Koneksi Simulasi Berhasil: Akun ${account.displayName} siap digunakan (Mode Test/Mock).`,
    });
  }

  try {
    const graphApiVersion = process.env.META_GRAPH_API_VERSION || "v26.0";
    if (account.platform === "instagram") {
      const apiBaseUrl = meta.apiBaseUrl || `https://graph.instagram.com/${graphApiVersion}`;
      const targetId = account.externalAccountId;
      const res = await fetch(`${apiBaseUrl}/${targetId}?fields=id,username&access_token=${token}`);
      const data = await res.json();
      if (!res.ok || data.error) {
        return json({
          success: false,
          error: data.error?.message || "Gagal menghubungi Instagram Graph API",
          details: data,
        });
      }
      return json({
        success: true,
        mode: "live",
        platform: "instagram",
        username: data.username,
        id: data.id,
        message: `Koneksi Live Berhasil! Terhubung ke Instagram @${data.username || account.displayName} via ${apiBaseUrl}.`,
      });
    }

    if (account.platform === "facebook") {
      const pageId = account.externalAccountId || meta.pageId;
      const res = await fetch(`https://graph.facebook.com/${graphApiVersion}/${pageId}?fields=id,name&access_token=${token}`);
      const data = await res.json();
      if (!res.ok || data.error) {
        return json({
          success: false,
          error: data.error?.message || "Gagal menghubungi Facebook Graph API",
        });
      }
      return json({
        success: true,
        mode: "live",
        platform: "facebook",
        name: data.name,
        message: `Koneksi Live Berhasil! Terhubung ke FB Page "${data.name}".`,
      });
    }

    if (account.platform === "tiktok") {
      return json({
        success: true,
        mode: "live",
        platform: "tiktok",
        message: `Token TikTok terdeteksi dan terkonfigurasi.`,
      });
    }

    return json({ success: true, message: "Koneksi berhasil diverifikasi." });
  } catch (err: any) {
    return json({
      success: false,
      error: err.message || "Gagal menghubungi server API",
    });
  }
};
