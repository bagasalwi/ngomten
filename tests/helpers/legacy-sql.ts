import { LEGACY_TEMPLATE_KEYS } from "../../packages/template-engine/src/legacy-template-keys";

/**
 * A migration's SQL with the template ids and layout keys it was written with (before 0049
 * renamed them) in their current names, for tests that read an old migration.
 */
export function withCurrentTemplateKeys(sql: string): string {
  return sql.replace(/'([a-z0-9_-]+)'/g, (whole, key: string) => Object.prototype.hasOwnProperty.call(LEGACY_TEMPLATE_KEYS, key) ? `'${LEGACY_TEMPLATE_KEYS[key]}'` : whole);
}
