<script lang="ts">
  export let data;
  const { templates } = data;
</script>

<div class="space-y-6">
  <div>
    <h1 class="text-2xl font-black text-neutral-900 dark:text-white tracking-tight">Coded Templates</h1>
    <p class="text-xs text-slate-400 mt-1">
      Section 85 Principle: Coded templates configured with exact editorial layouts (replacing Canva).
    </p>
  </div>

  <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
    {#each templates as t}
      <div class="bg-[#12151C] border border-white/10 rounded-xl p-6 space-y-4">
        <div class="flex items-center justify-between">
          <div>
            <span class="text-[10px] font-mono uppercase bg-white/5 px-2 py-0.5 rounded text-slate-300">
              {t.type} &bull; {t.renderer}
            </span>
            <h3 class="text-base font-bold text-neutral-900 dark:text-white mt-2">{t.name}</h3>
          </div>
          <span class="text-xs font-mono text-slate-500">v{t.version}</span>
        </div>

        <div class="bg-[#0B0D11] border border-white/5 rounded-lg p-3 text-xs font-mono text-slate-300">
          <div class="text-slate-500 text-[10px] mb-1">Dimensions & Config:</div>
          <div>Width: {t.defaultConfig?.width || 1080}px</div>
          <div>Height: {t.defaultConfig?.height || 1350}px</div>
        </div>

        <div>
          <span class="text-xs font-bold text-slate-400 uppercase tracking-wider block mb-2">Supported Slides / Fields</span>
          <div class="flex flex-wrap gap-1.5">
            {#if t.schema?.slideTypes}
              {#each t.schema.slideTypes as st}
                <span class="bg-neutral-100 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-black dark:text-white px-2 py-0.5 rounded text-[11px] font-mono font-medium">
                  {st}
                </span>
              {/each}
            {:else}
              <span class="text-xs text-slate-500 font-mono">Headline, Category, Source, Video</span>
            {/if}
          </div>
        </div>
      </div>
    {/each}
  </div>
</div>
