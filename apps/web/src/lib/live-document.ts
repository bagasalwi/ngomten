/**
 * Svelte action: keep one document per preview iframe and update it in place.
 *
 * Binding `srcdoc={html}` makes the browser parse, style and lay out a whole new document on every
 * config change (every keystroke), and Chromium keeps much of each document's native memory. With
 * `use:liveDocument={{ html, onupdate }}` the frame keeps its document:
 *   - a new body (the usual case: texts, positions, colours) is morphed into the current one, so
 *     unchanged nodes, images included, stay as they are; body and <html> attributes are synced;
 *   - <head> styles are rewritten only when their text changed;
 *   - the whole srcdoc reloads only when the head differs structurally (other elements or another
 *     @font-face set), or before the first document has loaded.
 * In-place updates call `onupdate` (re-measure there); reloads fire the iframe's own load event.
 *
 * While a text field has focus, updates wait for a 100 ms pause (at most 400 ms), so typing does not
 * rebuild the preview per keystroke. Everything else (drag release, buttons, keys on the preview)
 * applies at once. Pointer-driven live sizes that write straight into the document are untouched.
 *
 * In-place updates need a same-origin frame (sandbox="allow-same-origin") so contentDocument is
 * reachable. A sandboxed frame without it (an opaque origin, e.g. the editorial previews that run
 * their own layout scripts) gets the typing delay too, and body-only changes go to its document by
 * message when it was built with withLiveBody; other changes reload its srcdoc. The
 * markup keeps a `srcdoc` attribute for the server render and hydration, but only with the first
 * document (`let first; $: if (first === undefined) first = html;`): any later change of the
 * attribute would navigate the frame again. A frame whose attribute is missing or stale is
 * brought up to date by the action.
 */
export interface LiveDocumentOptions {
  html: string;
  /** After an in-place update (the document object stays the same). */
  onupdate?: () => void;
  /** Trailing delay while typing, ms. */
  delay?: number;
}

const TEXT_INPUTS = new Set(["text", "search", "url", "email", "tel", "number", "password", ""]);

/** A text field of the page has focus (typing). */
function typing(): boolean {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) return TEXT_INPUTS.has(el.type);
  return el.isContentEditable;
}

const fontFaces = (css: string) => (css.match(/@font-face\s*\{[^}]*\}/g) || []).join("");

function sameAttributes(a: Element, b: Element): boolean {
  if (a.attributes.length !== b.attributes.length) return false;
  for (const attr of Array.from(b.attributes)) if (a.getAttribute(attr.name) !== attr.value) return false;
  return true;
}

function syncAttributes(target: Element, source: Element) {
  for (const attr of Array.from(target.attributes)) if (!source.hasAttribute(attr.name)) target.removeAttribute(attr.name);
  for (const attr of Array.from(source.attributes)) if (target.getAttribute(attr.name) !== attr.value) target.setAttribute(attr.name, attr.value);
}

/**
 * Make target's children equal to source's, keeping nodes whose kind and tag still match. New
 * nodes are moved over from source (which is left incomplete).
 */
function morphChildren(target: Node, source: Node) {
  const have = Array.from(target.childNodes), want = Array.from(source.childNodes);
  want.forEach((next, i) => {
    const current = have[i];
    if (!current) target.appendChild(next);
    else if (current.nodeType !== next.nodeType || current.nodeName !== next.nodeName || (current as Element).namespaceURI !== (next as Element).namespaceURI) {
      target.replaceChild(next, current);
    } else if (current.nodeType === Node.ELEMENT_NODE) {
      syncAttributes(current as Element, next as Element);
      morphChildren(current, next);
    } else if (current.nodeValue !== next.nodeValue) current.nodeValue = next.nodeValue;
  });
  for (let i = have.length - 1; i >= want.length; i--) target.removeChild(have[i]);
}

/** A document's markup around the body content: everything up to <body …>, the content, the rest. */
function split(html: string): { prefix: string; body: string; suffix: string } | null {
  const open = /<body\b[^>]*>/i.exec(html);
  if (!open) return null;
  const start = open.index + open[0].length, end = html.lastIndexOf("</body>");
  return end < start ? null : { prefix: html.slice(0, start), body: html.slice(start, end), suffix: html.slice(end) };
}

/** One <template> per frame document to parse new body content in (no document per update). */
const parsers = new WeakMap<Document, HTMLTemplateElement>();

/**
 * Update `doc` in place to `html`. `previous` is the markup the document was built from: when
 * only the body content differs, nothing else is parsed or compared. Returns false (and changes
 * nothing) when the head differs structurally, so the caller reloads the frame instead.
 */
