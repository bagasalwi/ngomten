import { PostInputError, publishSelection, type PublishSelection } from "./social-posts";

/**
 * Buat post's ?output=: the output to post, or why it can't be used (shown on the Konten step,
 * so picking a card whose render files are gone is never a click that does nothing).
 */
export async function pickedOutput(outputId: string | null, workspaceId: string, find: typeof publishSelection = publishSelection): Promise<{ selected: PublishSelection | null; selectedError: string | null }> {
  if (!outputId) return { selected: null, selectedError: null };
  try {
    const selected = await find(outputId, workspaceId);
    return selected ? { selected, selectedError: null } : { selected: null, selectedError: "Hasil render ini tidak ditemukan. Render ulang kontennya, atau pilih yang lain." };
  } catch (cause) {
    return { selected: null, selectedError: cause instanceof PostInputError ? cause.message : "Hasil render ini belum bisa dibuka. Coba lagi, atau pilih yang lain." };
  }
}
