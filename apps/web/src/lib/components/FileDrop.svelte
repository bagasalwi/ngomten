<script lang="ts">
  import { onMount } from "svelte";
  import { toast } from "svelte-sonner";
  import Icon from "./Icon.svelte";
  import { Button } from "$lib/components/ui/button/index.js";
  import { formatBytes } from "$lib/asset-files";
  import { acceptsFile, FilePreviews, mergeFiles } from "$lib/file-drop";
  import { cn } from "$lib/utils.js";

  /**
   * The app's own place to choose files, instead of the browser's "Choose Files, No file chosen"
   * (audit D6, 23 Dec 2026): tap it, or drag files onto it. The real file field is inside, so a
   * <Label for>, the keyboard and a screen reader work as usual. It keeps the chosen `files` and lists
   * them with a ✕ each; with `onpick` it only hands them over (the page uploads and lists them itself).
   */
  let { id, label = "Pilih file", hint = "", accept, multiple = false, disabled = false, busy = "", files = $bindable([]), onpick, onchange, class: className = "" }: {
    id?: string; label?: string; hint?: string; accept?: string; multiple?: boolean; disabled?: boolean;
    /** What is going on ("Mengunggah 40%…"): shown instead of the label; nothing can be chosen meanwhile. */
    busy?: string;
    files?: File[]; onpick?: (files: File[]) => void; onchange?: (files: File[]) => void; class?: string;
  } = $props();

  const off = $derived(disabled || Boolean(busy));
  let dragging = $state(false);
  /** Pictures this browser cannot draw (HEIC in Chrome): shown as an icon. */
  let unreadable = $state<File[]>([]);
  const previews = new FilePreviews();
  onMount(() => () => previews.clear());

  function set(next: File[]) { files = next; onchange?.(next); }
  function take(list: FileList | null | undefined) {
    const picked = Array.from(list || []);
    const usable = picked.filter((file) => acceptsFile(file, accept));
    if (usable.length < picked.length) toast.error(`${picked.find((file) => !usable.includes(file))!.name} bukan jenis file yang bisa dipakai di sini.`);
    if (!usable.length) return;
    const chosen = multiple ? usable : usable.slice(0, 1);
    if (onpick) onpick(chosen);
    else set(multiple ? mergeFiles(files, chosen) : chosen);
  }
  function drop(event: DragEvent) {
    event.preventDefault();
    event.stopPropagation();
    dragging = false;
    if (!off) take(event.dataTransfer?.files);
  }
  /** A file dropped beside the area would open in this tab and take the form with it. */
  const missed = (event: DragEvent) => { if (event.dataTransfer?.types.includes("Files")) event.preventDefault(); };
</script>

<svelte:window ondragover={missed} ondrop={missed} />

<div class={cn("grid min-w-0 gap-3", className)}>
  <label
    class={cn("text-muted-foreground hover:border-foreground/40 hover:bg-muted/40 has-focus-visible:border-ring has-focus-visible:ring-ring/50 relative flex cursor-pointer flex-col items-center justify-center gap-1.5 border-foreground/25 rounded-xl border border-dashed px-4 text-center text-xs transition-colors has-focus-visible:ring-[3px]",
      files.length ? "min-h-11 py-3" : "min-h-36 py-6", dragging && "border-foreground bg-muted", off && "pointer-events-none opacity-60")}
    ondragover={(event) => { event.preventDefault(); dragging = true; }} ondragleave={() => (dragging = false)} ondrop={drop} data-testid="file-drop">
    {#if !files.length}<Icon name={busy ? "loader" : "upload"} size={22} class={busy ? "animate-spin" : ""} />{/if}
    <span class="text-foreground inline-flex items-center gap-2 text-sm font-medium">
      {#if files.length}<Icon name={busy ? "loader" : multiple ? "plus" : "refresh"} size={16} class={busy ? "animate-spin" : ""} />{/if}{busy || (files.length ? (multiple ? "Tambah file" : "Ganti file") : label)}
    </span>
    {#if !files.length}
      {#if hint}<span class="text-pretty">{hint}</span>{/if}
      <span class="hidden pointer-fine:block">Bisa juga seret ke sini.</span>
    {/if}
    <input {id} type="file" class="sr-only" {multiple} {accept} disabled={off} onchange={(event) => { take(event.currentTarget.files); event.currentTarget.value = ""; }} />
  </label>

  {#if files.length && !onpick}
    <ul class="grid grid-cols-3 gap-2 sm:grid-cols-5" aria-label="File dipilih">
      {#each files as file, index (file)}
        <li class="bg-card relative min-w-0 overflow-hidden rounded-lg border" data-testid="chosen-file">
          {#if file.type.startsWith("image/") && !unreadable.includes(file)}
            <img src={previews.of(file)} alt="" class="aspect-square w-full object-cover" onerror={() => (unreadable = [...unreadable, file])} />
          {:else}
            <span class="bg-muted text-muted-foreground grid aspect-square w-full place-items-center"><Icon name={file.type.startsWith("video/") ? "film" : file.type.startsWith("image/") ? "image" : "file-text"} size={24} /></span>
          {/if}
          <Button variant="secondary" size="icon-sm" class="bg-background/90 absolute end-1 top-1 rounded-full border shadow-xs" {disabled} aria-label={`Hapus ${file.name}`} onclick={() => set(files.filter((other) => other !== file))}><Icon name="close" size={14} /></Button>
          <p class="grid p-1.5 text-[11px]"><span class="truncate" title={file.name}>{files.length > 1 ? `${index + 1}. ` : ""}{file.name}</span><span class="text-muted-foreground tabular-nums">{formatBytes(file.size)}</span></p>
        </li>
      {/each}
    </ul>
  {/if}
</div>
