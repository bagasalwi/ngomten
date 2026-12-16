import { describe, expect, test } from "bun:test";
import { aiReady } from "../packages/shared/src/ai-chat";

describe("aiReady: whether the AI settings can reach a model", () => {
  test("a key is enough", () => {
    expect(aiReady("sk-123", "https://api.openai.com/v1")).toBe(true);
    expect(aiReady("  ", "https://api.openai.com/v1")).toBe(false);
  });
  test("a server on this machine or the local network needs no key", () => {
    for (const base of ["http://127.0.0.1:11434/v1", "http://localhost:8000/v1", "http://10.0.0.5/v1", "http://192.168.1.20:11434/v1", "http://172.20.0.3/v1", "http://100.75.22.16:8317/v1", "http://ollama:11434/v1", "http://gpu.local/v1"]) {
      expect(aiReady("", base)).toBe(true);
    }
  });
  test("a public service without a key is not set up", () => {
    for (const base of ["https://ai.sumopod.com/v1", "https://api.groq.com/openai/v1", "https://172.32.0.1/v1", "not a url", ""]) {
      expect(aiReady("", base)).toBe(false);
    }
  });
});
