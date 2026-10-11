import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";
import { REELS_CARD_ID, mokulturBrandKit } from "@mokusocial/template-engine";
import { brandKitService } from "$lib/server/brand-kits";

export const load: PageServerLoad = async () => {
  let kits: Awaited<ReturnType<ReturnType<typeof brandKitService>["list"]>> = [];
  let loadError = "";
  try {
    kits = await brandKitService().list();
  } catch (error) {
    console.error("Brand kit list failed", error);
    loadError = "Brand kit belum bisa dimuat. Pastikan migrasi 0014_brand_kits sudah dijalankan.";
  }
  // "Buat dari gaya Mokultur" starts from the Reels Card defaults, including an admin-saved default.
  const [reels] = await db.select({ defaultConfig: schema.templates.defaultConfig }).from(schema.templates).where(eq(schema.templates.id, REELS_CARD_ID)).limit(1).catch(() => []);
  return { kits, loadError, mokulturKit: mokulturBrandKit((reels?.defaultConfig as Record<string, any>) || {}) };
};
