import {
  brandColorsFromSetup, brandKitFromSetup, normalizeBrand, normalizeSetupStyle, storedBrand, validateBrand, validateSetupStyle,
  type BrandKitRecord, type BrandTextKey, type SetupStyle, type WorkspaceBrand,
} from "@ngomten/template-engine";
import { brandKitService, type BrandKitStore } from "$lib/server/brand-kits";
import { validateCaptionVoice, type CaptionVoiceInput } from "$lib/caption-voice";
import { REQUIRED_SETUP_TEMPLATES, SETUP_TEMPLATE_IDS } from "$lib/setup-templates";

/**
 * "Siapkan workspace" (/brand/mulai) saves in one request: the workspace name (App Admin only,
 * like renaming on /workspaces), the identity (logos, accounts, category and watermark), the
 * brand colours, the default brand kit (colours and fonts), and, when those steps were changed,
 * the designs in use and the caption voice. Everything is checked before anything is written.
 */

/** The identity keys the wizard may set; texts such as byline or tagline stay on /brand. */
export const SETUP_IDENTITY_KEYS = [
  "primaryLogoUrl", "primaryLogoName", "primaryLogoDarkUrl", "secondaryLogoUrl", "secondaryLogoName", "secondaryLogoDarkUrl",
  "instagram", "tiktok", "website", "youtube", "x", "category", "watermark", "topic",
] as const satisfies readonly BrandTextKey[];

export interface WorkspaceSetupStores {
  /** The saved brand of the workspace (normalised, with its name). */
  loadBrand(): Promise<WorkspaceBrand>;
  saveBrand(stored: Record<BrandTextKey, string>): Promise<void>;
  rename(name: string): Promise<void>;
  kits: BrandKitStore;
  /** Turns the wizard's designs on and the other offered ones off (Classic White always on). */
  setTemplates(enabled: string[]): Promise<void>;
  saveCaption(voice: CaptionVoiceInput): Promise<void>;
}

export interface WorkspaceSetupContext {
  workspaceName: string;
  /** Only the App Admin renames a workspace. */
  canRename: boolean;
  userId: string;
  validateName(name: unknown): string | null;
}

export interface WorkspaceSetupResult {
  status: number;
  error?: string;
  field?: string;
  name?: string;
  brand?: WorkspaceBrand;
  kit?: BrandKitRecord;
}

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

export async function saveWorkspaceSetup(body: unknown, context: WorkspaceSetupContext, stores: WorkspaceSetupStores): Promise<WorkspaceSetupResult> {
  if (!isObject(body)) return { status: 400, error: "Data tidak valid." };

  // Name: unchanged is fine for everyone; a new one needs the App Admin.
  let name = context.workspaceName;
  if (body.name !== undefined && body.name !== null) {
    const issue = context.validateName(body.name);
    if (issue) return { status: 400, error: issue, field: "name" };
    const next = String(body.name).trim();
    if (next !== context.workspaceName) {
      if (!context.canRename) return { status: 403, error: "Hanya App Admin yang dapat mengganti nama workspace.", field: "name" };
      name = next;
    }
  }

  const styleIssue = validateSetupStyle(body.style);
  if (styleIssue) return { status: 400, error: styleIssue, field: "style" };
  const style = normalizeSetupStyle(body.style as SetupStyle);

  const identity = isObject(body.brand) ? body.brand : {};
  const patch: Record<string, unknown> = Object.fromEntries(
    SETUP_IDENTITY_KEYS.filter((key) => identity[key] !== undefined && identity[key] !== null).map((key) => [key, identity[key]]),
  );
  Object.assign(patch, brandColorsFromSetup(style));
  const brandIssue = validateBrand(patch);
  if (brandIssue) return { status: 400, error: brandIssue, field: "brand" };
  if (body.newImages !== undefined && typeof body.newImages !== "boolean") return { status: 400, error: "Pilihan gambar baru tidak valid.", field: "newImages" };
  let templates: string[] | null = null;
  if (body.templates !== undefined && body.templates !== null) {
    if (!Array.isArray(body.templates) || body.templates.some((id) => typeof id !== "string" || !SETUP_TEMPLATE_IDS.includes(id))) {
      return { status: 400, error: "Pilihan desain tidak valid.", field: "templates" };
    }
    templates = [...new Set([...REQUIRED_SETUP_TEMPLATES, ...(body.templates as string[])])];
  }
  if (body.caption !== undefined && body.caption !== null) {
    const issue = validateCaptionVoice(body.caption);
    if (issue) return { status: 400, error: issue, field: "caption" };
  }

  const service = brandKitService(stores.kits);
  const current = await stores.loadBrand();
  const brand = normalizeBrand({ ...current, ...patch }, name);
  const kits = await service.list();
  const existing = kits.find((kit) => kit.isDefault);
  const config = brandKitFromSetup(style, existing?.config);
  // "Pakai juga untuk gambar baru": the wizard's choice, else what the default kit had.
  if (body.newImages === true) config.newImages = true;
  else if (body.newImages === false) delete config.newImages;

  if (name !== context.workspaceName) await stores.rename(name);
  await stores.saveBrand(storedBrand(brand));
  const saved = existing
    ? await service.update(existing.id, { config })
    : await service.create({ name: `Gaya ${name}`.slice(0, 80), config, isDefault: true }, context.userId);
  if (!saved.kit) return { status: saved.status, error: saved.error || "Brand kit gagal disimpan." };
  if (templates) await stores.setTemplates(templates);
  if (body.caption !== undefined && body.caption !== null) await stores.saveCaption(body.caption as CaptionVoiceInput);
  return { status: 200, name, brand, kit: saved.kit };
}
