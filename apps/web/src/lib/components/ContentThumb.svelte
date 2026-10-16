<script lang="ts">
  import Icon from "./Icon.svelte";

  /** Small 4:5 thumbnail for content lists; an icon for the source type until media exists. */
  export let assetId: string | null | undefined = null;
  export let sourceType = "";
  export let size: "sm" | "md" = "md";

  let failed = false;
  $: if (assetId) failed = false;
  $: icon = /upload|image|carousel/.test(sourceType) ? "image" : /text|manual/.test(sourceType) ? "edit" : "video";
</script>

<span class="content-thumb content-thumb--{size}" aria-hidden="true">
  {#if assetId && !failed}
    <img src="/api/assets/{assetId}/thumbnail" alt="" loading="lazy" decoding="async" on:error={() => (failed = true)} />
  {:else}
    <Icon name={icon} size={size === "sm" ? 16 : 18} />
  {/if}
</span>

<style>
  .content-thumb {
    display: inline-grid; flex-shrink: 0; place-items: center; overflow: hidden;
    border: 1px solid var(--tblr-border-color); border-radius: .5rem;
    background: var(--tblr-bg-surface-secondary); color: var(--tblr-secondary-color);
  }
  .content-thumb--md { width: 3rem; height: 3.75rem; }
  .content-thumb--sm { width: 2.25rem; height: 2.8rem; border-radius: .4rem; }
  .content-thumb img { width: 100%; height: 100%; object-fit: cover; }
</style>
