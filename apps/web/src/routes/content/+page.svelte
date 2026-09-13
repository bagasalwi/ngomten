<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  export let data;
  let searchTerm = "";
  let selectedFilter = "all";

  $: filteredContents = data.contents.filter((content) => {
    const matchesSearch =
      content.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (content.context && content.context.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesFilter =
      selectedFilter === "all" || content.contentStatus === selectedFilter;
    return matchesSearch && matchesFilter;
  });

  const filterTabs = [
    { key: "all", label: "All" },
    { key: "draft", label: "Draft" },
    { key: "ingested", label: "Ingested" },
    { key: "rendered", label: "Rendered" },
    { key: "approved", label: "Approved" },
    { key: "published", label: "Published" },
  ];
</script>

<div class="space-y-6">
  <div class="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
    <div>
      <h1 class="text-2xl font-black text-white tracking-tight">Content</h1>
      <p class="text-xs text-slate-400 mt-0.5">Central hub for all source adaptations and multi-format outputs.</p>
    </div>
    <a href="/content/new" class="btn-primary text-xs flex items-center gap-1.5">
      <Icon name="plus" size={14} />
      <span>New Content</span>
    </a>
  </div>

  <!-- Search & Filter Controls -->
  <div class="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 bg-[#12151C] border border-white/10 p-3 rounded-xl">
    <div class="flex items-center gap-1 overflow-x-auto">
      {#each filterTabs as tab}
        <button
          class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors {
            selectedFilter === tab.key
              ? 'bg-black text-white dark:bg-white dark:text-black font-bold'
              : 'text-neutral-500 hover:text-black hover:bg-black/5 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/5'
          }"
          on:click={() => (selectedFilter = tab.key)}
        >
          {tab.label}
        </button>
      {/each}
    </div>

    <div class="relative min-w-[240px]">
      <input
        type="text"
        bind:value={searchTerm}
        placeholder="Search contents..."
        class="w-full bg-[#0B0D11] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-black dark:focus:border-white"
      />
    </div>
  </div>

  <!-- Content Cards Grid -->
  {#if filteredContents.length === 0}
    <div class="bg-[#12151C] border border-white/10 rounded-xl p-12 text-center">
      <p class="text-slate-400 text-sm">No content matches your search.</p>
    </div>
  {:else}
    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {#each filteredContents as p}
        <a
          href="/content/{p.id}"
          class="bg-[#12151C] border border-white/10 hover:border-white/20 rounded-xl p-5 flex flex-col justify-between transition-all hover:-translate-y-0.5 shadow-sm group"
        >
          <div>
            <div class="flex items-center justify-between gap-2 mb-3">
              <span class="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold tracking-wider uppercase bg-white/5 text-slate-300">
                {p.sourceType}
              </span>
              <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider badge-{p.contentStatus}">
                {p.contentStatus}
              </span>
            </div>

            <h3 class="text-base font-bold text-white group-hover:underline transition-colors line-clamp-2">
              {p.title}
            </h3>

            {#if p.context}
              <p class="text-xs text-slate-400 mt-2 line-clamp-2 leading-relaxed">
                {p.context}
              </p>
            {/if}
          </div>

          <div class="border-t border-white/5 mt-4 pt-3 flex items-center justify-between text-xs text-slate-500">
            <span class="flex items-center gap-1.5 font-mono text-[11px]">
              <Icon name="templates" size={13} class="opacity-70" />
              <span>{p.outputCount} output{p.outputCount === 1 ? '' : 's'}</span>
            </span>
            <span class="text-[11px]">{new Date(p.createdAt).toLocaleDateString()}</span>
          </div>
        </a>
      {/each}
    </div>
  {/if}
</div>
