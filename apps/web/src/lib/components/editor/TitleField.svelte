<script lang="ts" module>
  export interface TitleColor { name: string; hex: string }
  export interface TitleSize { value: number; min: number; max: number; step?: number; unit?: string; auto?: boolean }
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon from "$lib/components/Icon.svelte";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { ui } from "$lib/ui-classes";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { capitalizeWords } from "$lib/text";
  import { cn } from "$lib/utils.js";

  /**
   * The headline card every editor shares: text with a character count, "Aa Kapital" and
   * "Tebalkan" (wraps the selection, or the word at the cursor, in **…**; again unwraps it), the
   * AI suggestion, and the title's size and colour when the template has them.
   * `emphasis` says what **kata** does in this template.
   */
  let {
    value,
    onChange,
    id,
    label = "Judul",
    rows = 3,
    maxLength = undefined,
    placeholder = "",
    hint = "",
    emphasis = "huruf tebal",
    suggestion = "",
    size = undefined,
    onSize = undefined,
    onAuto = undefined,
    colors = undefined,
    color = "",
    onColor = undefined,
    disabled = false,
    boldButton = true,
    advanced = undefined,
    task = "judul",
  }: {
    value: string;
    onChange: (value: string) => void;
    id: string;
    label?: string;
    rows?: number;
    maxLength?: number;
    placeholder?: string;
    hint?: string;
    emphasis?: string;
    suggestion?: string;
    size?: TitleSize;
    onSize?: (value: number) => void;
    onAuto?: (auto: boolean) => void;
    colors?: TitleColor[];
    color?: string;
    onColor?: (hex: string) => void;
    disabled?: boolean;
    boldButton?: boolean;
    /** More title settings (font, weight, alignment…), folded under "Opsi lanjutan". */
    advanced?: Snippet;
    /** The tasks rail entry this field belongs to (data-task); "" for none. */
    task?: string;
  } = $props();

  let input: HTMLTextAreaElement | undefined = $state();
  const length = $derived(value.length);
  const offer = $derived(suggestion.trim() && suggestion.trim() !== value.trim() ? suggestion.trim() : "");

  function bold() {
    const text = value;
    let start = input?.selectionStart ?? text.length, end = input?.selectionEnd ?? text.length;
    if (start === end) {
      // No selection: the word at the cursor.
      while (start > 0 && !/\s/.test(text[start - 1])) start--;
      while (end < text.length && !/\s/.test(text[end])) end++;
      if (start === end) return;
    }
    const before = text.slice(0, start), picked = text.slice(start, end), after = text.slice(end);
    let next: string, from: number, to: number;
    if (picked.startsWith("**") && picked.endsWith("**") && picked.length > 4) {
      next = before + picked.slice(2, -2) + after; from = start; to = end - 4;
    } else if (before.endsWith("**") && after.startsWith("**")) {
      next = before.slice(0, -2) + picked + after.slice(2); from = start - 2; to = end - 2;
    } else {
      next = `${before}**${picked}**${after}`; from = start + 2; to = end + 2;
    }
    onChange(next);
    queueMicrotask(() => { input?.focus(); input?.setSelectionRange(from, to); });
  }
</script>

<div class="grid gap-2" data-task-title data-task={task || undefined}>
  <div class="flex flex-wrap items-center justify-between gap-2">
    <label for={id} class="ins-title">{label}</label>
    <span class="flex gap-1.5">
      <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} {disabled} title="Besarkan huruf awal setiap kata" onclick={() => { const next = capitalizeWords(value); if (next !== value) onChange(next); }}>Aa Kapital</button>
      {#if boldButton}
        <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} {disabled} title={`Kata yang dipilih jadi ${emphasis}`} onclick={bold}><strong>B</strong> Tebalkan</button>
      {/if}
    </span>
  </div>
  <textarea
    bind:this={input}
    {id}
    {rows}
    class={cn(ui.textarea, "font-semibold")}
    maxlength={maxLength}
    {placeholder}
    {disabled}
    aria-describedby={`${id}-meta`}
    {value}
    oninput={(event) => onChange(event.currentTarget.value)}
  ></textarea>
  <div class="flex gap-3 text-xs" id={`${id}-meta`}>
    <span class="text-muted-foreground flex-1">{hint || (boldButton ? `Pilih kata lalu Tebalkan, atau tulis **kata**: jadi ${emphasis}.` : "")}</span>
    {#if maxLength}<span class={cn("shrink-0 tabular-nums font-medium", length > maxLength ? "text-destructive" : "text-muted-foreground")}>{length}/{maxLength}</span>{/if}
  </div>
  {#if offer}
    <button type="button" class={buttonVariants({ variant: "outline", class: "h-auto min-h-11 w-full justify-between gap-3 border-dashed py-2 text-start whitespace-normal" })} {disabled} onclick={() => onChange(offer)}>
      <span class="min-w-0"><Icon name="sparkles" size={13} class="me-1 inline" />Saran AI: {offer}</span><strong class="shrink-0">Pakai</strong>
    </button>
  {/if}

  {#if size && onSize}
    <div class="grid gap-2 pt-1">
      {#if size.auto !== undefined && onAuto}
        <label class="ins-check"><input type="checkbox" {disabled} checked={size.auto} onchange={(event) => onAuto(event.currentTarget.checked)} />Ukuran pas otomatis</label>
      {/if}
      <label class="ins-label">
        <span class="ins-label-row">
          <span>{size.auto ? "Ukuran maksimum" : "Ukuran judul"}</span>
          <span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{size.value}{size.unit ?? "px"}</span>
        </span>
        <input type="range" class={ui.range} min={size.min} max={size.max} step={size.step ?? 1} {disabled} value={size.value} oninput={(event) => onSize(Number(event.currentTarget.value))} />
      </label>
    </div>
  {/if}

  {#if colors?.length && onColor}
    <div class="grid gap-1.5 pt-1" role="group" aria-label="Warna judul">
      <span class="text-sm font-medium">Warna judul</span>
      <div class="flex flex-wrap gap-2">
        {#each colors as option (option.hex)}
          <button
            type="button"
            class={cn("inline-flex h-9 items-center gap-2 rounded-full border bg-background px-3 text-sm font-medium", option.hex.toLowerCase() === color.toLowerCase() ? "border-foreground ring-1 ring-foreground" : "border-input")}
            aria-pressed={option.hex.toLowerCase() === color.toLowerCase()}
            {disabled}
            onclick={() => onColor(option.hex)}
          >
            <span class="size-4 rounded-full border border-black/20" style:background={option.hex}></span>{option.name}
          </button>
        {/each}
      </div>
    </div>
  {/if}

</div>
{#if advanced}
  <!-- Beside the card, marked as the task's advanced block: the rail's one "Opsi lanjutan" opens it. -->
  <details class="ins-details title-advanced" data-task={task || undefined} data-task-adv>
    <summary>Tipografi judul</summary>
    <div>{@render advanced()}</div>
  </details>
{/if}
