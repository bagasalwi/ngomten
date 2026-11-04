import { afterEach, describe, expect, test } from "bun:test";
import { fromAnthropicMessage, postChatCompletion, toAnthropicMessagesBody } from "../packages/shared/src/ai-chat";
import { chatJson } from "../packages/lyrics/src/ai";
import { captionChatFor } from "../apps/web/src/lib/server/caption-rewrite";

/**
 * Every AI call goes through postChatCompletion: OpenAI-compatible or Anthropic's Messages API,
 * and one retry on the backup model when the main one is busy (Kiro's 429 capacity refusal).
 */

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

type Call = { url: string; headers: Record<string, string>; body: any };
function recorder(answers: Array<(call: Call) => Response>) {
  const calls: Call[] = [];
  const fetchImpl = async (url: string, init?: RequestInit) => {
    const call = { url, headers: init?.headers as Record<string, string>, body: JSON.parse(String(init?.body)) };
    calls.push(call);
    return answers[Math.min(calls.length - 1, answers.length - 1)](call);
  };
  return { calls, fetchImpl };
}
const ok = (content: string) => () => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
const status = (code: number, text = "busy") => () => new Response(text, { status: code });
const BODY = { messages: [{ role: "system", content: "Kamu redaktur." }, { role: "user", content: "Tulis caption." }], temperature: 1.4, max_tokens: 900 };

describe("postChatCompletion (OpenAI-compatible)", () => {
  test("one call to /chat/completions with the model and a bearer key", async () => {
    const { calls, fetchImpl } = recorder([ok("Halo")]);
    const answer = await postChatCompletion({ apiBase: "http://127.0.0.1:8990/v1/", apiKey: "k", model: "claude-opus-5.5", fallbackModel: "claude-sonnet-5.5", body: BODY, fetchImpl });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("http://127.0.0.1:8990/v1/chat/completions");
    expect(calls[0].headers.Authorization).toBe("Bearer k");
    expect(calls[0].body).toMatchObject({ model: "claude-opus-5.5", temperature: 1.4, max_tokens: 900 });
    expect(answer).toMatchObject({ model: "claude-opus-5.5", busy: false });
    expect((await answer.response.json()).choices[0].message.content).toBe("Halo");
  });

  test("busy main model (429 INSUFFICIENT_MODEL_CAPACITY): the backup model once", async () => {
    const { calls, fetchImpl } = recorder([status(429, '{"error":{"message":"INSUFFICIENT_MODEL_CAPACITY"}}'), ok("Dari Sonnet")]);
    const answer = await postChatCompletion({ apiBase: "http://x/v1", apiKey: "k", model: "claude-opus-5.5", fallbackModel: "claude-sonnet-5.5", body: BODY, fetchImpl });
    expect(calls.map((c) => c.body.model)).toEqual(["claude-opus-5.5", "claude-sonnet-5.5"]);
    expect(answer).toMatchObject({ model: "claude-sonnet-5.5", busy: false });
    expect(answer.response.ok).toBe(true);
  });

  test("both busy: busy, no third call; no backup: no retry; other errors: no retry", async () => {
    const both = recorder([status(529), status(503)]);
    const answer = await postChatCompletion({ apiBase: "http://x/v1", apiKey: "k", model: "a", fallbackModel: "b", body: BODY, fetchImpl: both.fetchImpl });
    expect(both.calls).toHaveLength(2);
    expect(answer.busy).toBe(true);

    const none = recorder([status(429)]);
    expect((await postChatCompletion({ apiBase: "http://x/v1", apiKey: "k", model: "a", fallbackModel: " ", body: BODY, fetchImpl: none.fetchImpl })).busy).toBe(true);
    expect(none.calls).toHaveLength(1);

    const same = recorder([status(429)]);
    await postChatCompletion({ apiBase: "http://x/v1", apiKey: "k", model: "a", fallbackModel: "a", body: BODY, fetchImpl: same.fetchImpl });
    expect(same.calls).toHaveLength(1);

    const broken = recorder([status(400, "bad request")]);
    const refused = await postChatCompletion({ apiBase: "http://x/v1", apiKey: "k", model: "a", fallbackModel: "b", body: BODY, fetchImpl: broken.fetchImpl });
    expect(broken.calls).toHaveLength(1);
    expect(refused).toMatchObject({ busy: false });
    expect(refused.response.status).toBe(400);
  });
});

