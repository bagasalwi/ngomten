<script lang="ts">
  import WorkspaceFontOptions from "$lib/components/WorkspaceFontOptions.svelte";
  import { nearestSnap, snapTargets } from "$lib/layer-canvas";
  import { onMount, tick, untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import {
    DESIGN_IMAGE_ACCEPT, LAYER_CUTS, LAYER_FONT_OPTIONS, LAYER_GRADIENTS, LAYER_ICONS, LAYER_PATTERNS, LAYER_SHAPES, LAYER_FORMATS, MAX_LAYER_PAGES, layerDocPages, LAYER_NAMES, LAYERS_FIT_MESSAGE, MEDIA_BINDINGS, TEXT_BINDINGS,
    brandEditorialInput, designImageUrl, fontStackIn, isExtraBinding, layerDocFromImages, layerDocSize, layerIconSvg, linkEmbeddedFonts, makeLayer, normalizeLayerDoc, renderLayersHtml, resizeLayerDoc,
    type Layer, type LayerDoc, type LayerFormat, type LayerType,
  } from "@ngomten/template-engine";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import ImagePicker from "$lib/components/editor/ImagePicker.svelte";
  import { designImageFromLibrary, designNameFromFile, sized, uploadDesignImage, uploadDesignImages, type SizedDesignImage } from "$lib/design-images";
  import { liveDocument, withLiveBody } from "$lib/live-document";
  import { useWorkspaceBrand } from "$lib/workspace-brand";
  import { ui } from "$lib/ui-classes";
  import { cn } from "$lib/utils";
  import BackLink from "$lib/components/BackLink.svelte";
  import Icon from "../Icon.svelte";
  import { LAYER_PRESETS } from "./presets";
  import { samplePhotos } from "./sample-photos";

  let {
    initialDoc,
    name = $bindable(),
    backHref = "/templates",
    backLabel = "Template",
    ownCopy = false,
    initialSample = undefined,
    extraContent = {},
    photoUrls = undefined,
    onSave,
  }: {
    initialDoc: LayerDoc;
    name: string;
    backHref?: string;
    backLabel?: string;
    /**
     * Editing one content's own copy of a design ("Edit desain konten ini"), not a template: the
     * canvas size and the name are fixed, the starting designs are not offered, and the preview
     * shows that content's texts and pictures.
     */
    ownCopy?: boolean;
    /** The texts the preview starts with (a content's own); the builder's samples when absent. */
    initialSample?: { title?: string; subtitle?: string; badge?: string; source?: string };
    /** The content's own extra texts (extra1 … extra8) for the preview. */
    extraContent?: Record<string, string>;
    /** The content's pictures for the preview, in slot order; the sample photos when absent. */
    photoUrls?: string[];
    /** Saves the template; resolves to an error message, or null when saved. */
    onSave: (doc: LayerDoc, name: string) => Promise<string | null>;
  } = $props();

  // ------------------------------------------------------------------ document & history
  let doc: LayerDoc = $state(structuredClone(untrack(() => initialDoc)));
  let selId: string | null = $state(untrack(() => initialDoc.layers.find((l) => l.bind === "title")?.id ?? null));
  const size = $derived(layerDocSize(doc));
  /** The page being edited: "" is the first page (the document's own layers). */
  let pageId = $state("");
  const pages = $derived(layerDocPages(doc));
  const page: { background: string; layers: Layer[] } = $derived(pageId ? (doc.pages?.find((p) => p.id === pageId) ?? doc) : doc);
  const sel = $derived(page.layers.find((l) => l.id === selId) ?? null);
  /** Shift+klik: more layers picked besides `selId` (the one the panel shows). */
  let extraIds: string[] = $state([]);
  /** Everything picked, in layer order (back to front). */
  const picked = $derived(page.layers.filter((l) => l.id === selId || extraIds.includes(l.id)));
  // The extra picks end with the main one and never outlive their page.
  $effect(() => {
    const ids = page.layers.map((l) => l.id);
    const keep = selId ? extraIds.filter((id) => id !== selId && ids.includes(id)) : [];
    if (keep.length !== extraIds.length) extraIds = keep;
  });
  function pick(id: string, add = false) {
    if (!add) { selId = id; extraIds = []; return; }
    // Shift+klik adds a layer to the selection, or takes it out again.
    if (id === selId) { selId = extraIds[0] ?? null; extraIds = extraIds.slice(1); }
    else if (extraIds.includes(id)) extraIds = extraIds.filter((other) => other !== id);
    else if (selId) extraIds = [...extraIds, id];
    else selId = id;
  }

  let hist: string[] = [];
  let hi = -1;
  let canUndo = $state(false), canRedo = $state(false);
  let savedSnap = $state("");
  let dirty = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const snap = () => JSON.stringify($state.snapshot(doc));
  function commit() {
    clearTimeout(timer);
    const s = snap();
    if (hist[hi] === s) return;
    hist = hist.slice(0, hi + 1);
    hist.push(s);
    if (hist.length > 150) hist.shift();
    hi = hist.length - 1;
    syncHistory();
  }
  const commitSoon = () => { clearTimeout(timer); timer = setTimeout(commit, 400); };
  function syncHistory() { canUndo = hi > 0; canRedo = hi < hist.length - 1; dirty = (hist[hi] ?? "") !== savedSnap; }
  function restore(s: string) {
    doc = JSON.parse(s);
    if (pageId && !doc.pages?.some((p) => p.id === pageId)) pageId = "";
    if (!page.layers.some((l) => l.id === selId)) selId = null;
    syncHistory();
  }
  function undo() { commit(); if (hi > 0) restore(hist[--hi]); }
  function redo() { if (hi < hist.length - 1) restore(hist[++hi]); }
  onMount(() => { commit(); savedSnap = hist[hi]; syncHistory(); });

  // ------------------------------------------------------------------ sample content
  const LONG_TITLE = "Setahun Setelah Final Arc Paling Emosional, Fans Masih Membahas Momen **Bakugo Go Beyond Plus Ultra** yang Bikin Merinding Sampai Hari Ini";
  const SHORT_TITLE = "Setahun Lalu, Bakugo **Go Beyond Plus Ultra** yang Masih Bikin Merinding";
  let sample = $state(untrack(() => ({
    title: initialSample?.title || SHORT_TITLE, subtitle: initialSample ? initialSample.subtitle || "" : "Momen yang bikin fans kembali menonton ulang episode finalnya.",
    badge: initialSample ? initialSample.badge || "" : "Info, Berita", source: initialSample ? initialSample.source || "" : "Sumber: X / Twitter", photo: 0,
  })));
  let photos: string[] = $state([]);
  onMount(() => { photos = photoUrls?.length ? photoUrls : samplePhotos(); });

  const workspaceBrand = useWorkspaceBrand();
  const brandInput = $derived(brandEditorialInput($workspaceBrand));

  // ------------------------------------------------------------------ typing on the canvas
  /** The text layer being typed in place (double click, Enter, or a new free text). */
  let editId: string | null = $state(null);
  let editField: HTMLTextAreaElement | undefined = $state();
  const editing = $derived(editId ? (page.layers.find((l) => l.id === editId && l.type === "text") ?? null) : null);
  /** Where a text layer's letters come from here: the layer itself, the sample data, or the content (not typed here). */
  function textSource(l: Layer): "layer" | "sample" | null {
    if (!l.bind) return "layer";
    if (isExtraBinding(l.bind)) return String(extraContent[l.bind] ?? "").trim() ? null : "layer";
    if (l.bind === "handle") return null;
    return ownCopy ? null : "sample";
  }
  const editSource = $derived(editing ? textSource(editing) : null);
  const editText = $derived(!editing ? "" : editSource === "sample" ? String(sample[editing.bind as "title" | "subtitle" | "source"] ?? "") : editing.text);
  async function startEdit(l: Layer) {
    if (l.type !== "text" || l.hidden) return;
    if (l.locked) { toast.info("Layer ini dikunci. Buka kuncinya dulu untuk mengetik."); return; }
    if (!textSource(l)) { toast.info(l.bind === "handle" ? "Akun sosial diambil dari Brand workspace." : "Teks ini diisi dari konten. Ubah di editor konten."); return; }
    pick(l.id);
    editId = l.id;
    await tick();
    editField?.focus();
    editField?.select();
  }
  function typeEdit(value: string) {
    if (!editing) return;
    if (editSource === "sample") sample[editing.bind as "title" | "subtitle" | "source"] = value;
    else { editing.text = value.slice(0, 500); commitSoon(); }
  }
  function endEdit() {
    if (!editId) return;
    editId = null;
    commit();
  }
  function onEditKey(e: KeyboardEvent) {
    // Enter is a new line, as in any text box; Esc or Ctrl+Enter is done.
    if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) { e.preventDefault(); endEdit(); }
  }
  // The field closes with its layer: another pick, another page, an undo that took the layer away.
  $effect(() => { if (editId && (selId !== editId || !editing)) editId = null; });

  // While a text is typed its letters come from the field over it, so the frame draws only that layer's box.
  const shownDoc = $derived.by(() => {
    const copy = $state.snapshot(doc) as LayerDoc;
    if (!editId) return copy;
    for (const l of layerDocPages(copy).flatMap((p) => p.layers)) if (l.id === editId) Object.assign(l, { color: "#00000000", emph: "#00000000", mark: "transparent", pattern: "" });
    return copy;
  });

  const previewHtml = $derived(withLiveBody(linkEmbeddedFonts(renderLayersHtml({
    doc: shownDoc,
    content: { ...extraContent, layerPage: pageId, title: sample.title, subtitle: sample.subtitle, badge: sample.badge, source: sample.source },
    images: sample.photo < 0 ? {} : { primary: photos[sample.photo], secondary: photos[1 - sample.photo], tertiary: photos[2] ?? photos[sample.photo] },
    brand: brandInput.brand, logoUrl: brandInput.logoUrl, logoAltUrl: brandInput.logoAltUrl, footerUrl: brandInput.footerUrl,
  }))));
  // The attribute keeps the first document; liveDocument brings later ones into the frame.
  const srcdoc = untrack(() => previewHtml);
  // The faces the design uses, declared on this page too (as links, never Inter: the app has its
  // own), so the typing field shows the same letters as the frame.
  const pageFaces = $derived((previewHtml.match(/@font-face\{[^}]*\}/g) || []).filter((face) => !face.includes("url(data:") && !/font-family:\s*'?Inter'?\s*[;}]/.test(face)).join(""));

  // What the frame reports after fitting texts: the size each text ended at, and texts that spill over.
  let fit: { sizes: Record<string, number>; over: string[] } = $state({ sizes: {}, over: [] });
  let frame: HTMLIFrameElement | undefined = $state();
  function onMessage(event: MessageEvent) {
    const data = event.data;
    if (!frame || event.source !== frame.contentWindow || !data || data.type !== LAYERS_FIT_MESSAGE) return;
    fit = { sizes: data.sizes || {}, over: Array.isArray(data.over) ? data.over : [] };
  }
  /** The size the typed text shows at: what the frame fitted it to, else its own. */
  const editSize = $derived(editing ? (editing.autoFit ? (fit.sizes[editing.id] ?? editing.size) : editing.size) : 0);
  // The field is as tall as its lines, so Posisi vertikal places it like the finished text.
  $effect(() => {
    void [editText, editSize, scale, editing?.w, editing?.lh, editing?.ls, editing?.font, editing?.weight, editing?.pad];
    const el = editField;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  });

  // ------------------------------------------------------------------ stage geometry
  let stage: HTMLElement | undefined = $state();
  let stageW = $state(800), stageH = $state(600);
  let zoom = $state(1), panX = $state(0), panY = $state(0);
  let showSafe = $state(false), showGrid = $state(false);
  onMount(() => {
    if (!stage) return;
    const ro = new ResizeObserver(() => { stageW = stage!.clientWidth; stageH = stage!.clientHeight; });
    ro.observe(stage);
    return () => ro.disconnect();
  });
  // Room for the page tabs on top (52 px) and the zoom bar below (64 px).
  const scale = $derived(Math.max(.05, Math.min((stageW - 48) / size.width, (stageH - 132) / size.height) * zoom));
  const boardLeft = $derived((stageW - size.width * scale) / 2 + panX);
  const boardTop = $derived(52 + (stageH - 116 - size.height * scale) / 2 + panY);

  // ------------------------------------------------------------------ pointer: move, resize, rotate, pan
  type Drag = { mode: "move" | "size" | "rot" | "pan"; dir?: string; id?: string; px: number; py: number; o: { x: number; y: number; w: number; h: number; rot: number }; moved: boolean; /** A multi-selection moved as one: where each layer started. */ group?: Array<{ id: string; x: number; y: number }> };
  let drag: Drag | null = $state(null);
  let guides: Array<{ axis: "x" | "y"; v: number }> = $state([]);
  /** The last press on a layer: a second one soon after opens a text for typing. */
  let lastPress = { id: "", at: 0 };
  const toCanvas = (e: PointerEvent) => {
    const r = stage!.getBoundingClientRect();
    return { x: (e.clientX - r.left - boardLeft) / scale, y: (e.clientY - r.top - boardTop) / scale };
  };
  function onStageDown(e: PointerEvent) {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest("[data-stagebar]")) return;
    // The typing field handles its own presses; a press anywhere else finishes it.
    if (target.closest("[data-inline-edit]")) return;
    if (editId) endEdit();
    const handle = target.closest<HTMLElement>("[data-handle]");
    const hit = target.closest<HTMLElement>("[data-hit]");
    const p = toCanvas(e);
    if (handle && sel && !sel.locked) {
      const dir = handle.dataset.handle!;
      drag = { mode: dir === "rot" ? "rot" : "size", dir, id: sel.id, px: p.x, py: p.y, o: { x: sel.x, y: sel.y, w: sel.w, h: sel.h, rot: sel.rot }, moved: false };
    } else if (hit) {
      const layer = page.layers.find((l) => l.id === hit.dataset.hit);
      if (!layer) return;
      if (e.shiftKey) { pick(layer.id, true); e.preventDefault(); return; }
      const twice = lastPress.id === layer.id && e.timeStamp - lastPress.at < 450;
      lastPress = { id: layer.id, at: e.timeStamp };
      if (twice && layer.type === "text") { e.preventDefault(); void startEdit(layer); return; }
      // A press on one of several picked layers drags them all; on any other layer it picks that one.
      const together = picked.length > 1 && picked.some((l) => l.id === layer.id);
      if (!together) pick(layer.id);
      if (layer.locked) return;
      drag = { mode: "move", id: layer.id, px: p.x, py: p.y, o: { x: layer.x, y: layer.y, w: layer.w, h: layer.h, rot: layer.rot }, moved: false,
        group: together ? picked.filter((l) => !l.locked).map((l) => ({ id: l.id, x: l.x, y: l.y })) : undefined };
    } else {
      selId = null;
      extraIds = [];
      drag = { mode: "pan", px: e.clientX, py: e.clientY, o: { x: panX, y: panY, w: 0, h: 0, rot: 0 }, moved: false };
    }
    e.preventDefault();
    stage!.setPointerCapture(e.pointerId);
  }
  function onStageMove(e: PointerEvent) {
    if (!drag) return;
    if (drag.mode === "pan") { panX = drag.o.x + e.clientX - drag.px; panY = drag.o.y + e.clientY - drag.py; return; }
    const l = page.layers.find((x) => x.id === drag!.id);
    if (!l) return;
    const p = toCanvas(e), dx = p.x - drag.px, dy = p.y - drag.py, o = drag.o;
    if (!drag.moved && Math.hypot(dx, dy) * scale < 2) return;
    drag.moved = true;
    const found: typeof guides = [];
    if (drag.mode === "move" && drag.group) {
      // Several layers keep their distances: no snapping, one offset for all.
      for (const start of drag.group) { const one = page.layers.find((x) => x.id === start.id); if (one) { one.x = start.x + dx; one.y = start.y + dy; } }
    } else if (drag.mode === "move") {
      l.x = o.x + dx; l.y = o.y + dy;
      if (!e.altKey) snapMove(l, found);
    } else if (drag.mode === "size") {
      const r = (o.rot * Math.PI) / 180, lx = dx * Math.cos(r) + dy * Math.sin(r), ly = -dx * Math.sin(r) + dy * Math.cos(r);
      const d = drag.dir!;
      let { x, y, w, h } = o;
      if (d.includes("e")) w = o.w + lx;
      if (d.includes("w")) { w = o.w - lx; x = o.x + lx; }
      if (d.includes("s")) h = o.h + ly;
      if (d.includes("n")) { h = o.h - ly; y = o.y + ly; }
      if (e.shiftKey && d.length === 2) {
        const ratio = o.w / o.h;
        if (Math.abs(w / o.w) > Math.abs(h / o.h)) { const nh = w / ratio; if (d.includes("n")) y = o.y + o.h - nh; h = nh; }
        else { const nw = h * ratio; if (d.includes("w")) x = o.x + o.w - nw; w = nw; }
      }
      if (w < 8) { if (d.includes("w")) x -= 8 - w; w = 8; }
      if (h < 2) { if (d.includes("n")) y -= 2 - h; h = 2; }
      Object.assign(l, { x, y, w, h });
      if (!e.altKey && !o.rot) snapSize(l, d, found);
    } else {
      const cx = l.x + l.w / 2, cy = l.y + l.h / 2;
      let a = (Math.atan2(p.y - cy, p.x - cx) * 180) / Math.PI + 90;
      a = ((a % 360) + 360) % 360;
      if (e.shiftKey) a = Math.round(a / 15) * 15;
      else for (const t of [0, 90, 180, 270, 360]) if (Math.abs(a - t) < 4) a = t;
      l.rot = a >= 180 ? a - 360 : a;
    }
    guides = found;
  }
  function onStageUp() {
    if (!drag) return;
    const done = drag;
    drag = null;
    guides = [];
    if (done.mode !== "pan" && done.moved) {
      for (const id of done.group ? done.group.map((start) => start.id) : [done.id]) {
        const l = page.layers.find((x) => x.id === id);
        if (l) { l.x = Math.round(l.x); l.y = Math.round(l.y); l.w = Math.round(l.w); l.h = Math.round(l.h); l.rot = Math.round(l.rot); }
      }
      commit();
    }
  }
  // Where edges stick and how near counts: shared with the canvas in the content editors (layer-canvas.ts).
  const targets = (skip: string) => snapTargets(page.layers, [skip], size);
  const nearest = (values: number[], list: number[]) => nearestSnap(values, list, 7 / scale);
  function snapMove(l: Layer, found: typeof guides) {
    const { xs, ys } = targets(l.id);
    const bx = nearest([l.x, l.x + l.w / 2, l.x + l.w], xs), by = nearest([l.y, l.y + l.h / 2, l.y + l.h], ys);
    if (bx) { l.x += bx.d; found.push({ axis: "x", v: bx.t }); }
    if (by) { l.y += by.d; found.push({ axis: "y", v: by.t }); }
  }
  function snapSize(l: Layer, d: string, found: typeof guides) {
    const { xs, ys } = targets(l.id);
    let b;
    if (d.includes("e") && (b = nearest([l.x + l.w], xs))) { l.w += b.d; found.push({ axis: "x", v: b.t }); }
    if (d.includes("w") && (b = nearest([l.x], xs))) { l.x += b.d; l.w -= b.d; found.push({ axis: "x", v: b.t }); }
    if (d.includes("s") && (b = nearest([l.y + l.h], ys))) { l.h += b.d; found.push({ axis: "y", v: b.t }); }
    if (d.includes("n") && (b = nearest([l.y], ys))) { l.y += b.d; l.h -= b.d; found.push({ axis: "y", v: b.t }); }
  }
  function onWheel(e: WheelEvent) {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) zoom = Math.min(6, Math.max(.2, zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
    else { panX -= e.deltaX; panY -= e.deltaY; }
  }
  const HANDLES = [["nw", 0, 0], ["n", 50, 0], ["ne", 100, 0], ["e", 100, 50], ["se", 100, 100], ["s", 50, 100], ["sw", 0, 100], ["w", 0, 50]] as const;

  // ------------------------------------------------------------------ actions
  function add(type: LayerType, over: Partial<Layer> = {}) {
    const l = makeLayer(type, over);
    if (type === "backdrop") {
      // A wallpaper: the whole canvas, behind everything.
      Object.assign(l, { x: 0, y: 0, w: size.width, h: size.height });
      page.layers.unshift(l);
      selId = l.id;
      commit();
      return;
    }
    if (l.w > size.width) { l.h = Math.round(l.h * (size.width / l.w)); l.w = size.width; }
    l.x = Math.round((size.width - l.w) / 2);
    l.y = Math.round((size.height - l.h) / 2);
    page.layers.push(l);
    selId = l.id;
    commit();
    // A new free text is ready to be typed over, as in Canva.
    if (type === "text" && !l.bind) void startEdit(l);
  }
  function remove() {
    // Locked layers stay, whatever else is picked.
    const gone = picked.filter((l) => !l.locked).map((l) => l.id);
    if (!gone.length) return;
    page.layers = page.layers.filter((l) => !gone.includes(l.id));
    selId = null;
    extraIds = [];
    commit();
  }
  /** Copies of `sources` on top of the page, moved by `shift`, and picked. */
  function addCopies(sources: Layer[], shift: number, suffix = "") {
    const copies = sources.map((source) => makeLayer(source.type, { ...source, name: `${source.name}${suffix}`, x: source.x + shift, y: source.y + shift, locked: false }));
    if (!copies.length) return;
    page.layers.push(...copies);
    selId = copies[copies.length - 1].id;
    extraIds = copies.slice(0, -1).map((l) => l.id);
    commit();
  }
  function duplicate() {
    if (!sel) return;
    if (picked.length > 1) { addCopies($state.snapshot(picked) as Layer[], 30, " (salinan)"); return; }
    const copy = makeLayer(sel.type, { ...$state.snapshot(sel), name: `${sel.name} (salinan)`, x: sel.x + 30, y: sel.y + 30, locked: false });
    page.layers.splice(page.layers.indexOf(sel) + 1, 0, copy);
    selId = copy.id;
    commit();
  }

  // ---- Salin / Potong / Tempel: kept in this browser, so it also works between pages and templates.
  const CLIPBOARD_KEY = "ngomten_layer_clipboard";
  let pastes = 0;
  function copy(): boolean {
    if (!picked.length) return false;
    pastes = 0;
    try { localStorage.setItem(CLIPBOARD_KEY, JSON.stringify({ layers: $state.snapshot(picked) })); } catch { return false; }
    return true;
  }
  function cut() { if (copy()) remove(); }
  function paste() {
    let stored: unknown;
    try { stored = JSON.parse(localStorage.getItem(CLIPBOARD_KEY) || "null"); } catch { stored = null; }
    // The same checks a saved template gets: what is not a layer of this builder is left out.
    const checked = normalizeLayerDoc({ version: 1, format: doc.format, background: "#000000", layers: Array.isArray((stored as any)?.layers) ? (stored as any).layers.slice(0, 40) : [] });
    if (!("doc" in checked) || !checked.doc.layers.length) return;
    pastes += 1;
    // On the page they came from the copies step aside; elsewhere they land where they were.
    const here = checked.doc.layers.some((l) => page.layers.some((other) => other.id === l.id || (other.x === l.x && other.y === l.y && other.type === l.type)));
    addCopies(checked.doc.layers, here ? 30 * pastes : 0);
  }

  /** Bounds of the picked layers (canvas px). */
  const pickedBox = () => {
    const x0 = Math.min(...picked.map((l) => l.x)), y0 = Math.min(...picked.map((l) => l.y));
    return { x0, y0, x1: Math.max(...picked.map((l) => l.x + l.w)), y1: Math.max(...picked.map((l) => l.y + l.h)) };
  };
  /** Sebar: equal gaps between three or more picked layers, the outer two staying where they are. */
  function distribute(axis: "x" | "y") {
    const free = picked.filter((l) => !l.locked);
    if (free.length < 3) return;
    const [pos, len] = axis === "x" ? (["x", "w"] as const) : (["y", "h"] as const);
    const sorted = [...free].sort((a, b) => a[pos] - b[pos]);
    const first = sorted[0], last = sorted[sorted.length - 1];
    const gap = (last[pos] + last[len] - first[pos] - sorted.reduce((sum, l) => sum + l[len], 0)) / (sorted.length - 1);
    let at = first[pos];
    for (const l of sorted) { l[pos] = Math.round(at); at += l[len] + gap; }
    commit();
  }
  function reorder(dir: "up" | "down" | "front" | "back") {
    if (!sel) return;
    const i = page.layers.findIndex((l) => l.id === selId);
    const [l] = page.layers.splice(i, 1);
    const j = dir === "front" ? page.layers.length : dir === "back" ? 0 : Math.max(0, Math.min(page.layers.length, i + (dir === "up" ? 1 : -1)));
    page.layers.splice(j, 0, l);
    commit();
  }
  function alignTo(where: string) {
    if (picked.length > 1) {
      // Several layers line up with each other (their common edge or centre), as in Figma and Canva.
      const box = pickedBox();
      for (const l of picked) {
        if (l.locked) continue;
        if (where === "left") l.x = box.x0;
        if (where === "hcenter") l.x = Math.round((box.x0 + box.x1 - l.w) / 2);
        if (where === "right") l.x = box.x1 - l.w;
        if (where === "top") l.y = box.y0;
        if (where === "vcenter") l.y = Math.round((box.y0 + box.y1 - l.h) / 2);
        if (where === "bottom") l.y = box.y1 - l.h;
      }
      commit();
      return;
    }
    if (!sel || sel.locked) return;
    if (where === "left") sel.x = 0;
    if (where === "hcenter") sel.x = Math.round((size.width - sel.w) / 2);
    if (where === "right") sel.x = size.width - sel.w;
    if (where === "top") sel.y = 0;
    if (where === "vcenter") sel.y = Math.round((size.height - sel.h) / 2);
    if (where === "bottom") sel.y = size.height - sel.h;
    commit();
  }
  function setFormat(format: LayerFormat) {
    if (format === doc.format) return;
    // What spans the canvas stretches with it; the rest keeps its place against the nearest edge (resizeLayerDoc).
    doc = resizeLayerDoc($state.snapshot(doc) as LayerDoc, format);
    panX = panY = 0;
    commit();
  }
  // ---- pages (carousel designs): the first page plus up to MAX_LAYER_PAGES - 1 more
  const newId = (prefix: string) => `${prefix}${Math.random().toString(36).slice(2, 8)}`;
  function showPage(id: string) { pageId = id; selId = null; }
  function addPage(copyOf?: { name: string; background: string; layers: Layer[] }) {
    if (pages.length >= MAX_LAYER_PAGES) return;
    const source = copyOf ? $state.snapshot(copyOf) as typeof copyOf : null;
    const next = {
      id: newId("p"),
      name: source ? `${source.name} (salinan)` : `Halaman ${pages.length + 1}`,
      background: source?.background ?? page.background,
      layers: source ? source.layers.map((l) => ({ ...l, id: newId("l") })) : [],
    };
    doc.pages = [...(doc.pages || []), next];
    showPage(next.id);
    commit();
  }
  function deletePage() {
    if (!pageId) return;
    doc.pages = (doc.pages || []).filter((p) => p.id !== pageId);
    if (!doc.pages.length) delete doc.pages;
    showPage("");
    commit();
  }
  function renamePage(name: string) {
    if (pageId) { const target = doc.pages?.find((p) => p.id === pageId); if (target) target.name = name; }
    else doc.name = name;
    commitSoon();
  }

  // ---- Gambar tetap: a picture of the design's own (a sticker, an ornament), from an upload or Pustaka
  let pictureOpen = $state(false);
  /** The picker adds a new picture, or swaps the file of the picked one. */
  let pictureFor: "add" | "swap" = $state("add");
  function openPicture(mode: "add" | "swap") { pictureFor = mode; pictureOpen = true; }
  function placePicture(image: SizedDesignImage) {
    if (pictureFor === "swap" && sel?.type === "picture") { sel.src = image.src; commit(); return; }
    // Its own proportions, 600 px on the long side at most; the handles take it from there.
    const k = Math.min(1, 600 / Math.max(image.width, image.height, 1));
    add("picture", { src: image.src, name: designNameFromFile(image.name).slice(0, 60), w: Math.max(1, Math.round(image.width * k)), h: Math.max(1, Math.round(image.height * k)) });
  }
  const takeUpload = async (file: File) => placePicture(await sized(await uploadDesignImage(file)));
  const takeLibrary = async (image: { id: string }) => placePicture(await sized(await designImageFromLibrary(image.id)));
  /** The picked picture fills the canvas behind everything, locked: the page's wallpaper. */
  function asBackground() {
    if (!sel || sel.type !== "picture") return;
    Object.assign(sel, { x: 0, y: 0, w: size.width, h: size.height, rot: 0, fit: "cover", shape: "", radius: 0, shadow: 0, locked: true });
    const [l] = page.layers.splice(page.layers.findIndex((other) => other.id === selId), 1);
    page.layers.unshift(l);
    commit();
  }

  // ---- Impor desain: finished pictures (an export from Canva or Figma) become the pages' locked backgrounds
  let importInput: HTMLInputElement | undefined = $state();
  let importing = $state(false);
  async function importDesign(files: File[]) {
    if (!files.length || importing) return;
    importing = true;
    try {
      const images = await uploadDesignImages(files.slice(0, MAX_LAYER_PAGES));
      doc = layerDocFromImages(images);
      pageId = "";
      selId = null;
      extraIds = [];
      panX = panY = 0; zoom = 1;
      commit();
      if (!name.trim() || name === "Template baru") name = designNameFromFile(files[0].name);
      leftTab = "add";
      toast.success(files.length > MAX_LAYER_PAGES ? `${MAX_LAYER_PAGES} file pertama masuk sebagai halaman. Tambahkan Judul, Foto, atau Logo di atasnya.` : "Desain masuk sebagai latar terkunci. Tambahkan Judul, Foto, atau Logo di atasnya.");
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : "Desain belum bisa diimpor. Coba lagi.");
    } finally {
      importing = false;
    }
  }

  let presetConfirm: string | null = $state(null);
  function loadPreset(presetName: string) {
    const preset = LAYER_PRESETS.find((p) => p.name === presetName);
    if (!preset) return;
    if (doc.layers.length && presetConfirm !== presetName) { presetConfirm = presetName; return; }
    presetConfirm = null;
    doc = preset.make();
    pageId = "";
    selId = doc.layers.find((l) => l.bind === "title")?.id ?? null;
    panX = panY = 0; zoom = 1;
    commit();
  }
  /** Property edits: live on the canvas, one undo step per pause. */
  function set<K extends keyof Layer>(key: K, value: Layer[K]) {
    if (!sel) return;
    sel[key] = value;
    commitSoon();
  }
  const numberValue = (event: Event) => Number((event.currentTarget as HTMLInputElement).value);

  // ------------------------------------------------------------------ save
  let saving = $state(false);
  let message = $state("");
  let messageTone: "ok" | "error" = $state("ok");
  async function save() {
    commit();
    if (!name.trim()) { messageTone = "error"; message = "Beri nama template dulu."; return; }
    saving = true;
    message = "";
    const error = await onSave($state.snapshot(doc) as LayerDoc, name.trim());
    saving = false;
    messageTone = error ? "error" : "ok";
    message = error || "Tersimpan di bank template.";
    if (!error) { savedSnap = hist[hi]; syncHistory(); }
  }

  // ------------------------------------------------------------------ keyboard
  function onKey(e: KeyboardEvent) {
    const target = e.target as HTMLElement;
    const typing = target.closest("input, textarea, select, [contenteditable]");
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    // The picture picker is a dialog over the builder: its keys are its own.
    if (pictureOpen) return;
    if (mod && key === "s") { e.preventDefault(); void save(); return; }
    if (typing) return;
    if (mod && key === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (mod && key === "y") { e.preventDefault(); redo(); return; }
    if (mod && key === "d") { e.preventDefault(); duplicate(); return; }
    if (mod && key === "c") { if (copy()) e.preventDefault(); return; }
    if (mod && key === "x") { if (picked.length) { e.preventDefault(); cut(); } return; }
    if (mod && key === "v") { e.preventDefault(); paste(); return; }
    if (mod && key === "a") { e.preventDefault(); const all = page.layers.filter((l) => !l.hidden && !l.locked); selId = all[all.length - 1]?.id ?? null; extraIds = all.slice(0, -1).map((l) => l.id); return; }
    if (e.key === "Escape") { selId = null; extraIds = []; return; }
    if (!sel) return;
    if (e.key === "Enter" && sel.type === "text" && picked.length === 1 && !target.closest("button, a, summary, [role='tab']")) { e.preventDefault(); void startEdit(sel); return; }
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); remove(); return; }
    if (e.key === "]") { reorder(mod ? "front" : "up"); return; }
    if (e.key === "[") { reorder(mod ? "back" : "down"); return; }
    const step = e.shiftKey ? 10 : 1;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[e.key]) {
      const free = picked.filter((l) => !l.locked);
      if (!free.length) return;
      e.preventDefault();
      for (const l of free) { l.x += moves[e.key][0]; l.y += moves[e.key][1]; }
      commitSoon();
    }
  }
  function onBeforeUnload(e: BeforeUnloadEvent) { if (dirty) e.preventDefault(); }

  // ------------------------------------------------------------------ panels
  let leftTab: "add" | "layers" | "data" = $state("add");
  const FONT_CHOICES = LAYER_FONT_OPTIONS.map((f) => ({ id: f.id, label: f.label }));
  const WEIGHTS = [[400, "Regular"], [500, "Medium"], [600, "Semibold"], [700, "Bold"], [800, "Extra bold"], [900, "Black"]] as const;
  /** `cut`: the tile shows that shape instead of an icon. */
  /** `pick`: the tile opens the picture picker first (Gambar tetap needs a file). */
  const TOOLS: Array<{ group: string; items: Array<{ label: string; icon: string; type: LayerType; over?: Partial<Layer>; cut?: string; pick?: boolean }> }> = [
    { group: "Bentuk", items: [
      { label: "Kotak", icon: "card", type: "rect" },
      { label: "Lingkaran", icon: "safe-zone", type: "ellipse", over: { fill: "#FFFFFF" } },
      { label: "Garis", icon: "minus", type: "line" },
      { label: "Segitiga", icon: "card", type: "rect", cut: LAYER_CUTS.triangle, over: { name: "Segitiga", shape: "triangle", w: 320, h: 300, radius: 0 } },
      { label: "Bintang", icon: "card", type: "rect", cut: LAYER_CUTS.star, over: { name: "Bintang", shape: "star", w: 320, h: 320, radius: 0 } },
      { label: "Panah", icon: "card", type: "rect", cut: LAYER_CUTS.arrow, over: { name: "Panah", shape: "arrow", w: 360, h: 220, radius: 0, fill: "#111111" } },
      { label: "Kaca", icon: "sparkles", type: "glass" },
      // The scrim under a title: dark at the bottom, gone toward the top.
      { label: "Gradasi", icon: "card", type: "rect", cut: "inset(0)", over: { name: "Gradasi gelap", w: 1080, h: 640, radius: 0, fill: "#000000", fill2: "transparent", grad: "linear", gradAngle: 0 } },
    ] },
    { group: "Teks", items: [
      { label: "Judul", icon: "pen", type: "text", over: { bind: "title", w: 940, h: 260, autoFit: true } },
      { label: "Teks bebas", icon: "type", type: "text", over: { w: 700, h: 120, size: 48 } },
      { label: "Kategori", icon: "tag", type: "badge" },
      { label: "Sumber", icon: "link", type: "text", over: { bind: "source", w: 600, h: 44, size: 20 } },
      { label: "Ringkasan", icon: "type", type: "text", over: { bind: "subtitle", w: 900, h: 140, size: 28, weight: 400, autoFit: true } },
    ] },
    { group: "Media & brand", items: [
      { label: "Foto", icon: "image", type: "image", over: { w: 700, h: 700 } },
      { label: "Foto bulat", icon: "safe-zone", type: "image", over: { name: "Foto bulat", w: 520, h: 520, radius: 999 } },
      { label: "Video", icon: "film", type: "video", over: { w: 1080, h: 1080 } },
      { label: "Latar buram", icon: "image", type: "backdrop" },
      { label: "Gambar tetap", icon: "sticker", type: "picture", pick: true },
      { label: "Logo", icon: "stamp", type: "logo" },
      { label: "Footer", icon: "panel-bottom", type: "footer" },
    ] },
  ];
  /** The icon set, a first row until "Semua ikon" is opened. */
  const ICON_CHOICES = Object.entries(LAYER_ICONS).map(([id, icon]) => ({ id, label: icon.label, svg: layerIconSvg(id, "currentColor", "none", 2) }));
  let allIcons = $state(false);
  const ICON_WEIGHTS = [[300, "Tipis"], [400, "Sedang"], [600, "Tebal"]] as const;
  /** The cuts a photo can take (Bingkai): the clip paths, not the speech bubbles. */
  const FRAME_CHOICES = Object.keys(LAYER_CUTS).map((id) => [id, LAYER_SHAPES[id as keyof typeof LAYER_SHAPES]] as const);
  const layersTopFirst = $derived([...page.layers].reverse());
  const shownSize = $derived(sel ? fit.sizes[sel.id] : undefined);
  const overflowing = $derived(sel ? fit.over.includes(sel.id) : false);
