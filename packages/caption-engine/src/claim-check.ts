import { editorRole } from "@ngomten/shared/src/editor-role";
import { repairedSentence, type UnverifiedClaim } from "./note-echo";

/**
 * The fact check of a run's options: which sentences state something no source backs, and what is
 * left of each without it. The answer is a line per sentence, not JSON: a title in quotes inside a
 * sentence broke the JSON 15 times in ten days, and then nothing was marked at all. Pure.
 */
export const CLAIM_SEPARATOR = "|||";

export function buildClaimCheckMessages(sources: string, options: string[], topic?: string | null) {
  return [
    { role: "system" as const, content: `Kamu pemeriksa fakta ${editorRole(topic, "redaksi media sosial Indonesia")}. Teliti dan konservatif: hanya tandai kalimat yang benar-benar tidak didukung sumber.` },
    {
      role: "user" as const,
      content: [
        "SUMBER (satu-satunya dasar fakta):",
        sources || "(tidak ada sumber selain isi caption)",
        "",
        "PILIHAN CAPTION:",
        ...options.map((option, index) => `=== PILIHAN ${index + 1} ===\n${option}`),
        "",
        "Tugas: untuk tiap pilihan, cari kalimat yang menyatakan fakta yang TIDAK didukung sumber: tanggal, angka, nama studio/staf/pengisi suara, rilis, penghargaan, klaim resmi, dan klaim tentang reaksi \"fans\"/\"komunitas\" atau pujian terhadap adaptasi. Baca SELURUH sumber dulu, termasuk hasil pencarian terakhir: fakta yang disebut di salah satu hasil itu didukung, juga bila ejaan, bahasa, atau urutannya berbeda. Abaikan opini penulis yang jelas opini, ajakan berkomentar, dan kalimat yang hanya menceritakan isi post atau video.",
        `Jawab satu baris per kalimat, tanpa teks lain: nomor pilihan ${CLAIM_SEPARATOR} kalimatnya PERSIS (kata per kata) ${CLAIM_SEPARATOR} kalimat yang sama dengan hanya bagian yang tidak didukung dihapus, tanpa kata, nama, atau angka baru (kosongkan bila yang tersisa tidak berarti)`,
        "Bila semua didukung, jawab: TIDAK ADA",
      ].join("\n"),
    },
  ];
}

const LINE = /^[\s\-*•]*(?:pilihan\s*)?(\d+)\s*\|\|\|\s*(.*?)\s*(?:\|\|\|\s*(.*?)\s*)?$/i;
const unquoted = (value: string) => value.replace(/\s+/g, " ").trim().replace(/^["“](.*)["”]$/, "$1").trim();

/** The marked sentences per option, or null when the answer cannot be read (then nobody knows what is proven). */
export function parseClaimCheck(raw: string | null | undefined, count: number): UnverifiedClaim[][] | null {
  const text = String(raw ?? "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  if (!text) return null;
  const found: UnverifiedClaim[][] = Array.from({ length: count }, () => []);
  const add = (option: number, said: unknown, left: unknown) => {
    const sentence = unquoted(String(said ?? "")), list = found[option - 1];
    if (list && sentence.length >= 12 && !list.some((item) => item.sentence === sentence)) list.push({ sentence, repaired: repairedSentence(sentence, left) });
  };
  const lines = text.split("\n").map((line) => LINE.exec(line)).filter((line): line is RegExpExecArray => line !== null);
  if (lines.length) { for (const [, option, said, left] of lines) add(Number(option), said, left); return found; }
  // A model that answers in JSON all the same.
  const json = text.match(/\{[\s\S]*\}/)?.[0];
  if (json) {
    try {
      const { options } = JSON.parse(json) as { options?: Array<{ option?: number; unsupported?: unknown }> };
      if (!Array.isArray(options)) return null;
      for (const entry of options) for (const item of Array.isArray(entry?.unsupported) ? entry.unsupported : []) {
        const value = item && typeof item === "object" ? item as { kalimat?: unknown; perbaikan?: unknown } : { kalimat: item, perbaikan: "" };
        add(Number(entry.option), value.kalimat, value.perbaikan);
      }
      return found;
    } catch { return null; }
  }
  return /\btidak ada\b/i.test(text) ? found : null;
}
