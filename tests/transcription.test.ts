import { describe, expect, test } from "bun:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  chunkTimedLines,
  cleanTranscriptLines,
  finalizeTranscriptLines,
  normalizeLanguage,
  parseOpenAiVerboseJson,
  parseWhisperCppJson,
} from "../packages/transcription/src/parse";
import { buildTranscriptionForm } from "../packages/transcription/src/openai";
import { resolveWhisperLocal, whisperCliArgs } from "../packages/transcription/src/whisper-local";
import {
  DEFAULT_TRANSCRIPTION_CONFIG,
  mergeTranscriptionConfig,
  normalizeTranscriptionConfig,
  toPublicTranscriptionConfig,
  validateTranscriptionConfig,
} from "../packages/database/src/transcription-config";
import { joinWords, needsSpaceBetween } from "../packages/shared/src/timed-text";

const token = (text: string, from: number, to: number) => ({ text, offsets: { from, to }, timestamps: {}, id: 1, p: 0.9, t_dtw: -1 });

describe("whisper.cpp --output-json-full parsing", () => {
  test("groups BPE tokens into timed words and skips special tokens", () => {
    const json = JSON.stringify({
      result: { language: "en" },
      transcription: [{
        offsets: { from: 2020, to: 4020 },
        text: " I'm Chris Hansen with NBC.",
        tokens: [
          token("[_BEG_]", 2020, 2020), token(" I", 2070, 2070), token("'m", 2120, 2180), token(" Chris", 2180, 2470),
          token(" Hans", 2470, 2700), token("en", 2700, 2810), token(" with", 2810, 3070), token(" NBC", 3760, 4010),
          token(".", 4010, 4020), token("[_TT_201]", 4020, 4020),
        ],
      }],
    });
    const parsed = parseWhisperCppJson(new TextEncoder().encode(json));
    expect(parsed.language).toBe("en");
    expect(parsed.lines).toHaveLength(1);
    expect(parsed.lines[0]).toMatchObject({ start: 2.02, end: 4.02, text: "I'm Chris Hansen with NBC." });
    expect(parsed.lines[0].words).toEqual([
      { text: "I'm", start: 2.07, end: 2.18 },
      { text: "Chris", start: 2.18, end: 2.47 },
      { text: "Hansen", start: 2.47, end: 2.81 },
      { text: "with", start: 2.81, end: 3.07 },
      { text: "NBC.", start: 3.76, end: 4.02 },
    ]);
  });

  test("reassembles a UTF-8 character split across tokens and makes CJK characters words", () => {
    // "西宮" where 西 (E8 A5 BF) is split into two tokens, as whisper.cpp does for rare characters.
    const west = Buffer.from("西", "utf8");
    const parts = [
      Buffer.from('{"result":{"language":"ja"},"transcription":[{"offsets":{"from":0,"to":1000},"text":" 西宮","tokens":[{"text":"', "utf8"),
      west.subarray(0, 2),
      Buffer.from('","offsets":{"from":0,"to":200}},{"text":"', "utf8"),
      west.subarray(2),
      Buffer.from('","offsets":{"from":200,"to":400}},{"text":"宮","offsets":{"from":400,"to":800}},{"text":"…","offsets":{"from":800,"to":900}}]}]}', "utf8"),
    ];
    const parsed = parseWhisperCppJson(Buffer.concat(parts));
    expect(parsed.language).toBe("ja");
    expect(parsed.lines[0].text).toBe("西宮");
    expect(parsed.lines[0].words).toEqual([
      { text: "西", start: 0, end: 0.4 },
      { text: "宮…", start: 0.4, end: 0.9 },
    ]);
  });
});

