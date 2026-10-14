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
 * Needs a same-origin frame (sandbox="allow-same-origin") so contentDocument is reachable. The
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

/** Make target's children equal to source's, keeping nodes whose kind and tag still match. */
function morphChildren(doc: Document, target: Node, source: Node) {
  const have = Array.from(target.childNodes), want = Array.from(source.childNodes);
  want.forEach((next, i) => {
    const current = have[i];
    if (!current) target.appendChild(doc.importNode(next, true));
    else if (current.nodeType !== next.nodeType || current.nodeName !== next.nodeName || (current as Element).namespaceURI !== (next as Element).namespaceURI) {
      target.replaceChild(doc.importNode(next, true), current);
    } else if (current.nodeType === Node.ELEMENT_NODE) {
      syncAttributes(current as Element, next as Element);
      morphChildren(doc, current, next);
    } else if (current.nodeValue !== next.nodeValue) current.nodeValue = next.nodeValue;
  });
  for (let i = have.length - 1; i >= want.length; i--) target.removeChild(have[i]);
}

/**
 * Update `doc` in place to `html`. Returns false (and changes nothing) when the head differs
 * structurally, so the caller reloads the frame instead.
 */
export function patchDocument(doc: Document, html: string): boolean {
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
  morphChildren(doc, doc.body, next.body);
  return true;
}

export function liveDocument(iframe: HTMLIFrameElement, options: LiveDocumentOptions) {
  let opts = options;
  /** The document the frame shows, or is loading. */
  let shown: string | null = iframe.getAttribute("srcdoc");
  let wanted = opts.html;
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
    if (wanted === shown || loading) return;
    const doc = ready();
    if (doc && patchDocument(doc, wanted)) {
      shown = wanted;
      opts.onupdate?.();
    } else reload(wanted);
  };
  const onLoad = () => {
    if (!ready()) return;
    // The frame shows its srcdoc attribute; apply a change that came while it loaded.
    loading = false;
    shown = iframe.getAttribute("srcdoc");
    flush();
  };
  iframe.addEventListener("load", onLoad);

  // A server-rendered frame may have loaded before hydration: update it in place.
  if (ready()) { loading = false; flush(); }
  else if (shown !== wanted) reload(wanted);

  return {
    update(next: LiveDocumentOptions) {
      opts = next;
      if (next.html === wanted) return;
      wanted = next.html;
      if (wanted === shown) { clearTimeout(timer); timer = undefined; firstWait = 0; return; }
      const delay = next.delay ?? 100;
      if (!typing() || loading) return flush();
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
