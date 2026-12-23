<script lang="ts">
  import { fromRuns, placeCaret, plainText, readBold, readCaret, readPlain, runsToHtml, toRuns, writeBold } from "$lib/bold-text";
  import { cn } from "$lib/utils.js";

  /**
   * A text field that shows its bold words in bold, as the design does. What it gives and takes is the
   * saved form, `**kata**`; typing the marks still works and turns into bold at the second pair. The
   * element carries a `value` like a textarea, so code that finds a panel's field and writes into it
   * (typing in place, inline-edit.ts) needs nothing special.
   *
   * The browser does the editing (its own undo, a phone's keyboard, a spelling suggestion); this only
   * reads the result, and draws the text again when it changed somewhere else.
   */
  let {
    value, onChange, id, label, labelledby, describedby, rows = 3, maxLength, placeholder = "", disabled = false, bold = true,
    ref = $bindable(null), active = $bindable(false), onkeydown, onblur, class: className = "", style = "", title,
  }: {
    value: string;
    onChange: (value: string) => void;
    id?: string;
    label?: string;
    labelledby?: string;
    describedby?: string;
    /** Its height while empty; it grows with the text. */
    rows?: number;
    /** Of the saved form, marks included. */
    maxLength?: number;
    placeholder?: string;
    disabled?: boolean;
    /** Ctrl + B and typed marks make bold; without it the field is plain text. */
    bold?: boolean;
    ref?: HTMLElement | null;
    /** The words at the cursor are bold. */
    active?: boolean;
    onkeydown?: (event: KeyboardEvent) => void;
    onblur?: (event: FocusEvent) => void;
    class?: string;
    style?: string;
    title?: string;
  } = $props();

  let written: string | null = null;
  let composing = false;
  /** The last selection in the field: what the button works on after a Tab to it. */
  let last: { start: number; end: number } | null = null;
  const empty = $derived(!value);
  const run = (command: string, argument?: string) => document.execCommand(command, false, argument);

  $effect(() => {
    const next = value ?? "";
    if (!ref || next === written || composing) return;
    const caret = document.activeElement === ref ? readCaret(ref) : null;
    writeBold(ref, next);
    written = next;
    if (caret) placeCaret(ref, Math.min(caret.start, plainText(next).length), Math.min(caret.end, plainText(next).length));
  });

  function emit() {
    if (!ref) return;
    const next = readBold(ref);
    if (next === written) return;
    written = next;
    onChange(next);
  }
  /** Bold that was just put in must not run on into what is typed after it. */
  const typeOnPlain = () => { if (document.queryCommandState("bold")) run("bold"); };

  /** `**kata**` typed or filled in: the words, in bold, in place of the marks. */
  function takeMarks() {
    if (!ref || !bold) return;
    for (let round = 0; round < 40; round++) {
      const walker = document.createTreeWalker(ref, NodeFilter.SHOW_TEXT);
      let found: { node: Text; at: number; words: string } | null = null;
      while (!found && walker.nextNode()) {
        const node = walker.currentNode as Text, match = /\*\*([^*]+)\*\*/.exec(node.data);
        if (match && !node.parentElement?.closest("strong, b")) found = { node, at: match.index, words: match[1] };
      }
      if (!found) return;
      const selection = document.getSelection(), range = document.createRange();
      range.setStart(found.node, found.at);
      range.setEnd(found.node, found.at + found.words.length + 4);
      selection?.removeAllRanges();
      selection?.addRange(range);
      run("insertHTML", runsToHtml([{ text: found.words, bold: true }]));
      typeOnPlain();
    }
  }

  function insert(text: string) {
    if (!ref) return;
    const caret = readCaret(ref), chosen = caret ? caret.end - caret.start : 0;
    const room = maxLength ? Math.max(0, maxLength - (written?.length ?? 0) + chosen) : Infinity;
    const runs = bold ? toRuns(text.replace(/\r\n?/g, "\n").slice(0, room)) : [{ text: text.replace(/\r\n?/g, "\n").slice(0, room), bold: false }];
    if (!runs.length) return;
    run("insertHTML", runsToHtml(runs));
    if (runs[runs.length - 1].bold) typeOnPlain();
    emit();
  }

  /** The button and Ctrl + B: the selection, or the word at the cursor, bold; again, plain. */
  export function toggle() {
    if (!ref || disabled || !bold) return;
    let caret = document.activeElement === ref ? readCaret(ref) : null;
    const text = readPlain(ref);
    if (!caret) {
      ref.focus({ preventScroll: true });
      // Never been in it: the cursor goes to the end, and no word is guessed.
      if (!last) { placeCaret(ref, text.length); return; }
      caret = last;
    }
    let { start, end } = caret;
    if (start === end) {
      while (start > 0 && !/\s/.test(text[start - 1])) start--;
      while (end < text.length && !/\s/.test(text[end])) end++;
      if (start === end) return;
    }
    placeCaret(ref, start, end);
    run("bold");
    emit();
    readActive();
  }

  function readActive() {
    if (!ref) return;
    const caret = readCaret(ref);
    if (caret) { last = caret; active = bold && document.queryCommandState("bold"); }
  }

  function beforeinput(event: InputEvent) {
    // One line break as one <br>, and nothing but text and bold.
    if (event.inputType === "insertParagraph") { event.preventDefault(); if (!run("insertLineBreak")) run("insertHTML", "<br>"); return; }
    // Dropped from another page: its words, not its looks.
    if (event.inputType === "insertFromDrop") {
      event.preventDefault();
      const text = event.dataTransfer?.getData("text/plain"), place = event.getTargetRanges()[0];
      if (!text || !place || !ref) return;
      const range = document.createRange();
      range.setStart(place.startContainer, place.startOffset);
      range.setEnd(place.endContainer, place.endOffset);
      ref.focus({ preventScroll: true });
      const selection = document.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      insert(text);
      return;
    }
    // A paste that got here is a picture (`paste` took the text): a title has no place for it.
    if (event.inputType === "insertFromPaste") { event.preventDefault(); return; }
    if (event.inputType === "formatBold" ? !bold : event.inputType.startsWith("format")) { event.preventDefault(); return; }
    if (maxLength && ref && event.data && !event.isComposing && event.inputType === "insertText") {
      const caret = readCaret(ref);
      if ((written?.length ?? 0) - (caret ? caret.end - caret.start : 0) + event.data.length > maxLength) event.preventDefault();
    }
  }
  function input(event: Event) {
    // A phone's keyboard composes word by word: the preview follows each letter, the nodes are left alone.
    if (!composing && !(event as InputEvent).isComposing && ref?.textContent?.includes("**")) takeMarks();
    emit();
  }
  function composed() {
    composing = false;
    if (!ref) return;
    if (ref.textContent?.includes("**")) takeMarks();
    // Composing cannot be stopped at the limit; what is over it goes, as in a textarea.
    const now = readBold(ref);
    if (maxLength && now.length > maxLength) {
      const cut = now.slice(0, maxLength);
      writeBold(ref, cut);
      placeCaret(ref, plainText(cut).length);
    }
    emit();
  }
  function keydown(event: KeyboardEvent) {
    onkeydown?.(event);
    if (event.defaultPrevented) return;
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "b") { event.preventDefault(); toggle(); }
  }
  function paste(event: ClipboardEvent) {
    // A picture without text is the editor's (image-slots.ts): it goes into the design, not here.
    const own = event.clipboardData?.getData(OWN), text = own || event.clipboardData?.getData("text/plain");
    if (!text) return;
    event.preventDefault();
    event.stopPropagation();
    insert(text);
  }
  /** Copied inside the app the words stay bold; elsewhere they are plain words, without marks. */
  const OWN = "text/x-ngomten-title";
  function copy(event: ClipboardEvent) {
    const selection = document.getSelection();
    if (!ref || !event.clipboardData || !selection?.rangeCount || selection.isCollapsed) return;
    const holder = document.createElement("div"), range = selection.getRangeAt(0);
    holder.append(range.cloneContents());
    const inside = range.commonAncestorContainer.nodeType === 3 ? range.commonAncestorContainer.parentElement : (range.commonAncestorContainer as Element);
    const marked = readBold(holder), text = readPlain(holder);
    event.clipboardData.setData("text/plain", text);
    event.clipboardData.setData(OWN, inside?.closest("strong, b") && ref.contains(inside) ? fromRuns([{ text, bold: true }]) : marked);
    event.preventDefault();
    if (event.type === "cut") { run("delete"); emit(); }
  }

  /** Reads and writes like a textarea's `value`. */
  function asField(node: HTMLElement) {
    Object.defineProperty(node, "value", { configurable: true, get: () => readBold(node), set: (next: string) => writeBold(node, String(next ?? "")) });
  }
