import { afterEach, expect, test } from 'bun:test';
import { attemptWebSearch, searchWebForCaption, mergeWebGrounding, formatSearchResultsForPrompt, webSearchRoute } from '../packages/caption-engine/src';
import { formatFactsForPrompt } from '../packages/caption-engine/src/facts';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

test('searches the proxy /v1/search and turns results into sources with snippets', async () => {
  let called = '';
  globalThis.fetch = (async (url: string, init: any) => {
    called = url;
    expect(JSON.parse(init.body).query).toBe('Firefly Wedding anime');
    return new Response(JSON.stringify({ provider: 'tavily-search', results: [
      { title: 'Firefly Wedding - Wikipedia', url: 'https://en.wikipedia.org/wiki/Firefly_Wedding', snippet: 'An anime adaptation produced by David Production premiered on October 9, 2026.' },
      { title: 'dup', url: 'https://en.wikipedia.org/wiki/Firefly_Wedding', snippet: 'x' },
      { title: 'bad', url: 'javascript:alert(1)', snippet: 'x' },
    ] }), { status: 200 });
  }) as any;
  const web = await searchWebForCaption('http://127.0.0.1:20128/v1', 'k', 'Firefly Wedding anime');
  expect(called).toBe('http://127.0.0.1:20128/v1/search');
  expect(web?.sources).toEqual([{ title: 'Firefly Wedding - Wikipedia', uri: 'https://en.wikipedia.org/wiki/Firefly_Wedding' }]);
  expect(web?.supports[0]).toEqual({ text: 'An anime adaptation produced by David Production premiered on October 9, 2026.', sourceIndices: [0] });
  expect(formatSearchResultsForPrompt(web!)).toContain('[1] Firefly Wedding - Wikipedia (https://en.wikipedia.org/wiki/Firefly_Wedding)');
});

test('a Tavily key searches Tavily directly with that key, not the AI proxy', async () => {
  let called = ''; let auth = '';
  globalThis.fetch = (async (url: string, init: any) => {
    called = url; auth = init.headers.Authorization;
    return new Response(JSON.stringify({ query: 'q', results: [
      { title: 'Firefly Wedding', url: 'https://example.com/fw', content: 'Produced by David Production.', score: 0.9 },
    ] }), { status: 200 });
  }) as any;
  const web = await searchWebForCaption('http://127.0.0.1:8990/v1', 'proxy-key', 'Firefly Wedding', undefined, 'tvly-test');
  expect(called).toBe('https://api.tavily.com/search');
  expect(auth).toBe('Bearer tvly-test');
  expect(web?.supports[0].text).toBe('Produced by David Production.');
  // A blank Tavily key keeps the proxy route.
  await searchWebForCaption('http://127.0.0.1:20128/v1', 'proxy-key', 'q', undefined, '  ');
  expect(called).toBe('http://127.0.0.1:20128/v1/search');
  expect(auth).toBe('Bearer proxy-key');
});

test('Anthropic has no search endpoint: Tavily with a key, nothing (and no key sent) without one', async () => {
  const called: string[] = [];
  globalThis.fetch = (async (url: string) => {
    called.push(url);
    return new Response(JSON.stringify({ results: [{ title: 'T', url: 'https://example.com/t', content: 'Isi.' }] }), { status: 200 });
  }) as any;
  expect(await searchWebForCaption('https://api.anthropic.com/v1', 'sk-ant-key', 'q')).toBeUndefined();
  expect(called).toEqual([]);
  expect(await searchWebForCaption('https://api.anthropic.com/v1', 'sk-ant-key', 'q', undefined, 'tvly-test')).toBeDefined();
  expect(called).toEqual(['https://api.tavily.com/search']);
});