describe("OpenAI-compatible verbose_json parsing", () => {
  test("assigns words to segments and maps language names to codes", () => {
    const parsed = parseOpenAiVerboseJson({
      task: "transcribe",
      language: "indonesian",
      duration: 6.5,
      text: "Halo semua. Selamat datang.",
      segments: [{ id: 0, start: 0, end: 2.4, text: " Halo semua." }, { id: 1, start: 2.6, end: 5.1, text: " Selamat datang." }],
      words: [
        { word: "Halo", start: 0.1, end: 0.6 }, { word: "semua.", start: 0.7, end: 2.3 },
        { word: "Selamat", start: 2.6, end: 3.4 }, { word: "datang.", start: 3.5, end: 5.0 },
      ],
    });
    expect(parsed.language).toBe("id");
    expect(parsed.durationSeconds).toBe(6.5);
    expect(parsed.lines.map(line => [line.start, line.end, line.text, line.words?.map(w => w.text)])).toEqual([
      [0, 2.4, "Halo semua.", ["Halo", "semua."]],
      [2.6, 5.1, "Selamat datang.", ["Selamat", "datang."]],
    ]);
  });

  test("falls back to words only, then plain text", () => {
    expect(parseOpenAiVerboseJson({ words: [{ word: "Hi", start: 1, end: 1.4 }, { word: "there", start: 1.5, end: 2 }] }).lines)
      .toEqual([{ start: 1, end: 2, text: "Hi there", words: [{ text: "Hi", start: 1, end: 1.4 }, { text: "there", start: 1.5, end: 2 }] }]);
    expect(parseOpenAiVerboseJson({ text: "Hello", duration: 3 }).lines).toEqual([{ start: 0, end: 3, text: "Hello" }]);
    expect(normalizeLanguage("English")).toBe("en");
    expect(normalizeLanguage("ja")).toBe("ja");
    expect(normalizeLanguage("auto")).toBeUndefined();
  });

  test("multipart form asks for word and segment timestamps", () => {
    const form = buildTranscriptionForm(new Blob(["x"]), "audio.flac", "whisper-large-v3-turbo", "ja");
    expect(form.get("model")).toBe("whisper-large-v3-turbo");
    expect(form.get("response_format")).toBe("verbose_json");
    expect(form.getAll("timestamp_granularities[]")).toEqual(["word", "segment"]);
    expect(form.get("language")).toBe("ja");
    expect((form.get("file") as File).name).toBe("audio.flac");
  });
});

describe("transcript clean-up and subtitle chunking", () => {
  test("drops sound cues and hallucinated speaker labels", () => {
    const lines = cleanTranscriptLines([
      { start: 0, end: 3, text: "[音楽]" },
      { start: 3, end: 5, text: "(Music)" },
      { start: 5, end: 7, text: "♪ ♪" },
      { start: 7, end: 9, text: "(レン) 俺と…", words: [{ text: "(", start: 7, end: 7.1 }, { text: "レ", start: 7.1, end: 7.2 }, { text: "ン)", start: 7.2, end: 7.3 }, { text: "俺", start: 7.5, end: 7.8 }, { text: "と…", start: 7.8, end: 8.4 }] },
    ]);
    expect(lines).toEqual([{ start: 7.5, end: 9, text: "俺と…", words: [{ text: "俺", start: 7.5, end: 7.8 }, { text: "と…", start: 7.8, end: 8.4 }] }]);
  });

  test("splits long lines on word timings with balanced widths", () => {
    const words = "This is a rather long sentence that should become two readable subtitle lines".split(" ")
      .map((text, index) => ({ text, start: index * 0.4, end: index * 0.4 + 0.35 }));
    const chunks = chunkTimedLines([{ start: 0, end: 5.6, text: joinWords(words), words }], { maxUnits: 42 });
    expect(chunks).toHaveLength(2);
    expect(chunks.map(chunk => chunk.text).join(" ")).toBe(joinWords(words));
    for (const chunk of chunks) expect(chunk.text.length).toBeLessThanOrEqual(42);
    expect(chunks[0].start).toBe(0);
    expect(chunks[1].end).toBe(5.6);
    // Lines without word timings are never split (we do not invent times).
    expect(chunkTimedLines([{ start: 0, end: 9, text: "x ".repeat(60).trim() }])).toHaveLength(1);
  });

  test("finalize removes overlaps so one line shows at a time", () => {
    const lines = finalizeTranscriptLines([{ start: 2, end: 5, text: "b" }, { start: 0, end: 3, text: "a" }]);
    expect(lines.map(l => [l.start, l.end, l.text])).toEqual([[0, 2, "a"], [2, 5, "b"]]);
  });

  test("word joining keeps CJK unspaced and Latin spaced", () => {
    expect(joinWords([{ text: "Hello" }, { text: "world" }, { text: "!" }])).toBe("Hello world!");
    expect(joinWords([{ text: "西" }, { text: "宮" }, { text: "には" }])).toBe("西宮には");
    expect(needsSpaceBetween("NBC", "西")).toBe(false);
  });
});

