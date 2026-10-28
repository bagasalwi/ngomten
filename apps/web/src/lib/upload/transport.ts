import { ANSWER_MS, STALL_MS, UploadError, UPLOAD_MESSAGES } from "./plan";

/**
 * One HTTP request of an upload. Answers { status, body } (status 0 when there was no answer: a
 * dropped connection, or no progress for STALL_MS) and throws only when cancelled. In the browser
 * it is an XMLHttpRequest, for upload progress; elsewhere (tests) fetch.
 */
export interface SendRequest {
  method: "GET" | "POST" | "PUT" | "DELETE";
  url: string;
  body?: Blob | FormData | string | null;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Bytes of the body sent so far. */
  onProgress?: (loaded: number) => void;
  /** How long the server may take to answer once the body is sent. */
  answerMs?: number;
}
export interface SendResult { status: number; body: any }
export type Transport = (request: SendRequest) => Promise<SendResult>;

const cancelled = () => new UploadError(UPLOAD_MESSAGES.cancelled, { cancelled: true });

function parse(text: string): any {
  try { return text ? JSON.parse(text) : {}; } catch { return {}; }
}

export const xhrTransport: Transport = (request) => new Promise((resolve, reject) => {
  if (request.signal?.aborted) return reject(cancelled());
  const xhr = new XMLHttpRequest();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let settled = false;
  const finish = (result: SendResult | Error) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    request.signal?.removeEventListener("abort", onAbort);
    if (result instanceof Error) reject(result);
    else resolve(result);
  };
  // No progress for a while counts as a dropped connection (phones often hang rather than fail).
  const watch = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => { xhr.abort(); finish({ status: 0, body: {} }); }, ms);
  };
  const onAbort = () => { xhr.abort(); finish(cancelled()); };
  request.signal?.addEventListener("abort", onAbort);
  xhr.open(request.method, request.url);
  for (const [name, value] of Object.entries(request.headers || {})) xhr.setRequestHeader(name, value);
  xhr.upload.onprogress = (event) => { request.onProgress?.(event.loaded); watch(STALL_MS); };
  xhr.upload.onload = () => watch(request.answerMs ?? ANSWER_MS);
  xhr.onload = () => finish({ status: xhr.status, body: parse(xhr.responseText) });
  xhr.onerror = () => finish({ status: 0, body: {} });
  xhr.ontimeout = () => finish({ status: 0, body: {} });
  watch(request.body ? STALL_MS : request.answerMs ?? ANSWER_MS);
  xhr.send(request.body ?? null);
});

export const fetchTransport: Transport = async (request) => {
  if (request.signal?.aborted) throw cancelled();
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  request.signal?.addEventListener("abort", onAbort);
  const timer = setTimeout(() => controller.abort(), STALL_MS + (request.answerMs ?? ANSWER_MS));
  try {
    const response = await fetch(request.url, { method: request.method, body: request.body ?? undefined, headers: request.headers, signal: controller.signal });
    const body = parse(await response.text());
    if (request.body instanceof Blob) request.onProgress?.(request.body.size);
    return { status: response.status, body };
  } catch {
    if (request.signal?.aborted) throw cancelled();
    return { status: 0, body: {} };
  } finally {
    clearTimeout(timer);
    request.signal?.removeEventListener("abort", onAbort);
  }
};

export const defaultTransport: Transport = (request) => (typeof XMLHttpRequest === "function" ? xhrTransport : fetchTransport)(request);