describe("postChatCompletion (Anthropic Messages API)", () => {
  const anthropicAnswer = (text: string) => () => new Response(JSON.stringify({ id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 } }), { status: 200 });

  test("POST /messages with x-api-key and anthropic-version; system lifted out; answer in the OpenAI shape", async () => {
    const { calls, fetchImpl } = recorder([anthropicAnswer("Caption dari Claude")]);
    const answer = await postChatCompletion({ provider: "anthropic", apiBase: "https://api.anthropic.com/v1", apiKey: "sk-ant-test", model: "claude-opus-5-5", body: { ...BODY, tools: [{ googleSearch: {} }] }, fetchImpl });
    expect(calls[0].url).toBe("https://api.anthropic.com/v1/messages");
    expect(calls[0].headers["x-api-key"]).toBe("sk-ant-test");
    expect(calls[0].headers["anthropic-version"]).toBe("2023-06-01");
    expect(calls[0].headers.Authorization).toBeUndefined();
    // No temperature: Claude 5 refuses it (400 "deprecated for this model").
    expect(calls[0].body).toEqual({ model: "claude-opus-5-5", max_tokens: 900, system: "Kamu redaktur.", messages: [{ role: "user", content: "Tulis caption." }] });
    const data = await answer.response.json();
    expect(data.choices[0].message.content).toBe("Caption dari Claude");
    expect(answer).toMatchObject({ model: "claude-opus-5-5", busy: false });
  });

  test("overloaded (529): Sonnet as the backup model; errors pass through untouched", async () => {
    const { calls, fetchImpl } = recorder([status(529, '{"type":"error","error":{"type":"overloaded_error"}}'), anthropicAnswer("Dari Sonnet")]);
    const answer = await postChatCompletion({ provider: "anthropic", apiBase: "https://api.anthropic.com/v1", apiKey: "k", model: "claude-opus-5-5", fallbackModel: "claude-sonnet-5-5", body: BODY, fetchImpl });
    expect(calls.map((c) => c.body.model)).toEqual(["claude-opus-5-5", "claude-sonnet-5-5"]);
    expect((await answer.response.json()).choices[0].message.content).toBe("Dari Sonnet");

    const denied = recorder([status(401, '{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}')]);
    const refused = await postChatCompletion({ provider: "anthropic", apiBase: "https://api.anthropic.com/v1", apiKey: "bad", model: "m", body: BODY, fetchImpl: denied.fetchImpl });
    expect(refused.response.status).toBe(401);
    expect((await refused.response.json()).error.message).toBe("invalid x-api-key");
  });

  test("translation helpers: max_tokens required, temperature 0–1, text blocks joined", () => {
    expect(toAnthropicMessagesBody({ messages: [{ role: "user", content: "Hai" }] }, "m")).toEqual({ model: "m", max_tokens: 4096, messages: [{ role: "user", content: "Hai" }] });
    expect(toAnthropicMessagesBody({ messages: [{ role: "user", content: "Hai" }], temperature: -1, max_tokens: 60 }, "m")).toEqual({ model: "m", max_tokens: 60, messages: [{ role: "user", content: "Hai" }] });
    const shaped = fromAnthropicMessage({ content: [{ type: "thinking", thinking: "..." }, { type: "text", text: "Satu " }, { type: "text", text: "dua" }], stop_reason: "max_tokens" }) as any;
    expect(shaped.choices[0]).toMatchObject({ message: { content: "Satu dua" }, finish_reason: "length" });
  });
});

describe("callers use the helper", () => {
  test("lyrics chatJson: Anthropic and the backup model", async () => {
    const { calls, fetchImpl } = recorder([status(529), () => new Response(JSON.stringify({ content: [{ type: "text", text: '{"ok":true}' }] }), { status: 200 })]);
    const answer = await chatJson({ provider: "anthropic", apiBase: "https://api.anthropic.com/v1", apiKey: "k", model: "claude-opus-5-5", fallbackModel: "claude-sonnet-5-5" }, [{ role: "user", content: "JSON" }], { fetch: fetchImpl });
    expect(answer).toBe('{"ok":true}');
    expect(calls.map((c) => c.url)).toEqual(["https://api.anthropic.com/v1/messages", "https://api.anthropic.com/v1/messages"]);
  });

  test("caption rewrite: backup model on 429", async () => {
    const { calls, fetchImpl } = recorder([status(429), ok("Judul baru")]);
    const chat = captionChatFor({ apiBaseUrl: "http://x/v1", apiKey: "k", model: "claude-opus-5.5", fallbackModel: "claude-sonnet-5.5", temperature: 0.7, maxTokens: 2000 }, fetchImpl);
    expect(await chat!([{ role: "user", content: "Tulis ulang" }] as any)).toBe("Judul baru");
    expect(calls.map((c) => c.body.model)).toEqual(["claude-opus-5.5", "claude-sonnet-5.5"]);
  });
});
