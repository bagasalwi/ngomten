/**
 * The template bank (the global `templates` catalogue), managed by the App Admin: every layout
 * with its neutral name, type and global active flag, plus how many workspaces use it. Template
 * ids and slugs never change (outputs reference them).
 */
import { db, schema } from "@ngomten/database";
import { asc, count, eq } from "drizzle-orm";
import { RENDER_ONLY_TEMPLATE_IDS } from "@ngomten/template-engine";

export interface BankTemplate {
  id: string;
  slug: string;
  name: string;
  type: string;
  isActive: boolean;
  defaultConfig: Record<string, any>;
  /** Workspaces that enabled it. */
  workspaceCount: number;
}

export async function listBankTemplates(): Promise<BankTemplate[]> {
  const [templates, usage] = await Promise.all([
    db.select().from(schema.templates).orderBy(asc(schema.templates.type), asc(schema.templates.name)),
    db.select({ templateId: schema.workspaceTemplates.templateId, total: count() }).from(schema.workspaceTemplates)
      .where(eq(schema.workspaceTemplates.isEnabled, true)).groupBy(schema.workspaceTemplates.templateId),
  ]);
  return templates.filter((template) => !RENDER_ONLY_TEMPLATE_IDS.includes(template.id)).map((template) => ({
    id: template.id, slug: template.slug, name: template.name, type: template.type, isActive: Boolean(template.isActive),
    defaultConfig: (template.defaultConfig as Record<string, any>) || {},
    workspaceCount: Number(usage.find((row) => row.templateId === template.id)?.total ?? 0),
  }));
}

/** Bank names: 1–120 characters. */
export function validateBankName(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return "Nama template wajib diisi.";
  if (value.trim().length > 120) return "Nama template maksimal 120 karakter.";
  return null;
}

