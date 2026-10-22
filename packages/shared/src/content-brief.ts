/**
 * Bedah's reading of a content's source article (content_briefs.data): material to develop the
 * content with, kept apart from the caption. Texts are Indonesian; facts never invented (the AI is
 * told to leave a field empty when the article and the web check do not say it).
 */
export interface ContentBrief {
  /** Short headline for a post (≤ 10 words) and a two-sentence summary. */
  headline: string;
  summary: string;
  /** Pillar or topic label, e.g. "Game", "Anime". */
  category: string;
  points: string[];
  facts: Array<{ label: string; value: string }>;
  quotes: Array<{ text: string; by: string }>;
  /** The one number worth a big type (Fakta + angka), when the article has one. */
  keyNumber?: { value: string; sentence: string };
  /** A "Tahukah kamu?" line for a fact page. */
  funFact?: { opener: string; text: string };
  /** Copy for the template's pages. */
  cover: { label: string; title: string; subtitle: string };
  pages: Array<{ title: string; body: string }>;
  cta: string;
  /** Article pictures (stored as content images when they could be downloaded). */
  images: Array<{ url: string; assetId?: string }>;
  webSources: Array<{ title: string; url: string }>;
  article: { title: string; siteName: string; publishedAt?: string; read: boolean; words: number };
}

export const EMPTY_CONTENT_BRIEF: ContentBrief = {
  headline: "", summary: "", category: "", points: [], facts: [], quotes: [], cover: { label: "", title: "", subtitle: "" }, pages: [], cta: "",
  images: [], webSources: [], article: { title: "", siteName: "", read: false, words: 0 },
};