</script>

<svelte:window onmessage={onMessage} onkeydown={onKey} onbeforeunload={onBeforeUnload} />
<!-- eslint-disable-next-line svelte/no-at-html-tags -- @font-face rules of the engine's own document -->
<svelte:head>{@html `<style id="builder-faces">${pageFaces}</style>`}</svelte:head>

<div class="builder">
  <p class="builder-mobile-warn" role="note"><Icon name="monitor" size={16} />Template builder belum dioptimalkan untuk tampilan mobile. Buka di desktop untuk hasil terbaik.</p>
  <header class="builder-top">
    <div class="builder-title">
      <BackLink href={backHref} label={backLabel} class="text-xs" />
      {#if ownCopy}
        <!-- One content's own design: its name and canvas stay as they are. -->
        <h1 class="builder-own" data-testid="own-design-title"><strong>Desain konten ini</strong><span>{name} · {doc.format}. Template dan konten lain tidak ikut berubah.</span></h1>
      {:else}
        <h1 class="sr-only">Template builder</h1>
        <input class="builder-name" aria-label="Nama template" maxlength="80" bind:value={name} placeholder="Nama template" />
      {/if}
    </div>
    {#if !ownCopy}
      <div class="seg" role="group" aria-label="Ukuran kanvas">
        {#each Object.entries(LAYER_FORMATS) as [key, f] (key)}
          <button type="button" aria-pressed={doc.format === key} title={`${f.width} × ${f.height}`} onclick={() => setFormat(key as LayerFormat)}>{key}</button>
        {/each}
      </div>
    {/if}
    <div class="builder-top__actions">
      {#if message}<span class={cn("text-xs font-medium", messageTone === "error" ? "text-destructive" : "text-muted-foreground")} role="status">{message}</span>{:else if dirty}<span class="text-muted-foreground text-xs">Belum disimpan</span>{/if}
      <button type="button" class={buttonVariants({ variant: "outline", size: "icon" })} aria-label="Urungkan" title="Urungkan (Ctrl+Z)" disabled={!canUndo} onclick={undo}>↶</button>
      <button type="button" class={buttonVariants({ variant: "outline", size: "icon" })} aria-label="Ulangi" title="Ulangi (Ctrl+Shift+Z)" disabled={!canRedo} onclick={redo}>↷</button>
      <button type="button" class={buttonVariants({})} disabled={saving} onclick={save}>{#if saving}<span class={ui.spinnerSm}></span>{/if}Simpan</button>
    </div>
  </header>

  <div class="builder-main">
    <aside class="builder-side" aria-label="Elemen dan layer">
      <div class="builder-tabs" role="tablist">
        <button role="tab" aria-selected={leftTab === "add"} onclick={() => (leftTab = "add")}>Elemen</button>
        <button role="tab" aria-selected={leftTab === "layers"} onclick={() => (leftTab = "layers")}>Layer <span class="text-muted-foreground">{page.layers.length}</span></button>
        <button role="tab" aria-selected={leftTab === "data"} onclick={() => (leftTab = "data")}>Data contoh</button>
      </div>
      <div class="builder-side__body">
        {#if leftTab === "add"}
          {#each TOOLS as group (group.group)}
            <section class="grid gap-2">
              <h3 class="builder-label">{group.group}</h3>
              <div class="tools">
                {#each group.items as item (item.label)}
                  <button type="button" class="tool" onclick={() => (item.pick ? openPicture("add") : add(item.type, item.over))}>{#if item.cut}<span class="tool__cut" class:tool__cut--fade={item.over?.grad} style:clip-path={item.cut} aria-hidden="true"></span>{:else}<Icon name={item.icon} size={20} />{/if}{item.label}</button>
                {/each}
              </div>
            </section>
            {#if group.group === "Bentuk"}
              <section class="grid gap-2">
                <h3 class="builder-label">Ikon</h3>
                <div class="glyphs" data-testid="icon-tools">
                  {#each allIcons ? ICON_CHOICES : ICON_CHOICES.slice(0, 12) as icon (icon.id)}
                    <!-- eslint-disable-next-line svelte/no-at-html-tags -- the engine's own icon set -->
                    <button type="button" class="glyph" title={icon.label} aria-label={`Tambah ikon ${icon.label}`} onclick={() => add("icon", { icon: icon.id, name: icon.label })}>{@html icon.svg}</button>
                  {/each}
                </div>
                <button type="button" class={buttonVariants({ variant: "ghost", size: "sm", class: "justify-self-start" })} aria-expanded={allIcons} onclick={() => (allIcons = !allIcons)}>{allIcons ? "Lebih sedikit" : `Semua ikon (${ICON_CHOICES.length})`}</button>
              </section>
            {/if}
          {/each}
          {#if !ownCopy}
          <section class="grid gap-2">
            <h3 class="builder-label">Mulai dari</h3>
            <button type="button" class="preset" data-testid="import-design" disabled={importing} onclick={() => importInput?.click()}>
              <strong>{#if importing}<span class={ui.spinnerSm}></span>Mengimpor…{:else}Desain dari Canva / Figma{/if}</strong>
              <small>Pilih file PNG atau JPG hasil ekspor. Tiap file jadi satu halaman dengan latar terkunci, menggantikan desain ini.</small>
            </button>
            <input bind:this={importInput} type="file" class="sr-only" tabindex="-1" aria-hidden="true" multiple accept={DESIGN_IMAGE_ACCEPT}
              onchange={(e) => { const files = Array.from(e.currentTarget.files || []); e.currentTarget.value = ""; void importDesign(files); }} />
            {#each LAYER_PRESETS as preset (preset.name)}
              <button type="button" class="preset" onclick={() => loadPreset(preset.name)}>
                <strong>{preset.name}</strong>
                <small>{presetConfirm === preset.name ? "Klik lagi untuk mengganti seluruh desain" : preset.note}</small>
              </button>
            {/each}
          </section>
          {/if}
        {:else if leftTab === "layers"}
          <p class={ui.hint}>Paling atas = paling depan. Klik untuk memilih.</p>
          <ul class="layers">
            {#each layersTopFirst as l (l.id)}
              <li>
                <div class="layer" class:is-hidden={l.hidden} class:is-picked={extraIds.includes(l.id)} aria-current={l.id === selId ? "true" : undefined}>
                  <button type="button" class="layer__pick" onclick={(e) => pick(l.id, e.shiftKey)}>
                    <span class="layer__name">{l.name}</span>
                    <small>{l.type === "text" && l.bind ? `Terikat: ${TEXT_BINDINGS[l.bind].toLowerCase()}` : l.type === "image" ? MEDIA_BINDINGS[l.media] : LAYER_NAMES[l.type]}</small>
                  </button>
                  <button type="button" class="mini" aria-pressed={!l.hidden} aria-label={l.hidden ? `Tampilkan ${l.name}` : `Sembunyikan ${l.name}`} onclick={() => { l.hidden = !l.hidden; commit(); }}><Icon name={l.hidden ? "eye-off" : "eye"} size={15} /></button>
                  <button type="button" class="mini" aria-pressed={l.locked} aria-label={l.locked ? `Buka kunci ${l.name}` : `Kunci ${l.name}`} onclick={() => { l.locked = !l.locked; commit(); }}><Icon name="lock" size={15} /></button>
                </div>
              </li>
            {:else}
              <li class={ui.hint}>Belum ada layer. Tambah dari tab Elemen.</li>
            {/each}
          </ul>
        {:else}
          <p class={ui.hint}>Layer yang terikat diisi dari konten saat template dipakai. Ubah data ini untuk menguji judul panjang atau tanpa foto. Data contoh tidak ikut tersimpan.</p>
          <label class="field">Judul<textarea class={ui.textarea} rows="4" bind:value={sample.title}></textarea></label>
          <div class="flex flex-wrap gap-2">
            <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} onclick={() => (sample.title = LONG_TITLE)}>Coba judul panjang</button>
            <button type="button" class={buttonVariants({ variant: "ghost", size: "sm" })} onclick={() => (sample.title = SHORT_TITLE)}>Judul pendek</button>
          </div>
          <label class="field">Ringkasan<textarea class={ui.textarea} rows="2" bind:value={sample.subtitle}></textarea></label>
          <label class="field">Kategori (pisahkan dengan koma)<input class={ui.input} bind:value={sample.badge} /></label>
          <label class="field">Sumber / kredit<input class={ui.input} bind:value={sample.source} /></label>
          <div class="grid gap-2">
            <span class="builder-label">Foto contoh</span>
            <div class="flex gap-2">
              {#each photos as src, i (i)}
                <button type="button" class="swatch" aria-pressed={sample.photo === i} aria-label={`Foto contoh ${i + 1}`} style:background-image={`url(${src})`} onclick={() => (sample.photo = i)}></button>
              {/each}
              <button type="button" class="swatch" aria-pressed={sample.photo === -1} onclick={() => (sample.photo = -1)}>Tanpa</button>
            </div>
          </div>
        {/if}
      </div>
    </aside>

    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <section class="stage" aria-label="Kanvas" bind:this={stage} onpointerdown={onStageDown} onpointermove={onStageMove} onpointerup={onStageUp} onpointercancel={onStageUp} onwheel={onWheel}>
      <div class="board" style:left={`${boardLeft}px`} style:top={`${boardTop}px`} style:width={`${size.width * scale}px`} style:height={`${size.height * scale}px`}>
        <iframe bind:this={frame} title="Kanvas template" sandbox="allow-scripts" {srcdoc} use:liveDocument={{ html: previewHtml }} tabindex="-1"></iframe>
        {#if showGrid}<div class="grid-lay" style:background-size={`${90 * scale}px ${90 * scale}px`}></div>{/if}
        {#if showSafe}
          <div class="safe" aria-hidden="true">
            <div style:inset={`0 0 auto 0`} style:height={`${Math.round(size.height * .1) * scale}px`}></div>
            <div style:inset={`auto 0 0 0`} style:height={`${Math.round(size.height * .14) * scale}px`}></div>
          </div>
        {/if}
        {#each page.layers as l (l.id)}
          {#if !l.hidden}
            <div class="hit" class:is-over={fit.over.includes(l.id)} data-hit={l.id} style:left={`${l.x * scale}px`} style:top={`${l.y * scale}px`} style:width={`${l.w * scale}px`} style:height={`${l.h * scale}px`} style:transform={`rotate(${l.rot}deg)`}></div>
          {/if}
        {/each}
        {#each picked as l (l.id)}
          {#if l.id !== selId && !l.hidden}<div class="sel sel--also" class:is-locked={l.locked} style:left={`${l.x * scale}px`} style:top={`${l.y * scale}px`} style:width={`${l.w * scale}px`} style:height={`${l.h * scale}px`} style:transform={`rotate(${l.rot}deg)`}></div>{/if}
        {/each}
        {#if sel && !sel.hidden}
          <div class="sel" class:is-locked={sel.locked} style:left={`${sel.x * scale}px`} style:top={`${sel.y * scale}px`} style:width={`${sel.w * scale}px`} style:height={`${sel.h * scale}px`} style:transform={`rotate(${sel.rot}deg)`}>
            {#if !sel.locked && picked.length === 1}
              {#each HANDLES as [dir, hx, hy] (dir)}
                {#if !(sel.type === "line" && (dir === "n" || dir === "s"))}
                  <div class="h" data-handle={dir} data-dir={dir} style:left={`${hx}%`} style:top={`${hy}%`}></div>
                {/if}
              {/each}
              <div class="h h--rot" data-handle="rot" title="Putar"></div>
            {/if}
            {#if drag && drag.mode !== "pan"}<span class="sel__size">{drag.mode === "rot" ? `${Math.round(sel.rot)}°` : `${Math.round(sel.w)} × ${Math.round(sel.h)}`}</span>{/if}
          </div>
        {/if}
        {#if editing}
          <!-- Typing in place: the layer's own box, font and size; the frame under it draws everything but these letters. -->
          <div class="edit" data-inline-edit style:left={`${editing.x * scale}px`} style:top={`${editing.y * scale}px`} style:width={`${editing.w * scale}px`} style:height={`${editing.h * scale}px`} style:transform={`rotate(${editing.rot}deg)`} style:padding={`${editing.pad * scale}px`} style:justify-content={editing.valign === "center" ? "center" : editing.valign === "bottom" ? "flex-end" : "flex-start"}>
            <textarea bind:this={editField} rows="1" spellcheck="false" aria-label={`Teks ${editing.name}`} maxlength={editSource === "layer" ? 500 : undefined} value={editText}
              oninput={(e) => typeEdit(e.currentTarget.value)} onkeydown={onEditKey} onblur={endEdit}
              style:font-family={fontStackIn(LAYER_FONT_OPTIONS, editing.font)} style:font-size={`${editSize * scale}px`} style:font-weight={editing.weight} style:color={editing.color} style:text-align={editing.align}
              style:line-height={editing.lh} style:letter-spacing={`${editing.ls * scale}px`} style:text-transform={editing.upper ? "uppercase" : "none"}></textarea>
            {#if editSource === "sample"}<span class="edit__note">Data contoh · tidak ikut tersimpan</span>{/if}
          </div>
        {/if}
        {#each guides as g, i (i)}
          <div class={g.axis === "x" ? "guide guide--v" : "guide guide--h"} style:left={g.axis === "x" ? `${g.v * scale}px` : undefined} style:top={g.axis === "y" ? `${g.v * scale}px` : undefined}></div>
        {/each}
      </div>
      <div class="pagebar" data-stagebar role="tablist" aria-label="Halaman template">
        {#each pages as p, i (p.id)}
          <button type="button" role="tab" aria-selected={p.id === pageId} onclick={() => showPage(p.id)} title={p.name}><span class="pagebar__n">{i + 1}</span><span class="pagebar__name">{p.name}</span></button>
        {/each}
        {#if pages.length < MAX_LAYER_PAGES}<button type="button" class="pagebar__add" onclick={() => addPage()} title="Halaman baru untuk carousel"><Icon name="plus" size={14} />Halaman</button>{/if}
      </div>
      <div class="stagebar" data-stagebar>
        <button type="button" class={buttonVariants({ variant: "ghost", size: "icon-sm" })} aria-label="Perkecil" onclick={() => (zoom = Math.max(.2, zoom / 1.25))}><Icon name="minus" size={14} /></button>
        <output class="w-12 text-center text-xs font-semibold tabular-nums">{Math.round(scale * 100)}%</output>
        <button type="button" class={buttonVariants({ variant: "ghost", size: "icon-sm" })} aria-label="Perbesar" onclick={() => (zoom = Math.min(6, zoom * 1.25))}><Icon name="plus" size={14} /></button>
        <button type="button" class={buttonVariants({ variant: "ghost", size: "sm" })} onclick={() => { zoom = 1; panX = panY = 0; }}>Pas</button>
        <span class="stagebar__sep"></span>
        <button type="button" class={buttonVariants({ variant: "ghost", size: "sm" })} aria-pressed={showSafe} onclick={() => (showSafe = !showSafe)}>Area aman</button>
        <button type="button" class={buttonVariants({ variant: "ghost", size: "sm" })} aria-pressed={showGrid} onclick={() => (showGrid = !showGrid)}>Grid</button>
      </div>
    </section>

    <aside class="builder-side builder-side--right" aria-label="Properti">
      <div class="builder-tabs"><span class="builder-tabs__title">{sel ? LAYER_NAMES[sel.type] : "Kanvas"}</span></div>
      <div class="builder-side__body">
        {#if !sel}
          <p class={ui.hint}>{LAYER_FORMATS[doc.format].label} · {size.width} × {size.height} px · {pages.length} halaman · {page.layers.length} layer di halaman ini</p>
          <label class="field">Nama halaman<input class={ui.input} maxlength="60" value={pages.find((p) => p.id === pageId)?.name ?? ""} oninput={(e) => renamePage(e.currentTarget.value)} /></label>
          <div class="flex flex-wrap gap-1.5">
            <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} disabled={pages.length >= MAX_LAYER_PAGES} onclick={() => addPage(page.layers ? { name: pages.find((p) => p.id === pageId)?.name ?? "Halaman", background: page.background, layers: page.layers } : undefined)}>Duplikat halaman</button>
            {#if pageId}<button type="button" class={buttonVariants({ variant: "outline", size: "sm", class: "hover:text-destructive" })} onclick={deletePage}>Hapus halaman</button>{/if}
          </div>
          <p class={ui.hint}>{pages.length > 1 ? "Template ini bisa dipakai untuk gambar tunggal (halaman pertama) dan carousel (setiap slide memilih desain halamannya)." : "Tambah halaman di atas kanvas untuk membuat template carousel."}{doc.format === "9:16" ? " Ukuran 9:16 juga bisa dipakai untuk Reels: tambahkan elemen Video untuk menentukan posisi video." : ""}</p>
          <label class="field">Warna latar
            <span class="colorrow"><input type="color" class={ui.color} value={page.background.slice(0, 7)} oninput={(e) => { page.background = e.currentTarget.value; commitSoon(); }} /><input class={ui.input} value={page.background} onchange={(e) => { if (/^#[0-9a-f]{6}$/i.test(e.currentTarget.value)) { page.background = e.currentTarget.value; commit(); } }} /></span>
          </label>
          <div class="note-card">
            <strong>Cara pakai</strong>
            <p>Tambah elemen dari kolom kiri, lalu geser di kanvas. Judul, Kategori, Sumber, Ringkasan, dan Foto terikat ke konten: saat template dipakai, isinya terisi dari konten dan gambarnya.</p>
            <p>Klik dua kali pada teks (atau <kbd>Enter</kbd>) untuk mengetik langsung di kanvas; <kbd>Esc</kbd> selesai. <kbd>Shift</kbd> menjaga rasio · <kbd>Alt</kbd> mematikan snap · <kbd>Ctrl D</kbd> duplikat · <kbd>Ctrl C</kbd> / <kbd>X</kbd> / <kbd>V</kbd> salin, potong, tempel (juga antar halaman dan template) · <kbd>Shift</kbd>+klik pilih beberapa · <kbd>Ctrl A</kbd> pilih semua · <kbd>Delete</kbd> hapus · panah menggeser 1 px (Shift 10 px).</p>
          </div>
        {:else if picked.length > 1}
          <p class="text-sm font-semibold" data-testid="multi-count">{picked.length} elemen dipilih</p>
          <p class={ui.hint}>Geser salah satunya untuk memindahkan semuanya. Shift+klik menambah atau mengeluarkan elemen.</p>
          <div class="flex flex-wrap gap-1.5">
            <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} onclick={duplicate}>Duplikat</button>
            <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} onclick={() => copy()}>Salin</button>
            <button type="button" class={buttonVariants({ variant: "outline", size: "sm", class: "hover:text-destructive" })} onclick={remove}>Hapus</button>
          </div>
          <section class="grid gap-2" aria-label="Ratakan elemen terpilih">
            <span class={ui.hint}>Ratakan satu sama lain</span>
            <div class="grid3">
              {#each [["left", "Kiri"], ["hcenter", "Tengah"], ["right", "Kanan"], ["top", "Atas"], ["vcenter", "Tengah"], ["bottom", "Bawah"]] as [k, label] (k)}
                <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} title={`Ratakan ${label.toLowerCase()} elemen terpilih`} onclick={() => alignTo(k)}>{label}</button>
              {/each}
            </div>
            <span class={ui.hint}>Sebar dengan jarak sama (tiga elemen atau lebih)</span>
            <div class="flex flex-wrap gap-1.5">
              <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} disabled={picked.length < 3} onclick={() => distribute("x")}>Mendatar</button>
              <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} disabled={picked.length < 3} onclick={() => distribute("y")}>Menurun</button>
            </div>
          </section>
        {:else}
          <input class={cn(ui.input, "font-semibold")} aria-label="Nama layer" value={sel.name} oninput={(e) => set("name", e.currentTarget.value)} />
          <div class="flex flex-wrap gap-1.5">
            <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} onclick={duplicate}>Duplikat</button>
            <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} onclick={() => reorder("up")}>Ke depan</button>
            <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} onclick={() => reorder("down")}>Ke belakang</button>
            <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} onclick={() => { sel.locked = !sel.locked; commit(); }}>{sel.locked ? "Buka kunci" : "Kunci"}</button>
            <button type="button" class={buttonVariants({ variant: "outline", size: "sm", class: "hover:text-destructive" })} disabled={sel.locked} onclick={remove}>Hapus</button>
          </div>

          {#if sel.type === "text"}
            <section class="grid gap-3">
              <h3 class="builder-label">Isi</h3>
              <label class="field">Diisi dari
                <select class={ui.select} value={sel.bind} onchange={(e) => { set("bind", e.currentTarget.value as Layer["bind"]); commit(); }}>
                  {#each Object.entries(TEXT_BINDINGS) as [key, label] (key)}<option value={key}>{label}</option>{/each}
                </select>
              </label>
              {#if sel.bind}
                <p class="bindchip"><Icon name="link" size={13} />Terikat ke {TEXT_BINDINGS[sel.bind].toLowerCase()}</p>
              {:else}
                <label class="field">Teks<textarea class={ui.textarea} rows="3" value={sel.text} oninput={(e) => set("text", e.currentTarget.value)}></textarea></label>
              {/if}
              <p class={ui.hint}>Tulis **kata** untuk huruf tebal berwarna penekanan.</p>
            </section>
          {:else if sel.type === "image"}
            <section class="grid gap-3">
              <h3 class="builder-label">Isi</h3>
              <label class="field">Diisi dari
                <select class={ui.select} value={sel.media} onchange={(e) => { set("media", e.currentTarget.value as Layer["media"]); commit(); }}>
                  {#each Object.entries(MEDIA_BINDINGS) as [key, label] (key)}<option value={key}>{label}</option>{/each}
                </select>
              </label>
              <div class="field">Framing
                <div class="seg" role="group" aria-label="Framing">
                  <button type="button" aria-pressed={sel.fit === "cover"} onclick={() => { set("fit", "cover"); commit(); }}>Isi penuh</button>
                  <button type="button" aria-pressed={sel.fit === "contain"} onclick={() => { set("fit", "contain"); commit(); }}>Utuh</button>
                </div>
              </div>
              <label class="field">Bingkai
                <select class={ui.select} value={sel.shape in LAYER_CUTS ? sel.shape : ""} onchange={(e) => { set("shape", e.currentTarget.value as Layer["shape"]); commit(); }}>
                  <option value="">Kotak (atur dengan Sudut)</option>
                  {#each FRAME_CHOICES as [id, label] (id)}<option value={id}>{label}</option>{/each}
                </select>
              </label>
              {#if sel.shape in LAYER_CUTS}<p class={ui.hint}>Foto dipotong mengikuti bentuk ini. Bingkai berbentuk tidak memakai garis tepi dan bayangan.</p>{/if}
              <p class={ui.hint}>Titik fokus foto diatur per konten di editor. Nilai di bawah jadi bawaan.</p>
              <label class="field"><span class="field__row">Fokus horizontal<output>{sel.fx}%</output></span><input type="range" class={ui.range} min="0" max="100" value={sel.fx} oninput={(e) => set("fx", numberValue(e))} /></label>
              <label class="field"><span class="field__row">Fokus vertikal<output>{sel.fy}%</output></span><input type="range" class={ui.range} min="0" max="100" value={sel.fy} oninput={(e) => set("fy", numberValue(e))} /></label>
            </section>
          {:else if sel.type === "video"}
            <section class="grid gap-3">
              <h3 class="builder-label">Isi</h3>
              <p class="bindchip"><Icon name="film" size={13} />Video sumber konten (Reels 9:16)</p>
              <p class={ui.hint}>Saat template dipakai untuk Reels, video ditaruh di kotak ini; layer di atasnya tampil di depan video, layer di bawahnya di belakang. Di gambar, kotak ini menampilkan foto utama.</p>
              <div class="field">Framing
                <div class="seg" role="group" aria-label="Framing">
                  <button type="button" aria-pressed={sel.fit === "cover"} onclick={() => { set("fit", "cover"); commit(); }}>Isi penuh</button>
                  <button type="button" aria-pressed={sel.fit === "contain"} onclick={() => { set("fit", "contain"); commit(); }}>Utuh</button>
                </div>
              </div>
              <label class="field"><span class="field__row">Fokus horizontal<output>{sel.fx}%</output></span><input type="range" class={ui.range} min="0" max="100" value={sel.fx} oninput={(e) => set("fx", numberValue(e))} /></label>
              <label class="field"><span class="field__row">Fokus vertikal<output>{sel.fy}%</output></span><input type="range" class={ui.range} min="0" max="100" value={sel.fy} oninput={(e) => set("fy", numberValue(e))} /></label>
            </section>
          {:else if sel.type === "glass"}
            <section class="grid gap-3">
              <h3 class="builder-label">Kaca</h3>
              <p class={ui.hint}>Memburamkan apa pun di belakangnya: foto, video, dan layer lain. Taruh teks di layer di atasnya.</p>
              <label class="field"><span class="field__row">Buram<output>{sel.blur}px</output></span><input type="range" class={ui.range} min="0" max="100" step="2" value={sel.blur} oninput={(e) => set("blur", numberValue(e))} /></label>
              <label class="field"><span class="field__row">Kepekatan warna<output>{Math.round(sel.tint * 100)}%</output></span><input type="range" class={ui.range} min="0" max="1" step="0.02" value={sel.tint} oninput={(e) => set("tint", numberValue(e))} /></label>
              <div class="field">Jenis kaca
                <div class="seg" role="group" aria-label="Jenis kaca">
                  <button type="button" aria-pressed={sel.fill.toUpperCase().startsWith("#FFFFFF")} onclick={() => { set("fill", "#FFFFFF"); set("tint", .2); commit(); }}>Terang</button>
                  <button type="button" aria-pressed={sel.fill.toUpperCase().startsWith("#101014")} onclick={() => { set("fill", "#101014"); set("tint", .6); commit(); }}>Gelap</button>
                </div>
              </div>
            </section>
          {:else if sel.type === "backdrop"}
            <section class="grid gap-3">
              <h3 class="builder-label">Latar buram</h3>
              <p class="bindchip"><Icon name="image" size={13} />Foto utama; di Reels, video itu sendiri</p>
              <p class={ui.hint}>Menjadi latar yang diburamkan. Di Reels selalu memenuhi kanvas dan berada paling belakang; taruh di bawah layer Video.</p>
              <label class="field"><span class="field__row">Buram<output>{sel.blur}px</output></span><input type="range" class={ui.range} min="0" max="120" step="2" value={sel.blur} oninput={(e) => set("blur", numberValue(e))} /></label>
              <label class="field"><span class="field__row">Gelapkan<output>{Math.round(sel.dim * 100)}%</output></span><input type="range" class={ui.range} min="0" max="0.8" step="0.05" value={sel.dim} oninput={(e) => set("dim", numberValue(e))} /></label>
            </section>
          {:else if sel.type === "picture"}
            <section class="grid gap-3">
              <h3 class="builder-label">Gambar tetap</h3>
              <p class="bindchip"><Icon name="sticker" size={13} />Sama di setiap konten</p>
              {#if sel.src}<img class="picthumb" src={designImageUrl(sel.src)} alt="" />{:else}<p class={ui.hint}>Gambarnya belum dipilih.</p>{/if}
              <div class="flex flex-wrap gap-2">
                <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} onclick={() => openPicture("swap")}><Icon name="refresh" size={14} />Ganti gambar</button>
                <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} onclick={asBackground}><Icon name="maximize" size={14} />Jadikan latar</button>
              </div>
              <p class={ui.hint}>Jadikan latar: memenuhi kanvas, pindah ke paling belakang, lalu dikunci. Buka kuncinya di tab Layer.</p>
              <div class="field">Framing
                <div class="seg" role="group" aria-label="Framing">
                  <button type="button" aria-pressed={sel.fit === "contain"} onclick={() => { set("fit", "contain"); commit(); }}>Utuh</button>
                  <button type="button" aria-pressed={sel.fit === "cover"} onclick={() => { set("fit", "cover"); commit(); }}>Isi penuh</button>
                </div>
              </div>
              <label class="field">Bingkai
                <select class={ui.select} value={sel.shape in LAYER_CUTS ? sel.shape : ""} onchange={(e) => { set("shape", e.currentTarget.value as Layer["shape"]); commit(); }}>
                  <option value="">Tanpa bingkai (atur dengan Sudut)</option>
                  {#each FRAME_CHOICES as [id, label] (id)}<option value={id}>{label}</option>{/each}
                </select>
              </label>
              {#if sel.fit === "cover"}
                <label class="field"><span class="field__row">Fokus horizontal<output>{sel.fx}%</output></span><input type="range" class={ui.range} min="0" max="100" value={sel.fx} oninput={(e) => set("fx", numberValue(e))} /></label>
                <label class="field"><span class="field__row">Fokus vertikal<output>{sel.fy}%</output></span><input type="range" class={ui.range} min="0" max="100" value={sel.fy} oninput={(e) => set("fy", numberValue(e))} /></label>
              {/if}
            </section>
          {:else if sel.type === "icon"}
            <section class="grid gap-3">
              <h3 class="builder-label">Ikon</h3>
              <div class="glyphs" role="group" aria-label="Pilih ikon">
                {#each ICON_CHOICES as icon (icon.id)}
                  <!-- eslint-disable-next-line svelte/no-at-html-tags -- the engine's own icon set -->
                  <button type="button" class="glyph" title={icon.label} aria-label={icon.label} aria-pressed={sel.icon === icon.id} onclick={() => { set("icon", icon.id); commit(); }}>{@html icon.svg}</button>
                {/each}
              </div>
              <label class="field">Warna garis
                <span class="colorrow"><input type="color" class={ui.color} value={sel.color.slice(0, 7)} oninput={(e) => set("color", e.currentTarget.value)} /><input class={ui.input} value={sel.color} onchange={(e) => { if (/^#[0-9a-f]{6}$/i.test(e.currentTarget.value)) set("color", e.currentTarget.value); }} /></span>
              </label>
              <div class="field">Ketebalan garis
                <div class="seg" role="group" aria-label="Ketebalan garis">
                  {#each ICON_WEIGHTS as [w, label] (w)}
                    <button type="button" aria-pressed={sel.weight === w} onclick={() => { set("weight", w); commit(); }}>{label}</button>
                  {/each}
                </div>
              </div>
            </section>
          {:else if sel.type === "badge"}
            <p class="bindchip"><Icon name="link" size={13} />Terikat ke kategori. Setiap kategori yang dipisah koma jadi badge sendiri.</p>
          {:else if sel.type === "logo"}
            <section class="grid gap-3">
              <label class="field">Logo
                <select class={ui.select} value={sel.variant} onchange={(e) => { set("variant", e.currentTarget.value as Layer["variant"]); commit(); }}>
                  <option value="dual">Keduanya</option><option value="mokultur">Logo utama</option><option value="ngobrolin">Logo kedua</option>
                </select>
              </label>
              <p class={ui.hint}>Diambil dari Brand workspace.</p>
            </section>
          {:else if sel.type === "footer"}
            <p class={ui.hint}>Akun sosial atau gambar footer dari Brand workspace.</p>
          {/if}

          {#if sel.type === "text" || sel.type === "badge"}
            <section class="grid gap-3">
              <h3 class="builder-label">Huruf</h3>
              <label class="field">Font
                <select class={ui.select} value={sel.font} onchange={(e) => { set("font", e.currentTarget.value); commit(); }}>
                  {#each FONT_CHOICES as f (f.id)}<option value={f.id}>{f.label}</option>{/each}<WorkspaceFontOptions />
                </select>
              </label>
              <div class="grid2">
                <label class="field">Ukuran (px)<input type="number" class={ui.input} min="6" max="600" value={sel.size} oninput={(e) => set("size", numberValue(e))} /></label>
                <label class="field">Ketebalan
                  <select class={ui.select} value={String(sel.weight)} onchange={(e) => { set("weight", Number(e.currentTarget.value)); commit(); }}>
                    {#each WEIGHTS as [w, label] (w)}<option value={String(w)}>{label}</option>{/each}
                  </select>
                </label>
              </div>
              <label class="field">Warna teks
                <span class="colorrow"><input type="color" class={ui.color} value={sel.color.slice(0, 7)} oninput={(e) => set("color", e.currentTarget.value)} /><input class={ui.input} value={sel.color} onchange={(e) => { if (/^#[0-9a-f]{6}$/i.test(e.currentTarget.value)) set("color", e.currentTarget.value); }} /></span>
              </label>
              {#if sel.type === "text"}
                <label class="field">Warna penekanan
                  <span class="colorrow"><input type="color" class={ui.color} value={sel.emph.slice(0, 7)} oninput={(e) => set("emph", e.currentTarget.value)} /><input class={ui.input} value={sel.emph} onchange={(e) => { if (/^#[0-9a-f]{6}$/i.test(e.currentTarget.value)) set("emph", e.currentTarget.value); }} /></span>
                </label>
              {/if}
              <div class="field">Perataan
                <div class="seg" role="group" aria-label="Perataan">
                  {#each [["left", "Kiri"], ["center", "Tengah"], ["right", "Kanan"]] as [v, label] (v)}
                    <button type="button" aria-pressed={sel.align === v} onclick={() => { set("align", v as Layer["align"]); commit(); }}>{label}</button>
                  {/each}
                </div>
              </div>
              {#if sel.type === "text"}
                <div class="field">Posisi vertikal
                  <div class="seg" role="group" aria-label="Posisi vertikal">
                    {#each [["top", "Atas"], ["center", "Tengah"], ["bottom", "Bawah"]] as [v, label] (v)}
                      <button type="button" aria-pressed={sel.valign === v} onclick={() => { set("valign", v as Layer["valign"]); commit(); }}>{label}</button>
                    {/each}
                  </div>
                </div>
                <label class="field"><span class="field__row">Jarak baris<output>{sel.lh.toFixed(2)}</output></span><input type="range" class={ui.range} min="0.8" max="2" step="0.02" value={sel.lh} oninput={(e) => set("lh", numberValue(e))} /></label>
                <label class="field"><span class="field__row">Jarak huruf<output>{sel.ls.toFixed(1)} px</output></span><input type="range" class={ui.range} min="-6" max="12" step="0.1" value={sel.ls} oninput={(e) => set("ls", numberValue(e))} /></label>
                <label class="check">Ukuran pas otomatis<input type="checkbox" role="switch" class={ui.switch} checked={sel.autoFit} onchange={(e) => { set("autoFit", e.currentTarget.checked); commit(); }} /></label>
                {#if sel.autoFit && shownSize && shownSize < sel.size}<p class={ui.hint}>Tampil {shownSize}px untuk data contoh ini (maksimal {sel.size}px).</p>{/if}
                {#if overflowing}<p class="warn">{sel.autoFit ? "Teks masih meluber di ukuran terkecil. Perbesar kotaknya." : "Teks meluber dari kotaknya. Perbesar kotak atau nyalakan Ukuran pas otomatis."}</p>{/if}
              {:else}
                <div class="grid2">
                  <label class="field">Jarak badge<input type="number" class={ui.input} min="0" max="200" value={sel.gap} oninput={(e) => set("gap", numberValue(e))} /></label>
                  <label class="field">Padding<input type="number" class={ui.input} min="0" max="200" value={sel.padX} oninput={(e) => set("padX", numberValue(e))} /></label>
                </div>
              {/if}
              <label class="check">Huruf kapital semua<input type="checkbox" role="switch" class={ui.switch} checked={sel.upper} onchange={(e) => { set("upper", e.currentTarget.checked); commit(); }} /></label>
            </section>
          {/if}

          {#if sel.type === "logo" || sel.type === "footer"}
            <div class="field">Perataan
              <div class="seg" role="group" aria-label="Perataan">
                {#each [["left", "Kiri"], ["center", "Tengah"], ["right", "Kanan"]] as [v, label] (v)}
                  <button type="button" aria-pressed={sel.align === v} onclick={() => { set("align", v as Layer["align"]); commit(); }}>{label}</button>
                {/each}
              </div>
            </div>
          {/if}
          {#if sel.type === "footer"}
            <div class="grid2">
              <label class="field">Ukuran teks<input type="number" class={ui.input} min="8" max="80" value={sel.size} oninput={(e) => set("size", numberValue(e))} /></label>
              <label class="field">Warna<input type="color" class={ui.color} value={sel.color.slice(0, 7)} oninput={(e) => set("color", e.currentTarget.value)} /></label>
            </div>
          {/if}

          <section class="grid gap-3">
            <h3 class="builder-label">Tampilan</h3>
            {#if ["rect", "ellipse", "line", "image", "text", "badge", "video", "glass", "backdrop", "icon"].includes(sel.type)}
              <label class="field">{sel.type === "icon" ? "Isi ikon" : sel.type === "glass" ? "Warna kaca" : sel.type === "backdrop" ? "Warna saat kosong" : sel.type === "badge" ? "Warna badge" : sel.type === "text" ? "Latar teks" : sel.type === "image" || sel.type === "video" ? "Warna saat kosong" : "Isi warna"}
                <span class="colorrow">
                  <input type="color" class={ui.color} value={sel.fill === "transparent" ? "#ffffff" : sel.fill.slice(0, 7)} oninput={(e) => set("fill", e.currentTarget.value)} />
                  <input class={ui.input} value={sel.fill} onchange={(e) => { const v = e.currentTarget.value.trim(); if (v === "transparent" || /^#[0-9a-f]{6}$/i.test(v)) set("fill", v); }} />
                </span>
              </label>
              {#if sel.fill !== "transparent" && sel.type !== "glass" && sel.type !== "backdrop"}<button type="button" class={buttonVariants({ variant: "ghost", size: "sm", class: "justify-self-start" })} onclick={() => { set("fill", "transparent"); commit(); }}>Tanpa warna</button>{/if}
            {/if}
            {#if ["rect", "ellipse", "text"].includes(sel.type) && sel.fill !== "transparent"}
              <label class="field">Gradasi
                <select class={ui.select} value={sel.grad} onchange={(e) => { set("grad", e.currentTarget.value as Layer["grad"]); commit(); }}>
                  {#each Object.entries(LAYER_GRADIENTS) as [id, label] (id)}<option value={id}>{label}</option>{/each}
                </select>
              </label>
              {#if sel.grad}
                {#if sel.fill2 !== "transparent"}
                  <label class="field">Warna kedua
                    <span class="colorrow"><input type="color" class={ui.color} value={sel.fill2.slice(0, 7)} oninput={(e) => set("fill2", e.currentTarget.value)} /><input class={ui.input} value={sel.fill2} onchange={(e) => { if (/^#[0-9a-f]{6}$/i.test(e.currentTarget.value)) set("fill2", e.currentTarget.value); }} /></span>
                  </label>
                {/if}
                <label class="check">Memudar ke transparan<input type="checkbox" role="switch" class={ui.switch} checked={sel.fill2 === "transparent"} onchange={(e) => { set("fill2", e.currentTarget.checked ? "transparent" : "#FFFFFF"); commit(); }} /></label>
                {#if sel.grad === "linear"}
                  <label class="field"><span class="field__row">Arah<output>{sel.gradAngle}°</output></span><input type="range" class={ui.range} min="0" max="360" step="15" value={sel.gradAngle} oninput={(e) => set("gradAngle", numberValue(e))} /></label>
                  <p class={ui.hint}>0° dari bawah ke atas, 90° dari kiri ke kanan, 180° dari atas ke bawah.</p>
                {/if}
              {/if}
            {/if}
            {#if ["rect", "image", "text", "badge", "line", "video", "glass", "picture"].includes(sel.type)}
              <label class="field"><span class="field__row">Sudut<output>{sel.radius}px</output></span><input type="range" class={ui.range} min="0" max={sel.type === "image" || sel.type === "video" || sel.type === "picture" ? 999 : 200} value={sel.radius} oninput={(e) => set("radius", numberValue(e))} /></label>
            {/if}
            {#if sel.type === "text"}
              <label class="field"><span class="field__row">Padding<output>{sel.pad}px</output></span><input type="range" class={ui.range} min="0" max="120" step="2" value={sel.pad} oninput={(e) => set("pad", numberValue(e))} /></label>
            {/if}
            {#if sel.type === "rect"}
              <label class="field">Bentuk
                <select class={ui.select} value={sel.shape} onchange={(e) => { set("shape", e.currentTarget.value as Layer["shape"]); commit(); }}>
                  {#each Object.entries(LAYER_SHAPES) as [id, label] (id)}<option value={id}>{label}</option>{/each}
                </select>
              </label>
            {/if}
            {#if sel.type === "rect" || sel.type === "ellipse"}
              <label class="field">Pola
                <select class={ui.select} value={sel.pattern} onchange={(e) => { set("pattern", e.currentTarget.value as Layer["pattern"]); commit(); }}>
                  {#each Object.entries(LAYER_PATTERNS).filter(([id]) => id !== "chroma") as [id, label] (id)}<option value={id}>{label}</option>{/each}
                </select>
              </label>
              <label class="field"><span class="field__row">Bayangan tegas<output>{sel.hard}px</output></span><input type="range" class={ui.range} min="0" max="40" value={sel.hard} oninput={(e) => set("hard", numberValue(e))} /></label>
            {/if}
            {#if sel.type === "text"}
              <label class="field">Stabilo di kata tebal
                <span class="colorrow">
                  <input type="color" class={ui.color} value={sel.mark === "transparent" ? "#ffe02e" : sel.mark.slice(0, 7)} oninput={(e) => set("mark", e.currentTarget.value)} />
                  {#if sel.mark !== "transparent"}<button type="button" class={buttonVariants({ variant: "ghost", size: "sm" })} onclick={() => { set("mark", "transparent"); commit(); }}>Tanpa stabilo</button>{/if}
                </span>
              </label>
              <label class="check">Tepi warna (gaya layar video)<input type="checkbox" role="switch" class={ui.switch} checked={sel.pattern === "chroma"} onchange={(e) => { set("pattern", e.currentTarget.checked ? "chroma" : ""); commit(); }} /></label>
            {/if}
            {#if sel.type === "icon" || sel.type === "picture"}
              <label class="field"><span class="field__row">Bayangan<output>{sel.shadow}px</output></span><input type="range" class={ui.range} min="0" max="80" value={sel.shadow} oninput={(e) => set("shadow", numberValue(e))} /></label>
            {/if}
            {#if sel.type === "glass"}
              <label class="field"><span class="field__row">Bayangan<output>{sel.shadow}px</output></span><input type="range" class={ui.range} min="0" max="120" value={sel.shadow} oninput={(e) => set("shadow", numberValue(e))} /></label>
            {/if}
            {#if ["rect", "ellipse", "image"].includes(sel.type)}
              <div class="grid2">
                <label class="field">Garis tepi<input type="color" class={ui.color} value={sel.stroke.slice(0, 7)} oninput={(e) => set("stroke", e.currentTarget.value)} /></label>
                <label class="field">Tebal tepi<input type="number" class={ui.input} min="0" max="60" value={sel.strokeW} oninput={(e) => set("strokeW", numberValue(e))} /></label>
              </div>
              <label class="field"><span class="field__row">Bayangan<output>{sel.shadow}px</output></span><input type="range" class={ui.range} min="0" max="80" value={sel.shadow} oninput={(e) => set("shadow", numberValue(e))} /></label>
            {/if}
            <label class="field"><span class="field__row">Opasitas<output>{Math.round(sel.opacity * 100)}%</output></span><input type="range" class={ui.range} min="0" max="1" step="0.05" value={sel.opacity} oninput={(e) => set("opacity", numberValue(e))} /></label>
          </section>

          <section class="grid gap-3">
            <h3 class="builder-label">Bagian</h3>
            <label class="field">Nama bagian
              <input class={ui.input} maxlength="24" value={sel.group} placeholder="Contoh: Kartu" list="builder-groups" oninput={(e) => set("group", e.currentTarget.value)} onchange={commit} />
            </label>
            <datalist id="builder-groups">{#each [...new Set(page.layers.map((l) => l.group).filter(Boolean))] as group (group)}<option value={group}></option>{/each}</datalist>
            <p class={ui.hint}>Layer dengan nama bagian yang sama digeser dan diubah ukurannya bersama di editor konten (Tata letak). Kosongkan untuk layer hiasan.</p>
          </section>

          <section class="grid gap-3">
            <h3 class="builder-label">Posisi & ukuran</h3>
            <div class="grid2">
              {#each [["x", "X"], ["y", "Y"], ["w", "Lebar"], ["h", "Tinggi"], ["rot", "Putar (°)"]] as [key, label] (key)}
                <label class="field">{label}<input type="number" class={ui.input} value={Math.round(sel[key as "x"])} oninput={(e) => { const v = numberValue(e); if (Number.isFinite(v)) set(key as "x", key === "w" || key === "h" ? Math.max(1, v) : v); }} /></label>
              {/each}
            </div>
            <div class="grid3">
              {#each [["left", "Kiri"], ["hcenter", "Tengah"], ["right", "Kanan"], ["top", "Atas"], ["vcenter", "Tengah"], ["bottom", "Bawah"]] as [k, label] (k)}
                <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} title={`Ratakan ke ${label.toLowerCase()} kanvas`} onclick={() => alignTo(k)}>{label}</button>
              {/each}
            </div>
          </section>
        {/if}
      </div>
    </aside>
  </div>
</div>

<ImagePicker bind:open={pictureOpen} title={pictureFor === "swap" ? "Ganti gambar" : "Gambar tetap"}
  description="Stiker, ornamen, atau desain lama: gambar ini sama di setiap konten yang memakai desain. Unggahan baru ikut tersimpan di Pustaka."
  images={[]} onPick={() => {}} onUpload={takeUpload} library={{ use: takeLibrary }} libraryOnly accept={DESIGN_IMAGE_ACCEPT} />

<style>
  /* Desktop: the whole window (the layout drops the sidebar on this route). */
  .builder { display: grid; grid-template-rows: auto minmax(0, 1fr); height: 100dvh; min-height: 34rem; background: var(--card); overflow: hidden; }
  .builder-mobile-warn { display: none; }
  .builder-top { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem .75rem; padding: .5rem .75rem; border-bottom: 1px solid var(--border); }
  .builder-title { display: grid; flex: 1 1 12rem; min-width: 0; max-width: 32rem; gap: .125rem; }
  .builder-name { width: 100%; max-width: 22rem; height: 1.875rem; margin-left: -.375rem; padding: 0 .375rem; border: 1px solid transparent; border-radius: .5rem; background: transparent; color: var(--foreground); font-weight: 650; }
  .builder-name:hover, .builder-name:focus { border-color: var(--border); background: var(--muted); outline: none; }
  .builder-own { display: grid; min-width: 0; margin: 0; font-size: 1rem; font-weight: inherit; line-height: 1.25; }
  .builder-own strong { font-size: .9375rem; }
  .builder-own span { overflow: hidden; color: var(--muted-foreground); font-size: .75rem; text-overflow: ellipsis; white-space: nowrap; }
  .builder-top__actions { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; margin-left: auto; }
  .builder-main { display: grid; grid-template-columns: 16rem minmax(0, 1fr) 18.5rem; min-height: 0; }
  .builder-side { display: flex; min-height: 0; flex-direction: column; border-right: 1px solid var(--border); }
  .builder-side--right { border-right: 0; border-left: 1px solid var(--border); }
  .builder-tabs { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; padding: .25rem .5rem 0; border-bottom: 1px solid var(--border); }
  .builder-tabs button, .builder-tabs__title { height: 2.5rem; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--muted-foreground); font-size: .8125rem; font-weight: 600; }
  .builder-tabs__title { display: flex; align-items: center; justify-content: center; border-bottom-color: var(--foreground); color: var(--foreground); }
  .builder-tabs button[aria-selected="true"] { border-bottom-color: var(--foreground); color: var(--foreground); }
  .builder-side__body { display: grid; flex: 1; min-height: 0; align-content: start; gap: 1.1rem; overflow-y: auto; padding: .9rem 1rem 2rem; }
  .builder-label { margin: 0; color: var(--muted-foreground); font-size: .6875rem; font-weight: 700; letter-spacing: .07em; text-transform: uppercase; }
  .tools { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .4rem; }
  .tool { display: grid; justify-items: center; gap: .3rem; padding: .6rem .25rem .5rem; border: 1px solid var(--border); border-radius: .6rem; background: var(--card); color: var(--foreground); font-size: .75rem; font-weight: 600; cursor: pointer; }
  .tool:hover { border-color: var(--foreground); }
  .tool__cut { display: block; width: 20px; height: 20px; background: currentColor; }
  .tool__cut--fade { border-radius: 3px; background: linear-gradient(0deg, currentColor, transparent); }
  .glyphs { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: .3rem; }
  .glyph { display: grid; place-items: center; aspect-ratio: 1; padding: 22%; border: 1px solid var(--border); border-radius: .5rem; background: var(--card); color: var(--foreground); cursor: pointer; }
  .glyph:hover, .glyph[aria-pressed="true"] { border-color: var(--foreground); }
  .glyph[aria-pressed="true"] { background: var(--muted); }
  .preset { display: grid; gap: .1rem; padding: .55rem .7rem; border: 1px solid var(--border); border-radius: .6rem; background: var(--card); color: var(--foreground); text-align: left; cursor: pointer; }
  .preset:hover { border-color: var(--foreground); }
  .preset:disabled { cursor: progress; opacity: .7; }
  .preset strong { display: flex; align-items: center; gap: .4rem; }
  /* The picked picture on a checkerboard, so a see-through sticker shows its outline. */
  .picthumb { width: 100%; max-height: 9rem; object-fit: contain; border: 1px solid var(--border); border-radius: .5rem; background: repeating-conic-gradient(var(--muted) 0 25%, transparent 0 50%) 0 0 / 16px 16px; }
  .preset strong { font-size: .8125rem; }
  .preset small { color: var(--muted-foreground); font-size: .75rem; }
  .layers { display: grid; gap: 2px; margin: 0; padding: 0; list-style: none; }
  .layer { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: 2px; border-radius: .5rem; }
  .layer:hover, .layer[aria-current="true"] { background: var(--muted); }
  .layer[aria-current="true"] { box-shadow: inset 2px 0 0 var(--foreground); }
  .layer.is-picked { background: var(--muted); box-shadow: inset 2px 0 0 color-mix(in oklab, var(--foreground) 45%, transparent); }
  .layer.is-hidden .layer__pick { opacity: .45; }
  .layer__pick { display: grid; min-width: 0; padding: .4rem .5rem; border: 0; background: transparent; color: var(--foreground); text-align: left; cursor: pointer; }
  .layer__name { overflow: hidden; font-size: .8125rem; font-weight: 550; text-overflow: ellipsis; white-space: nowrap; }
  .layer__pick small { color: var(--muted-foreground); font-size: .6875rem; }
  .mini { display: grid; place-items: center; width: 1.9rem; height: 1.9rem; border: 0; border-radius: .4rem; background: transparent; color: var(--muted-foreground); cursor: pointer; }
  .mini:hover { background: var(--card); color: var(--foreground); }
  .mini[aria-pressed="true"] { color: var(--foreground); }
  .field { display: grid; gap: .35rem; min-width: 0; color: var(--muted-foreground); font-size: .75rem; font-weight: 600; }
  .field__row { display: flex; justify-content: space-between; gap: .5rem; }
  .field__row output { color: var(--foreground); font-variant-numeric: tabular-nums; }
  .grid2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .5rem; }
  .grid3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .4rem; }
  .colorrow { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: .4rem; }
  .check { display: flex; min-height: 2rem; align-items: center; justify-content: space-between; gap: .75rem; font-size: .8125rem; font-weight: 500; }
  .seg { display: inline-grid; grid-auto-flow: column; grid-auto-columns: 1fr; padding: 3px; border: 1px solid var(--border); border-radius: .55rem; background: var(--muted); }
  .seg button { height: 1.75rem; padding: 0 .6rem; border: 0; border-radius: .4rem; background: transparent; color: var(--muted-foreground); font-size: .75rem; font-weight: 600; white-space: nowrap; cursor: pointer; }
  .seg button[aria-pressed="true"] { background: var(--card); color: var(--foreground); box-shadow: 0 1px 2px rgb(0 0 0 / .12); }
  .bindchip { display: flex; align-items: center; gap: .4rem; margin: 0; padding: .45rem .6rem; border-radius: .5rem; background: var(--muted); color: var(--foreground); font-size: .75rem; font-weight: 600; }
  .warn { margin: 0; padding: .5rem .6rem; border-radius: .5rem; background: color-mix(in srgb, var(--destructive) 12%, transparent); color: var(--destructive); font-size: .75rem; font-weight: 600; }
  .note-card { display: grid; gap: .5rem; padding: .75rem; border: 1px solid var(--border); border-radius: .75rem; background: var(--muted); font-size: .8125rem; }
  .note-card p { margin: 0; color: var(--muted-foreground); font-size: .75rem; line-height: 1.5; }
  kbd { padding: 0 .3rem; border: 1px solid var(--border); border-radius: .25rem; background: var(--card); font-size: .6875rem; }
  .swatch { width: 3.25rem; height: 3.25rem; padding: 0; border: 2px solid transparent; border-radius: .5rem; background: var(--muted) center / cover; color: var(--muted-foreground); font-size: .6875rem; font-weight: 600; cursor: pointer; }
  .swatch[aria-pressed="true"] { border-color: var(--foreground); }

  .stage { position: relative; min-width: 0; min-height: 0; overflow: hidden; touch-action: none; background-color: var(--canvas); background-image: radial-gradient(color-mix(in srgb, var(--foreground) 14%, transparent) 1px, transparent 1px); background-size: 18px 18px; }
  .board { position: absolute; box-shadow: 0 1px 2px rgb(0 0 0 / .18), 0 12px 40px rgb(0 0 0 / .16); }
  .board iframe { display: block; width: 100%; height: 100%; border: 0; pointer-events: none; color-scheme: normal; }
  .grid-lay { position: absolute; inset: 0; pointer-events: none; background-image: linear-gradient(rgb(37 99 235 / .2) 1px, transparent 1px), linear-gradient(90deg, rgb(37 99 235 / .2) 1px, transparent 1px); }
  .safe { position: absolute; inset: 0; pointer-events: none; }
  .safe div { position: absolute; background: rgb(255 59 48 / .14); border: 1px dashed rgb(255 59 48 / .7); }
  .hit { position: absolute; transform-origin: 50% 50%; cursor: move; }
  .hit:hover { outline: 1px solid rgb(37 99 235 / .6); }
  .hit.is-over { outline: 2px dashed var(--destructive); outline-offset: -2px; }
  .sel { position: absolute; border: 1.5px solid #2563eb; pointer-events: none; transform-origin: 50% 50%; }
  .sel.is-locked { border-style: dashed; }
  .sel--also { border-width: 1px; }
  .h { position: absolute; width: 11px; height: 11px; margin: -6px 0 0 -6px; border: 1.5px solid #2563eb; border-radius: 3px; background: #fff; pointer-events: auto; touch-action: none; }
  .h[data-dir="nw"], .h[data-dir="se"] { cursor: nwse-resize; }
  .h[data-dir="ne"], .h[data-dir="sw"] { cursor: nesw-resize; }
  .h[data-dir="n"], .h[data-dir="s"] { cursor: ns-resize; }
  .h[data-dir="e"], .h[data-dir="w"] { cursor: ew-resize; }
  .h--rot { left: 50%; top: -26px; border-radius: 50%; cursor: grab; }
  .h--rot::after { content: ""; position: absolute; left: 50%; top: 100%; width: 1.5px; height: 14px; background: #2563eb; }
  .sel__size { position: absolute; left: 50%; top: 100%; margin-top: 8px; padding: 2px 7px; border-radius: 6px; background: #2563eb; color: #fff; font-size: 11px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; transform: translateX(-50%); }
  .edit { position: absolute; display: flex; flex-direction: column; outline: 1.5px solid #2563eb; transform-origin: 50% 50%; }
  .edit textarea { display: block; flex: none; width: 100%; min-height: 1em; margin: 0; padding: 0; border: 0; border-radius: 0; outline: 0; background: transparent; box-shadow: none; resize: none; overflow: hidden; white-space: pre-wrap; overflow-wrap: anywhere; }
  .edit__note { position: absolute; bottom: 100%; left: 0; margin-bottom: 6px; padding: 2px 7px; border-radius: 6px; background: #2563eb; color: #fff; font-size: 11px; font-weight: 600; white-space: nowrap; }
  .guide { position: absolute; background: #ff2d87; pointer-events: none; }
  .guide--v { top: -100vh; bottom: -100vh; width: 1px; }
  .guide--h { left: -100vw; right: -100vw; height: 1px; }
  .pagebar { position: absolute; top: .6rem; left: 50%; display: flex; max-width: calc(100% - 1.5rem); gap: 2px; padding: 3px; overflow-x: auto; border: 1px solid var(--border); border-radius: .7rem; background: var(--card); box-shadow: 0 4px 16px rgb(0 0 0 / .1); transform: translateX(-50%); scrollbar-width: none; }
  .pagebar button { display: inline-flex; flex: none; align-items: center; gap: .35rem; height: 1.9rem; padding: 0 .6rem; border: 0; border-radius: .5rem; background: transparent; color: var(--muted-foreground); font-size: .75rem; font-weight: 600; white-space: nowrap; cursor: pointer; }
  .pagebar button[aria-selected="true"] { background: var(--muted); color: var(--foreground); }
  .pagebar__n { display: inline-grid; place-items: center; min-width: 1.15rem; height: 1.15rem; border-radius: .3rem; background: var(--muted); font-size: .6875rem; font-variant-numeric: tabular-nums; }
  .pagebar button[aria-selected="true"] .pagebar__n { background: var(--foreground); color: var(--background); }
  .pagebar__name { max-width: 9rem; overflow: hidden; text-overflow: ellipsis; }
  .pagebar__add { color: var(--foreground) !important; }
  .stagebar { position: absolute; bottom: .75rem; left: 50%; display: flex; align-items: center; gap: 2px; padding: 3px; border: 1px solid var(--border); border-radius: .7rem; background: var(--card); box-shadow: 0 4px 16px rgb(0 0 0 / .12); transform: translateX(-50%); }
  .stagebar :global([aria-pressed="true"]) { background: var(--muted); }
  .stagebar__sep { width: 1px; height: 1.25rem; margin-inline: .25rem; background: var(--border); }

  @media (max-width: 1023px) {
    .builder { grid-template-rows: auto auto auto; height: auto; min-height: 100dvh; }
    .builder-mobile-warn { display: flex; align-items: center; gap: .5rem; margin: 0; padding: .6rem .9rem; border-bottom: 1px solid color-mix(in srgb, #d97706 40%, transparent); background: color-mix(in srgb, #f59e0b 16%, var(--card)); color: var(--foreground); font-size: .8125rem; font-weight: 600; line-height: 1.35; }
    .builder-main { grid-template-columns: minmax(0, 1fr); }
    .stage { order: -1; height: 70dvh; min-height: 26rem; }
    .builder-side, .builder-side--right { border: 0; border-top: 1px solid var(--border); }
    .builder-side__body { overflow: visible; }
  }
</style>
