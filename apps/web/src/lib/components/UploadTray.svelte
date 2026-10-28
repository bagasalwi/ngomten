<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Progress } from "$lib/components/ui/progress/index.js";
  import { cancelUpload, retryUpload, uploadTray } from "$lib/upload";

  /**
   * Uploads in progress, from any page (mounted once in the root layout; lib/upload feeds it):
   * name, percent and a bar; "Menunggu koneksi…" while offline; after the last retry the error
   * with "Coba lagi" (continues where it stopped) and "Batal". Quick uploads never show up.
   */
  const shown = $derived($uploadTray.filter((item) => item.visible));
  const phaseText = (item: (typeof shown)[number]) => item.phase === "preparing" ? "Menyiapkan…" : `${item.percent}%`;
</script>

{#if shown.length}
  <section
    class="bg-popover text-popover-foreground pointer-events-auto fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] z-[60] grid max-h-[50dvh] gap-3 overflow-y-auto rounded-xl border p-3 shadow-lg sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-80"
    aria-label="Unggahan"
    data-image-slot-keep
  >
    {#each shown as item (item.key)}
      <div class="grid gap-1.5">
        <div class="flex min-w-0 items-center gap-2 text-sm">
          <Icon name={item.phase === "failed" ? "alert-triangle" : "upload"} size={15} class={item.phase === "failed" ? "text-destructive shrink-0" : "text-muted-foreground shrink-0"} />
          <span class="min-w-0 flex-1 truncate font-medium">{item.name}</span>
          {#if item.phase !== "failed"}
            <span class="text-muted-foreground text-xs tabular-nums">{phaseText(item)}</span>
            <Button variant="ghost" size="icon-sm" aria-label={`Batalkan unggahan ${item.name}`} onclick={() => cancelUpload(item.key)}><Icon name="close" size={14} /></Button>
          {/if}
        </div>
        {#if item.phase === "failed"}
          <p class="text-destructive text-xs" role="alert">{item.error}</p>
          <div class="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onclick={() => cancelUpload(item.key)}>Batal</Button>
            <Button size="sm" onclick={() => retryUpload(item.key)}><Icon name="refresh" size={14} />Coba lagi</Button>
          </div>
        {:else}
          <Progress value={item.phase === "preparing" ? 0 : item.percent} max={100} aria-label={`Unggahan ${item.name}`} />
          {#if item.notice}<p class="text-muted-foreground text-xs" role="status">{item.notice}</p>{/if}
        {/if}
      </div>
    {/each}
  </section>
{/if}
