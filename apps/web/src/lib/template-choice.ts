/**
 * Which bank templates a workspace uses, chosen all at once (Template → Pilih template). The list
 * sent is the whole choice in the workspace's order: what is in it is on, everything else is off.
 */
export type TemplateChoiceRow = { id: string; name: string; isEnabled: boolean; bankActive: boolean };
export type TemplateChoicePlan = { enable: string[]; disable: string[] } | { status: 400 | 409; error: string };

/**
 * Checks a choice against the bank. A template the App Admin turned off in the bank cannot be
 * added; one the workspace already had may stay in its list (it comes back with the bank).
 */
export function planTemplateChoice(bank: readonly TemplateChoiceRow[], templateIds: unknown): TemplateChoicePlan {
  const byId = new Map(bank.map((template) => [template.id, template]));
  if (!Array.isArray(templateIds) || new Set(templateIds).size !== templateIds.length || templateIds.some((id) => typeof id !== "string" || !byId.has(id))) {
    return { status: 400, error: "Pilihan template tidak valid." };
  }
  const refused = templateIds.map((id) => byId.get(id)!).find((template) => !template.bankActive && !template.isEnabled);
  if (refused) return { status: 409, error: `“${refused.name}” sedang dinonaktifkan di bank template.` };
  const chosen = new Set(templateIds);
  return { enable: [...templateIds], disable: bank.filter((template) => template.isEnabled && !chosen.has(template.id)).map((template) => template.id) };
}
