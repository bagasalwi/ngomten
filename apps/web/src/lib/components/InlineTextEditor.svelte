<script lang="ts">
  import { onMount, tick, untrack } from "svelte";
  import { editFontSize, editSurface, toggleEmphasis, type InlineEditLook, type InlineEditTarget } from "$lib/inline-edit";

  /**
   * Typing in place: the field that opens on a text of the design after a double click. It sits
   * on the text, set in the text's own font, size and colour, on a plain surface that hides the
   * text underneath while it is being changed. It is a second face of the panel's field: every
   * keystroke is written into that field as if typed there, so the panel, the preview, saving
   * and undo all follow. Esc, Ctrl + Enter or a click elsewhere finishes; Enter finishes a
   * one-line field. In a title, Ctrl + B marks the selection as emphasis.
   */
  let { target, field, onclose }: {
    target: InlineEditTarget;
    /** The panel's field for this text (the source of truth). */
    field: HTMLInputElement | HTMLTextAreaElement;
    onclose: () => void;
  } = $props();

  const PAD = 6, EDGE = 8;
  const phone = typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;
  const multiline = untrack(() => field instanceof HTMLTextAreaElement);
  const NAMES: Record<string, string> = { judul: "judul", kategori: "kategori", sumber: "sumber", teks: "teks" };

  let look: InlineEditLook = $state.raw(untrack(() => target));
  let value = $state(untrack(() => field.value));
  let area: HTMLTextAreaElement | undefined = $state();
  let boxHeight = $state(0);
  /** The part of the window that is really visible (a phone's keyboard takes the rest). */
  let view = $state({ left: 0, top: 0, width: 1024, height: 768 });

  const surface = $derived(editSurface(look.color));
  const fontSize = $derived(editFontSize(look.fontSize, phone));
  /** Typed larger than shown (a tiny credit): the field grows by the same factor. */
  const grow = $derived(fontSize / Math.max(1, look.fontSize));
  // As wide as the text's own box; a text typed larger than shown gets room for it, up to a readable line.
  const width = $derived(Math.max(96, Math.min(view.width - EDGE * 2, Math.max(look.width, Math.min(look.width * grow, 360), 140) + PAD * 2)));
  const anchor = $derived(look.textAlign === "center" ? 0.5 : look.textAlign === "right" || look.textAlign === "end" ? 1 : 0);
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(Math.max(lo, hi), v));
  const left = $derived(clamp(look.left - PAD - (width - (look.width + PAD * 2)) * anchor, view.left + EDGE, view.left + view.width - width - EDGE));
  const top = $derived(clamp(look.top - PAD, view.top + EDGE, view.top + view.height - Math.max(boxHeight, 40) - EDGE));

  function measure() {
    const fresh = target.read?.();
    if (fresh) look = fresh;
    const vv = window.visualViewport;
    view = vv ? { left: vv.offsetLeft, top: vv.offsetTop, width: vv.width, height: vv.height } : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
  }
  function fit() {
    if (!area) return;
    area.style.height = "auto";
    area.style.height = `${area.scrollHeight}px`;
    boxHeight = area.offsetHeight;
  }
  $effect(() => { void value; void fontSize; void width; fit(); });

  function write(next: string) {
    value = multiline ? next : next.replace(/\s*\n+\s*/g, " ");
    if (area && area.value !== value) area.value = value;
    field.value = value;
    // The panel field hears it as typing: its own handlers save, validate and redraw the preview.
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
  }
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    onclose();
  }
  function onkeydown(event: KeyboardEvent) {
    event.stopPropagation();
    if (event.key === "Escape") { event.preventDefault(); close(); return; }
    if (event.key === "Enter" && (!multiline || event.ctrlKey || event.metaKey)) { event.preventDefault(); close(); return; }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "b" && target.task === "judul" && area) {
      event.preventDefault();
      const next = toggleEmphasis(value, area.selectionStart, area.selectionEnd);
      if (next.value === value) return;
      write(next.value);
      void tick().then(() => area?.setSelectionRange(next.start, next.end));
    }
  }

  onMount(() => {
    measure();
    void tick().then(() => { fit(); area?.focus({ preventScroll: true }); area?.setSelectionRange(value.length, value.length); });
    // The preview lays out again while typing (auto-fit titles, wrapping): the field follows the text.
    const timer = setInterval(measure, 250);
    const vv = window.visualViewport;
    vv?.addEventListener("resize", measure);
    vv?.addEventListener("scroll", measure);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      clearInterval(timer);
      vv?.removeEventListener("resize", measure);
      vv?.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  });
</script>

<div class="inline-edit" data-inline-edit data-surface={surface} style="left:{left}px;top:{top}px;width:{width}px;">
  <textarea bind:this={area} rows="1" aria-label="Ketik {NAMES[target.task] ?? 'teks'} di tempat" title="Esc atau klik di luar untuk selesai" spellcheck="false" autocapitalize="off" autocomplete="off"
    {value} oninput={(e) => write(e.currentTarget.value)} {onkeydown} onblur={close}
    style="font-family:{look.fontFamily};font-size:{fontSize}px;font-weight:{look.fontWeight};line-height:{look.lineHeight ? (look.lineHeight / look.fontSize).toFixed(3) : '1.2'};letter-spacing:{(look.letterSpacing * grow).toFixed(2)}px;text-align:{look.textAlign};color:{look.color};{look.uppercase ? 'text-transform:uppercase;' : ''}padding:{PAD}px;"></textarea>
</div>

<style>
  .inline-edit { position: fixed; z-index: 2147483000; }
  .inline-edit textarea {
    display: block; width: 100%; margin: 0; border: 0; border-radius: 6px; outline: 2px solid #3b82f6; outline-offset: 0;
    box-shadow: 0 8px 24px rgb(0 0 0 / .28); resize: none; overflow: hidden; -webkit-appearance: none; appearance: none;
  }
  .inline-edit[data-surface="dark"] textarea { background: #111111; caret-color: #fff; }
  .inline-edit[data-surface="light"] textarea { background: #ffffff; caret-color: #111; }
</style>
