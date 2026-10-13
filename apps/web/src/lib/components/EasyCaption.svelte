<script lang="ts">
  /**
   * Easy review: the AI caption with one-tap copy and "Tulis ulang" (a new caption version from
   * the same context, through the existing caption endpoint the page calls).
   */
  import Icon from "./Icon.svelte";

  export let caption: { renderedContent?: string; generationMetadata?: Record<string, any> | null } | null = null;
  export let busy = false;
  export let error = "";
  /** Shown when the worker could not write a caption (content status caption_failed). */
  export let failedNotice = "";
  export let onCopy: () => Promise<void> | void = () => {};
  export let onRegenerate: () => Promise<void> | void = () => {};

  let copied = false;
  async function copy() {
    await onCopy();
    copied = true;
    setTimeout(() => (copied = false), 2000);
  }
  $: fallback = caption?.generationMetadata?.usedAI === false;
</script>

<section class="easy-caption" aria-labelledby="easy-caption-title">
  <div class="easy-caption__head">
    <h3 id="easy-caption-title">Caption</h3>
    <div class="easy-caption__actions">
      <button type="button" class="btn btn-outline-secondary" on:click={copy} disabled={!caption?.renderedContent || busy}>
        <Icon name={copied ? "check" : "copy"} size={15} class="me-1" />{copied ? "Tersalin" : "Salin"}
      </button>
      <button type="button" class="btn btn-outline-secondary" on:click={() => onRegenerate()} disabled={busy} aria-busy={busy}>
        {#if busy}<span class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>Menulis…{:else}<Icon name="refresh" size={15} class="me-1" />Tulis ulang{/if}
      </button>
    </div>
  </div>
  {#if error}<p class="easy-caption__error" role="alert">{error}</p>{/if}
  {#if !caption && failedNotice && !busy}<p class="easy-caption__error" role="alert">{failedNotice}</p>{/if}
  {#if fallback}<p class="easy-caption__error" role="note">AI tidak merespons, jadi caption ini memakai templat cadangan. Klik Tulis ulang untuk mencoba lagi.</p>{/if}
  {#if caption?.renderedContent}
    <p class="easy-caption__text" aria-live="polite">{caption.renderedContent}</p>
  {:else if busy}
    <p class="easy-caption__hint" aria-live="polite">AI sedang menulis caption…</p>
  {:else}
    <p class="easy-caption__hint">Belum ada caption. Klik Tulis ulang agar AI menuliskannya.</p>
  {/if}
</section>

<style>
  .easy-caption { display: grid; gap: .6rem; min-width: 0; padding-top: 1.25rem; border-top: 1px solid var(--tblr-border-color); }
  .easy-caption__head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem; }
  .easy-caption__head h3 { margin: 0; font-size: .875rem; font-weight: 700; }
  .easy-caption__actions { display: flex; gap: .5rem; }
  .easy-caption__actions .btn { min-height: 2.5rem; }
  @media (max-width: 767px) { .easy-caption__actions .btn { min-height: 2.75rem; } }
  .easy-caption__text { max-height: 18rem; margin: 0; padding: .75rem; overflow-y: auto; border: 1px solid var(--tblr-border-color); border-radius: .5rem; background: var(--tblr-bg-surface-secondary); font-size: .8125rem; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
  .easy-caption__hint { margin: 0; color: var(--tblr-secondary-color); font-size: .8125rem; }
  .easy-caption__error { margin: 0; color: var(--tblr-danger); font-size: .8125rem; }
</style>