describe("whisper.cpp local setup", () => {
  test("resolves binary, model and threads from env, never from arbitrary paths", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "whisper-test-"));
    try {
      const bin = path.join(dir, "whisper-cli");
      const model = path.join(dir, "ggml-small.bin");
      await fs.writeFile(bin, "");
      await fs.writeFile(model, "");
      await fs.writeFile(path.join(dir, "ggml-base.bin"), "");
      const env = { WHISPER_CPP_BIN: bin, WHISPER_MODEL_PATH: model, WHISPER_THREADS: "3" };
      expect(await resolveWhisperLocal("", env)).toEqual({ bin, modelPath: model, model: "small", threads: 3 });
      expect((await resolveWhisperLocal("base", env)).modelPath).toBe(path.join(dir, "ggml-base.bin"));
      await expect(resolveWhisperLocal("../etc/passwd", env)).rejects.toThrow("tidak valid");
      await expect(resolveWhisperLocal("", { ...env, WHISPER_CPP_BIN: path.join(dir, "missing") })).rejects.toThrow("belum terpasang");
      const args = whisperCliArgs({ bin, modelPath: model, model: "small", threads: 2 }, "/tmp/a.wav", "/tmp/out", undefined);
      expect(args).toEqual(["-m", model, "-t", "2", "-l", "auto", "-ojf", "-sns", "-np", "-of", "/tmp/out", "-f", "/tmp/a.wav"]);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});

describe("transcription settings", () => {
  test("validates provider, URL, model names and language", () => {
    expect(validateTranscriptionConfig(DEFAULT_TRANSCRIPTION_CONFIG)).toBeNull();
    expect(validateTranscriptionConfig({ provider: "whisper-cloud" as any })).toContain("Provider");
    expect(validateTranscriptionConfig({ apiBaseUrl: "ftp://example.com" })).toContain("HTTP");
    expect(validateTranscriptionConfig({ apiBaseUrl: "not a url" })).toContain("tidak valid");
    expect(validateTranscriptionConfig({ provider: "openai-compatible", model: " " })).toContain("Model");
    expect(validateTranscriptionConfig({ localModel: "../../bin/sh" })).toContain("model lokal");
    expect(validateTranscriptionConfig({ localModel: "large-v3-turbo-q5_0" })).toBeNull();
    expect(validateTranscriptionConfig({ language: "indonesian" })).toContain("Bahasa");
    expect(validateTranscriptionConfig({ language: "id" })).toBeNull();
  });

  test("normalizes stored values and keeps the key private", () => {
    const config = normalizeTranscriptionConfig({ provider: "openai-compatible", apiBaseUrl: "https://api.groq.com/openai/v1/", apiKey: " gsk_x ", language: "JA" } as any);
    expect(config).toMatchObject({ provider: "openai-compatible", apiBaseUrl: "https://api.groq.com/openai/v1", apiKey: "gsk_x", language: "ja", model: "whisper-large-v3-turbo" });
    const publicConfig = toPublicTranscriptionConfig(config) as any;
    expect(publicConfig.apiKey).toBeUndefined();
    expect(publicConfig.hasApiKey).toBe(true);
    expect(normalizeTranscriptionConfig({ provider: "bogus" } as any).provider).toBe("whisper-local");
  });

  test("a blank key keeps the stored one, but changing the endpoint host drops it", () => {
    const current = normalizeTranscriptionConfig({ provider: "openai-compatible", apiBaseUrl: "https://api.groq.com/openai/v1", apiKey: "gsk_secret" });
    expect(mergeTranscriptionConfig(current, { model: "whisper-large-v3" }).apiKey).toBe("gsk_secret");
    expect(mergeTranscriptionConfig(current, { apiBaseUrl: "https://api.groq.com/openai/v1/" }).apiKey).toBe("gsk_secret");
    expect(mergeTranscriptionConfig(current, { apiBaseUrl: "https://evil.example/v1" }).apiKey).toBe("");
    expect(mergeTranscriptionConfig(current, { apiBaseUrl: "https://api.openai.com/v1", apiKey: "sk-new" }).apiKey).toBe("sk-new");
  });
});

test("hallucinated repetitions from music/silence are dropped, normal speech is kept", async () => {
  const { isHallucinatedText, cleanTranscriptLines } = await import("../packages/transcription/src/parse");
  expect(isHallucinatedText("DANI DANI DANI DANI DANI DANI DANI DANI!")).toBe(true);
  expect(isHallucinatedText("අපින්න්න්න්න්න්න්න්න්න්න්න්න්න්න්න්න්න්න්න්න්න්")).toBe(true);
  expect(isHallucinatedText("Hirayasumi tayang Januari 2027 di layar kaca.")).toBe(false);
  expect(isHallucinatedText("俺と西宮が初めて会ったのは、小学校の時だった。")).toBe(false);
  expect(isHallucinatedText("Thank you.")).toBe(false);
  const kept = cleanTranscriptLines([
    { start: 0, end: 2, text: "DANI DANI DANI DANI DANI DANI DANI DANI!" },
    { start: 2, end: 4, text: "We need to talk about tomorrow." },
  ]);
  expect(kept.map(l => l.text)).toEqual(["We need to talk about tomorrow."]);
});
