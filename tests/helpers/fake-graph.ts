/** A fake Meta Graph API for tests: answers by "METHOD /path" (no version, no query) and records calls. */
export type Call = { url: string; method: string; body: URLSearchParams | null; contentType: string | null };

export function fakeGraph(table: Record<string, (call: Call) => { status?: number; json: unknown } | Error>) {
  const calls: Call[] = [];
  const fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method || "GET").toUpperCase();
    const body = typeof init?.body === "string" ? new URLSearchParams(init.body) : init?.body instanceof URLSearchParams ? init.body : null;
    const contentType = new Headers(init?.headers).get("content-type");
    const call = { url, method, body, contentType };
    calls.push(call);
    const pathOnly = new URL(url).pathname.replace(/^\/v\d+\.\d+/, "");
    const handler = table[`${method} ${pathOnly}`];
    if (!handler) return new Response(JSON.stringify({ error: { message: `no fake for ${method} ${pathOnly}`, code: 100 } }), { status: 400 });
    const answer = handler(call);
    if (answer instanceof Error) throw answer;
    return new Response(JSON.stringify(answer.json), { status: answer.status ?? 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { fetch, calls };
}
