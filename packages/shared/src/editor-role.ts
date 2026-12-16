/**
 * Who the AI writes as: a social media editor, for the workspace's topic when it has one (Brand →
 * Identitas → Topik konten, e.g. "budaya pop: anime, film, game"). Used at the start of system prompts.
 */
export function editorRole(topic?: string | null, role = "editor media sosial Indonesia"): string {
  const clean = String(topic ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  return clean ? `${role} untuk topik ${clean}` : role;
}