export function patchDocument(doc: Document, html: string, previous?: string | null): boolean {
  const before = previous ? split(previous) : null, after = split(html);
  if (before && after && before.prefix === after.prefix && before.suffix === after.suffix) {
    let template = parsers.get(doc);
    if (!template) parsers.set(doc, (template = doc.createElement("template")));
    template.innerHTML = after.body;
    morphChildren(doc.body, template.content);
    template.innerHTML = "";
    return true;
  }
  const next = new DOMParser().parseFromString(html, "text/html");
  if (Boolean(doc.doctype) !== Boolean(next.doctype) || doc.compatMode !== next.compatMode) return false;
  const have = Array.from(doc.head.children), want = Array.from(next.head.children);
  if (have.length !== want.length) return false;
  for (let i = 0; i < want.length; i++) {
    const a = have[i], b = want[i];
    if (a.tagName !== b.tagName || !sameAttributes(a, b)) return false;
    if (b.tagName === "STYLE" ? fontFaces(a.textContent || "") !== fontFaces(b.textContent || "") : a.innerHTML !== b.innerHTML) return false;
  }
  for (let i = 0; i < want.length; i++) if (have[i].tagName === "STYLE" && have[i].textContent !== want[i].textContent) have[i].textContent = want[i].textContent;
  syncAttributes(doc.documentElement, next.documentElement);
  syncAttributes(doc.body, next.body);
  morphChildren(doc.body, doc.adoptNode(next.body));
  return true;
}

/**
 * Resolves once every image of the document has loaded (rejects when one is broken), like
 * Promise.all(images.map(img => img.decode())) but without asking for a new decode of images that
 * are already complete: the morph keeps unchanged <img> elements, and a decode() per update would
 * hold one more decoded copy of each logo until the next garbage collection.
 */
export function imagesReady(doc: Document): Promise<unknown> {
  // Still loading, broken, or without an intrinsic size (some SVGs): decode() decides, as before.
  return Promise.all(Array.from(doc.images).map((img) => img.complete && img.naturalWidth ? undefined : img.decode()));
}

// ---------------------------------------------------------------------------------------------
// Sandboxed frames that run their own scripts (allow-scripts without allow-same-origin): the parent
// cannot reach their document, so the document itself takes body updates by message.

const LIVE_BODY = "mokusocial:live-body";
/**
 * Script for a sandboxed preview document: it takes { type, body, attributes } from the parent
 * window only, waits until the document's own layout scripts are done (body[data-layout-ready]
 * when a script sets it, no highlight paint pending; at most 3 s), drops the listeners and
 * observers those scripts left (document.fonts events, ResizeObserver), then morphs the body into
 * the new one (unchanged nodes, images included, stay; everything the scripts changed is reset to
 * the markup) and runs fresh copies of the body scripts, in order, as a new load would.
 */
const LIVE_BODY_SCRIPT = `<script data-live-body>(()=>{const cleanups=[];const fonts=document.fonts,add=fonts.addEventListener.bind(fonts);fonts.addEventListener=(type,fn,options)=>{cleanups.push(()=>fonts.removeEventListener(type,fn,options));return add(type,fn,options)};const Observer=window.ResizeObserver;if(Observer)window.ResizeObserver=class extends Observer{constructor(callback){super(callback);cleanups.push(()=>this.disconnect())}};const sync=(target,source)=>{for(const attribute of Array.from(target.attributes))if(!source.hasAttribute(attribute.name))target.removeAttribute(attribute.name);for(const attribute of Array.from(source.attributes))if(target.getAttribute(attribute.name)!==attribute.value)target.setAttribute(attribute.name,attribute.value)};const morph=(target,source)=>{const have=Array.from(target.childNodes),want=Array.from(source.childNodes);want.forEach((node,i)=>{const current=have[i];if(!current)target.appendChild(node);else if(current.nodeType!==node.nodeType||current.nodeName!==node.nodeName||current.namespaceURI!==node.namespaceURI||node.nodeName==="SCRIPT")target.replaceChild(node,current);else if(current.nodeType===1){sync(current,node);morph(current,node)}else if(current.nodeValue!==node.nodeValue)current.nodeValue=node.nodeValue});for(let i=have.length-1;i>=want.length;i--)target.removeChild(have[i])};let next=null,since=0,timer=0;const settled=()=>{const body=document.body,data=body.dataset;const expects=Array.from(body.querySelectorAll("script")).some((script)=>/layoutReady\\s*=\\s*["']true/.test(script.textContent||""));return(!expects||data.layoutReady==="true")&&data.highlightReady!=="false"};const apply=()=>{timer=0;if(!next)return;if(!settled()&&performance.now()-since<3000){timer=setTimeout(apply,16);return}const message=next;next=null;cleanups.splice(0).forEach((cleanup)=>cleanup());const body=document.body;for(const attribute of Array.from(body.attributes))body.removeAttribute(attribute.name);for(const [name,value] of message.attributes)body.setAttribute(name,value);const template=document.createElement("template");template.innerHTML=message.body;for(const old of Array.from(template.content.querySelectorAll("script"))){const script=document.createElement("script");for(const attribute of Array.from(old.attributes))script.setAttribute(attribute.name,attribute.value);script.textContent=old.textContent;old.replaceWith(script)}morph(body,template.content)};addEventListener("message",(event)=>{const data=event.data;if(event.source!==parent||!data||data.type!=="${LIVE_BODY}"||typeof data.body!=="string"||!Array.isArray(data.attributes))return;if(!next)since=performance.now();next=data;if(!timer)apply()})})();</script>`;