test('search failures never block the caption', async () => {
  globalThis.fetch = (async () => new Response('nope', { status: 500 })) as any;
  expect(await searchWebForCaption('http://x/v1', 'k', 'q')).toBeUndefined();
  globalThis.fetch = (async () => { throw new Error('down'); }) as any;
  expect(await searchWebForCaption('http://x/v1', 'k', 'q')).toBeUndefined();
  globalThis.fetch = (async () => new Response(JSON.stringify({ results: [] }), { status: 200 })) as any;
  expect(await searchWebForCaption('http://x/v1', 'k', 'q')).toBeUndefined();
  expect(await searchWebForCaption('http://x/v1', '', 'q')).toBeUndefined();
});

test('native grounding and searched results merge without duplicate sources', () => {
  const native = { supportedText: ['A'], sources: [{ title: 'G', uri: 'https://g' }], supports: [{ text: 'A', sourceIndices: [0] }], queries: ['q1'] };
  const searched = { supportedText: ['B', 'C'], sources: [{ title: 'G', uri: 'https://g' }, { title: 'T', uri: 'https://t' }], supports: [{ text: 'B', sourceIndices: [0] }, { text: 'C', sourceIndices: [1] }], queries: ['q2'] };
  const merged = mergeWebGrounding(native, searched)!;
  expect(merged.sources.map((s) => s.uri)).toEqual(['https://g', 'https://t']);
  expect(merged.supports).toContainEqual({ text: 'C', sourceIndices: [1] });
  expect(merged.queries).toEqual(['q1', 'q2']);
  expect(mergeWebGrounding(undefined, searched)).toBe(searched);
});

test('prompt points non-Gemini models at the search results instead of Google Search', () => {
  expect(formatFactsForPrompt({}, { webSearch: true, searchResults: true })).toContain('HASIL PENCARIAN WEB');
  expect(formatFactsForPrompt({}, { webSearch: true })).toContain('cari lewat Google Search');
});

test('the search route an AI config gives: off, Tavily, Gemini, the proxy, or nowhere (Anthropic without a key)', () => {
  const anthropic = { apiBaseUrl: 'https://api.anthropic.com/v1', model: 'claude-opus-5-5' };
  expect(webSearchRoute({ ...anthropic, webSearch: true })).toBe('none');
  expect(webSearchRoute({ ...anthropic, hasSearchApiKey: true })).toBe('tavily');
  expect(webSearchRoute({ ...anthropic, webSearch: false, hasSearchApiKey: true })).toBe('off');
  expect(webSearchRoute({ apiBaseUrl: 'https://ai.sumopod.com/v1', model: 'gemini/gemini-3.8-flash' })).toBe('google');
  expect(webSearchRoute({ apiBaseUrl: 'http://127.0.0.1:20128/v1', model: 'MiniMax-M2.7-highspeed' })).toBe('proxy');
});

test('an attempt says why it found nothing (the settings page tests the key with it)', async () => {
  expect(await attemptWebSearch('https://api.anthropic.com/v1', 'sk-ant-key', 'q')).toEqual({ reason: 'no_route' });
  globalThis.fetch = (async () => new Response('unauthorized', { status: 401 })) as any;
  expect(await attemptWebSearch('https://api.anthropic.com/v1', 'sk-ant-key', 'q', undefined, 'tvly-bad')).toEqual({ via: 'tavily', reason: 'http', status: 401 });
  globalThis.fetch = (async () => new Response('not found', { status: 404 })) as any;
  expect(await attemptWebSearch('http://x/v1', 'k', 'q')).toEqual({ via: 'proxy', reason: 'http', status: 404 });
  globalThis.fetch = (async () => new Response(JSON.stringify({ results: [] }), { status: 200 })) as any;
  expect(await attemptWebSearch('http://x/v1', 'k', 'q')).toEqual({ via: 'proxy', reason: 'empty' });
  globalThis.fetch = (async () => { throw new Error('down'); }) as any;
  expect(await attemptWebSearch('http://x/v1', 'k', 'q')).toEqual({ via: 'proxy', reason: 'failed' });
});
