<script lang="ts">
  /**
   * Easy review: the AI caption with one-tap copy and "Tulis ulang" (a new caption version from
   * the same context, through the existing caption endpoint the page calls).
   */
  import Icon from "./Icon.svelte";
  import { Button } from "$lib/components/ui/button/index.js";

  let {
    caption = null,
    busy = false,
    error = "",
    failedNotice = "",
    onCopy = () => {},
    onRegenerate = () => {},
  }: {
    caption?: { renderedContent?: string; generationMetadata?: Record<string, any> | null } | null;
    busy?: boolean;
    error?: string;
    /** Shown when the worker could not write a caption (content status caption_failed). */
    failedNotice?: string;
    onCopy?: () => Promise<void> | void;
    onRegenerate?: () => Promise<void> | void;
  } = $props();

  let copied = $state(false);
  async function copy() {
    await onCopy();
    copied = true;
    setTimeout(() => (copied = false), 2000);
  }
  const fallback = $derived(caption?.generationMetadata?.usedAI === false);
</script>

<section class="grid min-w-0 gap-2.5 border-t pt-5" aria-labelledby="easy-caption-title">
  <div class="flex flex-wrap items-center justify-between gap-2">
    <h3 id="easy-caption-title" class="text-sm font-semibold">Caption</h3>
    <div class="flex gap-2">
      <Button variant="outline" onclick={copy} disabled={!caption?.renderedContent || busy}>
        <Icon name={copied ? "check" : "copy"} size={15} />{copied ? "Tersalin" : "Salin"}
      </Button>
      <Button variant="outline" onclick={() => onRegenerate()} disabled={busy} aria-busy={busy}>
        {#if busy}<Icon name="loader" class="animate-spin" />Menulis…{:else}<Icon name="refresh" size={15} />Tulis ulang{/if}
      </Button>
    </div>
  </div>
  {#if error}<p class="text-destructive text-[0.8125rem]" role="alert">{error}</p>{/if}
  {#if !caption && failedNotice && !busy}<p class="text-destructive text-[0.8125rem]" role="alert">{failedNotice}</p>{/if}
  {#if fallback}<p class="text-destructive text-[0.8125rem]" role="note">AI tidak merespons, jadi caption ini memakai templat cadangan. Klik Tulis ulang untuk mencoba lagi.</p>{/if}
  {#if caption?.renderedContent}
    <p class="bg-muted max-h-72 overflow-y-auto rounded-md border p-3 text-[0.8125rem] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]" aria-live="polite">{caption.renderedContent}</p>
  {:else if busy}
    <p class="text-muted-foreground text-[0.8125rem]" aria-live="polite">AI sedang menulis caption…</p>
  {:else}
    <p class="text-muted-foreground text-[0.8125rem]">Belum ada caption. Klik Tulis ulang agar AI menuliskannya.</p>
  {/if}
</section>