/**
 * A sandboxed preview document (opaque origin, own scripts) that takes body updates from
 * liveDocument instead of a new document per change. Preview documents only.
 */
export function withLiveBody(html: string): string {
  const at = html.indexOf("</head>");
  return at < 0 ? html : html.slice(0, at) + LIVE_BODY_SCRIPT + html.slice(at);
}

let attributeParser: HTMLTemplateElement | undefined;
/** The attributes of the <body …> tag that ends `prefix`. */
function bodyAttributes(prefix: string): Array<[string, string]> {
  const tag = /<body\b([^>]*)>$/i.exec(prefix)?.[1] ?? "";
  attributeParser ??= document.createElement("template");
  attributeParser.innerHTML = `<div${tag}></div>`;
  const div = attributeParser.content.firstElementChild;
  return div ? Array.from(div.attributes).map((attribute): [string, string] => [attribute.name, attribute.value]) : [];
}

/** Send the new body to a withLiveBody document when only the body content changed. */
function postBody(iframe: HTMLIFrameElement, from: string | null, to: string): boolean {
  const before = from ? split(from) : null, after = split(to);
  if (!before || !after || before.prefix !== after.prefix || before.suffix !== after.suffix || !after.prefix.includes(LIVE_BODY_SCRIPT)) return false;
  const win = iframe.contentWindow;
  if (!win) return false;
  win.postMessage({ type: LIVE_BODY, body: after.body, attributes: bodyAttributes(after.prefix) }, "*");
  return true;
}

export function liveDocument(iframe: HTMLIFrameElement, options: LiveDocumentOptions) {
  let opts = options;
  /** contentDocument is reachable once loaded (not an opaque origin). */
  const reachable = !iframe.hasAttribute("sandbox") || iframe.sandbox.contains("allow-same-origin");
  /** The document the frame shows, or is loading. */
  let shown: string | null = iframe.getAttribute("srcdoc");
  let wanted = opts.html;
  /** A srcdoc is loading (an opaque frame: or may be, until its first load event). */
  let loading = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let firstWait = 0;

  /** The frame's srcdoc document, once loaded (not the initial about:blank). */
  const ready = (): Document | null => {
    const doc = iframe.contentDocument;
    return doc && doc.readyState === "complete" && doc.URL === "about:srcdoc" ? doc : null;
  };
  const reload = (html: string) => {
    loading = true;
    shown = html;
    iframe.srcdoc = html;
  };
  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    firstWait = 0;
    if (wanted === shown) return;
    if (!reachable) {
      // Its own script takes the new body once the document has loaded; anything else reloads.
      if (!loading && postBody(iframe, shown, wanted)) shown = wanted;
      else reload(wanted);
      return;
    }
    if (loading) return;
    const doc = ready();
    if (doc && patchDocument(doc, wanted, shown)) {
      shown = wanted;
      opts.onupdate?.();
    } else reload(wanted);
  };
  const onLoad = () => {
    if (!reachable) { loading = false; shown = iframe.getAttribute("srcdoc"); return; }
    if (!ready()) return;
    // The frame shows its srcdoc attribute; apply a change that came while it loaded.
    loading = false;
    shown = iframe.getAttribute("srcdoc");
    flush();
  };
  iframe.addEventListener("load", onLoad);

  // A server-rendered frame may have loaded before hydration: update it in place.
  if (reachable && ready()) { loading = false; flush(); }
  else if (shown !== wanted) reload(wanted);

  return {
    update(next: LiveDocumentOptions) {
      opts = next;
      if (next.html === wanted) return;
      wanted = next.html;
      if (wanted === shown) { clearTimeout(timer); timer = undefined; firstWait = 0; return; }
      const delay = next.delay ?? 100;
      if (!typing() || (reachable && loading)) return flush();
      const now = Date.now();
      if (!firstWait) firstWait = now;
      clearTimeout(timer);
      // Trailing, but never more than four delays behind the first waiting change.
      timer = setTimeout(flush, Math.max(0, Math.min(delay, firstWait + delay * 4 - now)));
    },
    destroy() {
      clearTimeout(timer);
      iframe.removeEventListener("load", onLoad);
    },
  };
}
