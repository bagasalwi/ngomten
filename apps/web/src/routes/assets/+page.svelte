<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  export let data;
  const { assets } = data;
</script>

<div class="space-y-6">
  <div>
    <h1 class="text-2xl font-black text-neutral-900 dark:text-white tracking-tight">Asset Library</h1>
    <p class="text-xs text-slate-400 mt-1">
      Section 50: Media repository for source assets, rendered slides, thumbnails, and logos.
    </p>
  </div>

  <div class="bg-[#12151C] border border-white/10 rounded-xl p-6">
    {#if assets.length === 0}
      <p class="text-xs text-slate-500 py-12 text-center">No assets found in library.</p>
    {:else}
      <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
        {#each assets as ast}
          <div class="border border-white/10 rounded-lg overflow-hidden bg-[#0B0D11] group">
            <div class="h-32 bg-black/40 overflow-hidden flex items-center justify-center">
              {#if ast.type === "image"}
                <img src="/api/storage/{ast.storageKey}" alt={ast.originalFilename || "Asset"} class="w-full h-full object-cover group-hover:scale-105 transition-transform" />
              {:else}
                <Icon name="film" size={28} class="text-slate-400 group-hover:text-white transition-colors" />
              {/if}
            </div>
            <div class="p-2 space-y-1">
              <div class="text-[10px] font-mono text-neutral-900 dark:text-white truncate">{ast.originalFilename || ast.id}</div>
              <div class="flex items-center justify-between text-[9px] text-slate-500 uppercase">
                <span class="font-bold">{ast.role}</span>
                <span>{ast.type}</span>
              </div>
            </div>
          </div>
        {/each}
      </div>
    {/if}
  </div>
</div>
