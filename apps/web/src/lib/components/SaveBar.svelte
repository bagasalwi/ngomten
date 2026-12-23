<script lang="ts">
  import type { Snippet } from "svelte";
  import { Button } from "$lib/components/ui/button/index.js";

  /**
   * The one save bar of a long form: it floats at the bottom of the screen (above a phone's bottom
   * navigation) once something changed, says what, and holds Batalkan and Simpan. A single card has
   * its own button at its bottom right instead.
   */
  let { label, dirty, saving = false, error = "", saveLabel = "Simpan", disabled = false, onsave, ondiscard, children }: {
    /** Name of the region: "Simpan brand". */
    label: string;
    dirty: boolean;
    saving?: boolean;
    /** Shown instead of what changed; the bar stays for it. */
    error?: string;
    saveLabel?: string;
    /** Something else has to finish first (an upload). */
    disabled?: boolean;
    onsave: () => void;
    ondiscard: () => void;
    /** What changed, in a few words. */
    children: Snippet;
  } = $props();
</script>

{#if dirty || error}
  <div class="bg-background/95 supports-backdrop-filter:bg-background/80 sticky bottom-(--bottom-nav) z-10 -mx-1 flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 shadow-sm backdrop-blur" role="region" aria-label={label} data-testid="save-bar">
    {#if error}<p class="text-destructive text-sm" role="alert">{error}</p>
    {:else}<p class="text-muted-foreground flex items-center gap-2 text-sm"><span class="size-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden="true"></span><span>{@render children()}</span></p>{/if}
    <div class="ms-auto flex gap-2">
      {#if dirty}<Button variant="ghost" onclick={ondiscard} disabled={saving}>Batalkan</Button>{/if}
      <Button onclick={onsave} disabled={saving || disabled || !dirty}>{saving ? "Menyimpan…" : saveLabel}</Button>
    </div>
  </div>
{/if}
