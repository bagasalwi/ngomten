/** Commas separate category badges; whitespace and empty entries are ignored. An empty fallback (a brand without that text) gives no badge. */
export function categoryLabels(value: string | undefined, fallback: string): string[] {
  const labels = (value || '').split(',').map(label => label.trim()).filter(Boolean);
  return labels.length ? labels : fallback ? [fallback] : [];
}

export function renderCategoryBadges(value: string | undefined, fallback: string, badgeClass = ''): string {
  const escape = (text: string) => text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
  return categoryLabels(value, fallback).map(label => `<span${badgeClass ? ` class="${escape(badgeClass)}"` : ''}>${escape(label)}</span>`).join('');
}
