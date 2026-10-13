/**
 * Brands for render tests:
 * - mokulturBrandFromMigration(): Mokultur's brand exactly as migration 0017 stores it, so the
 *   parity test proves the migration's values (not a copy in the test) reproduce the old renders;
 * - TEST_BRAND: a second media ("Seputarotaku Test") with uploaded logos and its own handles;
 * - testBrandStorage(): an in-memory storage holding TEST_BRAND's uploads.
 */
import fs from "node:fs";
import path from "node:path";
import { brandEditorialInput, brandRenderAssets, normalizeBrand, type WorkspaceBrand } from "../../packages/template-engine/src";
import { resolveBrandRenderAssets } from "../../apps/image-renderer/src/brand-assets";

const MIGRATION = path.resolve(import.meta.dir, "../../packages/database/drizzle/0017_workspace_brand.sql");

export function mokulturBrandFromMigration(): WorkspaceBrand {
  const sql = fs.readFileSync(MIGRATION, "utf8");
  const match = /UPDATE `workspaces` SET `brand` = '(\{[^']*\})'\s*WHERE `id` = 'ws_mokultur';/.exec(sql);
  if (!match) throw new Error("Mokultur brand not found in 0017");
  return normalizeBrand(JSON.parse(match[1]), "Mokultur");
}

const svg = (text: string, fill: string, width = 600, height = 200) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" rx="24" fill="${fill}"/><text x="${width / 2}" y="${height / 2 + 22}" font-family="Arial, sans-serif" font-size="64" font-weight="700" text-anchor="middle" fill="#ffffff">${text}</text></svg>`;

export const TEST_BRAND_FILES: Record<string, string> = {
  "branding/ws_test_seputar/logo_main.svg": svg("SEPUTAR", "#5B21B6"),
  "branding/ws_test_seputar/logo_second.svg": svg("OTAKU", "#DB2777"),
};

export const TEST_BRAND: WorkspaceBrand = normalizeBrand({
  primaryLogoUrl: "/api/storage/branding/ws_test_seputar/logo_main.svg", primaryLogoName: "Seputar",
  secondaryLogoUrl: "/api/storage/branding/ws_test_seputar/logo_second.svg", secondaryLogoName: "Otaku",
  socialFooterUrl: "", instagram: "@seputarotaku.test", website: "seputarotaku.test", tiktok: "@seputarotaku.tt", youtube: "@seputarotakuTV", x: "",
  watermark: "SEPUTAROTAKU", byline: "Redaksi Seputarotaku", tagline: "SEPUTAR NEWS", category: "Otaku Update",
  accent: "#DB2777", ink: "#111111", highlight: "#A78BFA",
}, "Seputarotaku Test");

/** Minimal StorageProvider stand-in for brand file reads. */
export function testBrandStorage(files: Record<string, string> = TEST_BRAND_FILES) {
  return {
    async exists(key: string) { return key in files; },
    async get(key: string) { if (!(key in files)) throw new Error(`missing ${key}`); return Buffer.from(files[key]); },
  };
}

/** Mokultur's brand from 0017, and the ways templates take it (preview URLs, renderer data URIs). */
export const MOKULTUR = mokulturBrandFromMigration();
export const mokulturImageInput = () => brandEditorialInput(MOKULTUR);
export const mokulturUrlAssets = () => brandRenderAssets(MOKULTUR);
export const mokulturFileAssets = () => resolveBrandRenderAssets(MOKULTUR, testBrandStorage() as any);
