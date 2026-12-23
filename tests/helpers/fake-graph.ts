/** A fake Meta Graph API for tests: answers by "METHOD /path" (no version, no query) and records calls. */
export type Call = {
  url: string; method: string; body: URLSearchParams | null; contentType: string | null; headers: Headers;
  /** Files of a multipart call, by field name (its text fields are in `body`). */
  files: Record<string, File>;
  /** A body that is the file itself (rupload). */
  raw: Blob | null;
};

export function fakeGraph(table: Record<string, (call: Call) => { status?: number; json: unknown } | Error>) {
  const calls: Call[] = [];
  const fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method || "GET").toUpperCase();
    const files: Record<string, File> = {};
    let body = typeof init?.body === "string" ? new URLSearchParams(init.body) : init?.body instanceof URLSearchParams ? init.body : null;
    if (init?.body instanceof FormData) {
      body = new URLSearchParams();
      for (const [name, value] of init.body.entries()) { if (typeof value === "string") body.append(name, value); else files[name] = value as File; }
    }
    const headers = new Headers(init?.headers);
    const call: Call = { url, method, body, contentType: headers.get("content-type"), headers, files, raw: init?.body instanceof Blob ? init.body : null };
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
