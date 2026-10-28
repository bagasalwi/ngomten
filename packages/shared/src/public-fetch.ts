/**
 * Server-side fetches of URLs that people (or sites they point at) choose: RSS feeds, Bedah
 * articles and their pictures, tweet media. Only public http(s) addresses are allowed: every
 * private, loopback, link-local, shared, reserved and metadata range is refused, IPv4 written as
 * IPv6 (mapped, compatible, NAT64, 6to4, hex forms) included. The checked address is the one the
 * request then goes to (DNS pinned), and every redirect is checked again, so a name that
 * resolves differently a second time (DNS rebinding) cannot reach the inside.
 *
 * Node-only (node:dns, node:net): import it as "@mokusocial/shared/src/public-fetch", never from
 * the shared index (that one also reaches the browser bundle).
 */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export class PublicUrlError extends Error {
  constructor(message = "Alamat ini tidak bisa dibuka dari server. Gunakan link publik.") {
    super(message);
    this.name = "PublicUrlError";
  }
}

export type ResolveHost = (host: string) => Promise<string[]>;

/** The resolver used when a caller passes none (system DNS). Tests swap it for a stub and put it back. */
export const publicFetchConfig: { resolveHost: ResolveHost } = {
  resolveHost: async (host) => (await lookup(host, { all: true, verbatim: true })).map((entry) => entry.address),
};

function parseIPv4(text: string): number[] | null {
  if (isIP(text) !== 4) return null;
  return text.split(".").map(Number);
}