</script>

<svelte:document onselectionchange={readActive} />

<div
  bind:this={ref} use:asField {id} {title} {style}
  class={cn("bold-field border-input dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 bg-background w-full min-w-0 rounded-md border px-2.5 py-2 text-base shadow-xs transition-[color,box-shadow] outline-none focus-visible:ring-3 md:text-sm", disabled && "cursor-not-allowed opacity-50", className)}
  style:--rows={rows} contenteditable={!disabled} role="textbox" tabindex={disabled ? -1 : 0} data-bold-field data-empty={empty} data-placeholder={placeholder}
  aria-multiline="true" aria-label={label} aria-labelledby={labelledby} aria-describedby={describedby} aria-disabled={disabled || undefined} aria-placeholder={placeholder || undefined}
  onbeforeinput={beforeinput} oninput={input} onkeydown={keydown} onpaste={paste} oncopy={copy} oncut={copy} {onblur}
  oncompositionstart={() => (composing = true)} oncompositionend={composed}
></div>

<style>
  .bold-field { min-height: calc(var(--rows, 1) * 1.4285714em + 1.125rem); line-height: 1.4285714; font-weight: 400; white-space: pre-wrap; overflow-wrap: anywhere; cursor: text; }
  .bold-field :global(:is(strong, b)) { font-weight: 700; }
  .bold-field[data-empty="true"]::before { content: attr(data-placeholder); float: left; height: 0; color: var(--muted-foreground); pointer-events: none; }
</style>
