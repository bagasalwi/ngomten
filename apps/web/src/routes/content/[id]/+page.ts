import type { PageLoad } from "./$types";

/**
 * The editors are the page's weight (video: music, reels designs, cover, subtitles; carousel:
 * pages, ranking list), so each is its own chunk and only the kinds this content has are loaded:
 * here, on the server for the first render and on the client for navigation. A kind that appears
 * later (an output added, or made by the worker) is loaded by the page itself.
 */
export const load: PageLoad = async ({ data }) => {
  const kinds = new Set((data.outputs || []).map((output: { type: string }) => output.type));
  const [CarouselEditor, CanvaEditor] = await Promise.all([
    kinds.has("carousel") ? import("$lib/components/CarouselEditor.svelte").then((module) => module.default) : null,
    kinds.has("video") ? import("$lib/components/CanvaEditor.svelte").then((module) => module.default) : null,
  ]);
  return { ...data, CarouselEditor, CanvaEditor };
};