/** Eight 16-bit groups, or null. Accepts "::" compression, a trailing dotted IPv4 and a zone id. */
export function parseIPv6(input: string): number[] | null {
  let text = input.replace(/^\[|\]$/g, "").split("%")[0].toLowerCase();
  if (!text.includes(":")) return null;
  const dotted = /(\d{1,3}(?:\.\d{1,3}){3})$/.exec(text);
  if (dotted) {
    const v4 = parseIPv4(dotted[1]);
    if (!v4) return null;
    text = `${text.slice(0, -dotted[1].length)}${((v4[0] << 8) | v4[1]).toString(16)}:${((v4[2] << 8) | v4[3]).toString(16)}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const part = (value: string) => (value ? value.split(":") : []);
  const head = part(halves[0]);
  const tail = halves.length === 2 ? part(halves[1]) : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  if (groups.length !== 8 || groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return null;
  return groups.map((group) => Number.parseInt(group, 16));
}

function isPrivateIPv4([a, b, c]: number[]): boolean {
  return a === 0 // "this" network
    || a === 10 // private
    || (a === 100 && b >= 64 && b <= 127) // shared address space (CGNAT; Alibaba metadata)
    || a === 127 // loopback
    || (a === 169 && b === 254) // link-local (cloud metadata 169.254.169.254)
    || (a === 172 && b >= 16 && b <= 31) // private
    || (a === 192 && b === 0 && (c === 0 || c === 2)) // IETF protocol assignments, TEST-NET-1
    || (a === 192 && b === 88 && c === 99) // 6to4 relay anycast
    || (a === 192 && b === 168) // private
    || (a === 198 && (b === 18 || b === 19)) // benchmarking
    || (a === 198 && b === 51 && c === 100) // TEST-NET-2
    || (a === 203 && b === 0 && c === 113) // TEST-NET-3
    || a >= 224; // multicast, reserved, broadcast
}

function isPrivateIPv6(h: number[]): boolean {
  const embedded = (high: number, low: number) => [high >> 8, high & 255, low >> 8, low & 255];
  // ::/96 (unspecified, loopback, IPv4-compatible) and ::ffff:0:0/96 (IPv4-mapped): the IPv4 decides
  // for mapped addresses; the deprecated compatible form is refused outright.
  if (h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0) {
    return h[5] === 0xffff ? isPrivateIPv4(embedded(h[6], h[7])) : true;
  }
  // NAT64 64:ff9b::/96 reaches the IPv4 inside; 64:ff9b:1::/48 is local use.
  if (h[0] === 0x64 && h[1] === 0xff9b) return h[2] !== 0 || h[3] !== 0 || h[4] !== 0 || h[5] !== 0 || isPrivateIPv4(embedded(h[6], h[7]));
  // 6to4 2002::/16 carries an IPv4 in groups 2-3.
  if (h[0] === 0x2002) return isPrivateIPv4(embedded(h[1], h[2]));
  // Only global unicast 2000::/3 is public; that excludes fc00::/7, fe80::/10, fec0::/10, ff00::/8, 100::/64.
  if ((h[0] & 0xe000) !== 0x2000) return true;
  // 2001::/23 (Teredo, ORCHID, benchmarking…) and 2001:db8::/32 documentation.
  if (h[0] === 0x2001 && (h[1] < 0x200 || h[1] === 0xdb8)) return true;
  // 3fff::/20 documentation (RFC 9637).
  if (h[0] === 0x3fff && h[1] < 0x1000) return true;
  return false;
}

/** True for every address a server-side fetch must not reach (unparseable ones included). */
export function isPrivateAddress(address: string): boolean {
  const v4 = parseIPv4(address);
  if (v4) return isPrivateIPv4(v4);
  const v6 = parseIPv6(address);
  return v6 ? isPrivateIPv6(v6) : true;
}

/** Host names that only mean something inside (localhost, mDNS, cloud metadata, home networks). */
export function isInternalHostname(host: string): boolean {
  const name = host.replace(/^\[|\]$/g, "").replace(/\.+$/, "").toLowerCase();
  if (!name) return true;
  return name === "localhost" || name === "metadata" || name === "instance-data" || name === "metadata.google.internal"
    || /\.(localhost|local|internal|intranet|lan|home|corp|home\.arpa)$/.test(name);
}

/**
 * The URL and the public addresses its host resolves to. Throws PublicUrlError for anything
 * else (other schemes, credentials, internal names, any private address among the answers).
 */
export async function resolvePublicUrl(rawUrl: string | URL, resolveHost: ResolveHost = publicFetchConfig.resolveHost): Promise<{ url: URL; addresses: string[] }> {
  let url: URL;
  try { url = new URL(String(rawUrl)); } catch { throw new PublicUrlError("Link tidak valid."); }
  if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) throw new PublicUrlError("Link tidak valid.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isInternalHostname(host)) throw new PublicUrlError();
  const addresses = isIP(host) ? [host] : await resolveHost(host).catch(() => { throw new PublicUrlError(`Domain ${host} tidak ditemukan.`); });
  if (!addresses.length || addresses.some(isPrivateAddress)) throw new PublicUrlError();
  return { url, addresses };
}

const isBun = typeof (globalThis as any).Bun !== "undefined";

/**
 * One request to `url`, connected to `address` (already checked): the URL names the address, the
 * Host header and the TLS server name keep the original host, so certificates are still verified
 * against it. Outside Bun (no TLS server name option) the request goes to the URL as is.
 */
export function pinnedRequest(url: URL, address: string, init: RequestInit, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) || !isBun) return fetchImpl(url.toString(), init);
  const target = new URL(url.toString());
  target.hostname = isIP(address) === 6 ? `[${address}]` : address;
  const headers = new Headers(init.headers);
  headers.set("Host", url.host);
  return fetchImpl(target.toString(), { ...init, headers, ...(url.protocol === "https:" ? { tls: { serverName: host } } : {}) } as RequestInit);
}

export interface PublicFetchOptions {
  resolveHost?: ResolveHost;
  fetchImpl?: typeof fetch;
  maxRedirects?: number;
}

/**
 * fetch() for user-chosen URLs. Each hop is resolved, checked and pinned; redirects are followed
 * here (GET/HEAD; at most 5) unless the caller asks for `redirect: "manual"`, in which case the
 * 3xx response is returned for the caller to pass back through publicFetch.
 */
export async function publicFetch(input: string | URL | Request, init: RequestInit = {}, options: PublicFetchOptions = {}): Promise<Response> {
  if (input instanceof Request) throw new PublicUrlError("publicFetch takes a URL, not a Request.");
  const manual = init.redirect === "manual";
  let current = String(input);
  let requestInit: RequestInit = { ...init, redirect: "manual" };
  for (let hop = 0; hop <= (options.maxRedirects ?? 5); hop++) {
    const { url, addresses } = await resolvePublicUrl(current, options.resolveHost);
    const response = await pinnedRequest(url, addresses[0], requestInit, options.fetchImpl);
    const location = response.headers.get("location");
    if (manual || response.status < 300 || response.status >= 400 || !location) return response;
    if (init.redirect === "error") throw new PublicUrlError("Link ini dialihkan ke alamat lain.");
    const method = (requestInit.method || "GET").toUpperCase();
    if (method !== "GET" && method !== "HEAD") return response;
    await response.body?.cancel().catch(() => undefined);
    current = new URL(location, url).toString();
    requestInit = { ...requestInit, body: undefined };
  }
  throw new PublicUrlError("Terlalu banyak redirect.");
}
