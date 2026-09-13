<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  export let data;
  let searchTerm = "";
  let selectedFilter = "all";

  let showDeleteAllModal = false;
  let isDeletingAll = false;
  let deletingId: string | null = null;
  let alertMessage = "";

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

  async function handleDeleteAll() {
    isDeletingAll = true;
    try {
      const res = await fetch("/api/content", {
        method: "DELETE",
      });
      const result = await res.json();
      if (res.ok && result.success) {
        data.contents = [];
        showDeleteAllModal = false;
        alertMessage = result.message || "Seluruh konten berhasil dihapus.";
        setTimeout(() => (alertMessage = ""), 5000);
      } else {
        alert(result.error || "Gagal menghapus semua konten.");
      }
    } catch (err: any) {
      alert("Terjadi kesalahan: " + (err.message || "Gagal menghapus konten"));
    } finally {
      isDeletingAll = false;
    }
  }

  async function handleDeleteSingle(id: string, title: string, e: MouseEvent) {
    e.preventDefault();
    e.stopPropagation();

    if (!confirm(`Hapus konten "${title}" beserta seluruh output dan file medianya?`)) {
      return;
    }

    deletingId = id;
    try {
      const res = await fetch(`/api/content/${id}`, {
        method: "DELETE",
      });
      const result = await res.json();
      if (res.ok && result.success) {
        data.contents = data.contents.filter((c) => c.id !== id);
        alertMessage = `Konten "${title}" berhasil dihapus.`;
        setTimeout(() => (alertMessage = ""), 4000);
      } else {
        alert(result.error || "Gagal menghapus konten.");
      }
    } catch (err: any) {
      alert("Terjadi kesalahan: " + (err.message || "Gagal menghapus konten"));
    } finally {
      deletingId = null;
    }
  }
</script>

<div class="space-y-6">
  <!-- Top Header & Actions -->
  <div class="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
    <div>
      <h1 class="text-2xl font-black text-neutral-900 dark:text-white tracking-tight">Content</h1>
      <p class="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
        Central hub for all source adaptations, video reels, and multi-format publishing.
      </p>
    </div>

    <div class="flex items-center gap-2.5">
      {#if data.contents.length > 0}
        <button
          type="button"
          on:click={() => (showDeleteAllModal = true)}
          class="px-3 py-1.5 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white hover:bg-neutral-100 dark:bg-neutral-900 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:text-black dark:hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
          title="Hapus semua konten"
        >
          <Icon name="trash" size={14} class="text-neutral-500 hover:text-black dark:hover:text-white" />
          <span>Hapus Semua Konten</span>
        </button>
      {/if}

      <a
        href="/content/new"
        class="bg-black hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-200 dark:text-black font-bold text-xs px-3.5 py-1.5 rounded-xl flex items-center gap-1.5 shadow-xs transition-colors"
      >
        <Icon name="plus" size={14} />
        <span>New Content</span>
      </a>
    </div>
  </div>

  <!-- Alert Banner -->
  {#if alertMessage}
    <div class="p-3.5 bg-neutral-100 dark:bg-neutral-800/80 border border-neutral-300 dark:border-neutral-700 rounded-xl text-xs font-semibold text-neutral-900 dark:text-neutral-100 flex items-center justify-between shadow-xs">
      <div class="flex items-center gap-2">
        <Icon name="check-circle" size={16} class="text-black dark:text-white" />
        <span>{alertMessage}</span>
      </div>
      <button on:click={() => (alertMessage = "")} class="text-neutral-400 hover:text-neutral-700 dark:hover:text-white text-base leading-none">&times;</button>
    </div>
  {/if}

  <!-- Search & Filter Controls -->
  <div class="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-3 rounded-2xl shadow-xs">
    <div class="flex items-center gap-1 overflow-x-auto">
      {#each filterTabs as tab}
        <button
          class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors {
            selectedFilter === tab.key
              ? 'bg-black text-white dark:bg-white dark:text-black font-bold shadow-xs'
              : 'text-neutral-600 hover:text-black hover:bg-neutral-100 dark:text-neutral-400 dark:hover:text-white dark:hover:bg-white/5'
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
        class="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3.5 py-1.5 text-xs text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:border-black dark:focus:border-white focus:ring-1 focus:ring-black dark:focus:ring-white transition-all font-mono"
      />
    </div>
  </div>

  <!-- Content Cards Grid -->
  {#if filteredContents.length === 0}
    <div class="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-12 text-center shadow-xs">
      <div class="inline-flex items-center justify-center w-12 h-12 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-400 dark:text-neutral-500 mb-3">
        <Icon name="content" size={22} />
      </div>
      <p class="text-neutral-800 dark:text-neutral-200 font-bold text-sm">Tidak ada konten yang ditemukan</p>
      <p class="text-neutral-400 dark:text-neutral-500 text-xs mt-1">
        {searchTerm ? "Coba kata kunci pencarian lain." : "Belum ada konten dibuat. Buat konten baru dengan tombol di atas."}
      </p>
    </div>
  {:else}
    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {#each filteredContents as p (p.id)}
        <div class="relative group">
          <a
            href="/content/{p.id}"
            class="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:border-black dark:hover:border-white rounded-2xl p-5 flex flex-col justify-between transition-all hover:-translate-y-0.5 shadow-xs h-full"
          >
            <div>
              <div class="flex items-center justify-between gap-2 mb-3">
                <span class="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold tracking-wider uppercase bg-neutral-100 dark:bg-white/5 text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-white/10">
                  {p.sourceType}
                </span>

                <div class="flex items-center gap-2">
                  <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-neutral-100 text-neutral-800 dark:bg-white/10 dark:text-neutral-200">
                    {p.contentStatus}
                  </span>

                  <!-- Quick Delete Single Content Button -->
                  <button
                    type="button"
                    on:click={(e) => handleDeleteSingle(p.id, p.title, e)}
                    disabled={deletingId === p.id}
                    class="w-6 h-6 rounded-md border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 flex items-center justify-center text-neutral-400 hover:text-black dark:hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                    title="Hapus konten ini"
                    aria-label="Hapus konten"
                  >
                    {#if deletingId === p.id}
                      <Icon name="refresh" size={11} class="animate-spin text-black dark:text-white" />
                    {:else}
                      <Icon name="trash" size={11} />
                    {/if}
                  </button>
                </div>
              </div>

              <h3 class="text-base font-bold text-neutral-900 dark:text-white group-hover:underline transition-colors line-clamp-2">
                {p.title}
              </h3>

              {#if p.context}
                <p class="text-xs text-neutral-500 dark:text-neutral-400 mt-2 line-clamp-2 leading-relaxed">
                  {p.context}
                </p>
              {/if}
            </div>

            <div class="border-t border-neutral-100 dark:border-neutral-800 mt-4 pt-3 flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
              <span class="flex items-center gap-1.5 font-mono text-[11px]">
                <Icon name="templates" size={13} class="opacity-70" />
                <span>{p.outputCount} output{p.outputCount === 1 ? '' : 's'}</span>
              </span>
              <span class="text-[11px] font-mono">{new Date(p.createdAt).toLocaleDateString()}</span>
            </div>
          </a>
        </div>
      {/each}
    </div>
  {/if}
</div>

<!-- Modal Konfirmasi Hapus Semua Konten -->
{#if showDeleteAllModal}
  <div class="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
    <div class="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
      <div class="flex items-start gap-3.5">
        <div class="w-10 h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-black dark:text-white shrink-0">
          <Icon name="trash" size={20} />
        </div>
        <div>
          <h3 class="text-base font-bold text-neutral-900 dark:text-white">Hapus Semua Konten?</h3>
          <p class="text-xs text-neutral-500 dark:text-neutral-400 mt-1 leading-relaxed">
            Tindakan ini akan menghapus seluruh data <strong class="text-neutral-900 dark:text-white font-mono">({data.contents.length} item)</strong> termasuk riwayat render video MP4, carousel gambar, AI caption, publikasi, dan file media di penyimpanan lokal.
          </p>
          <p class="text-[11px] font-bold text-neutral-700 dark:text-neutral-300 mt-2">
            ⚠️ Tindakan ini bersifat permanen dan tidak dapat dibatalkan.
          </p>
        </div>
      </div>

      <div class="flex items-center justify-end gap-2.5 pt-2 border-t border-neutral-100 dark:border-neutral-800">
        <button
          type="button"
          disabled={isDeletingAll}
          on:click={() => (showDeleteAllModal = false)}
          class="px-4 py-2 rounded-xl text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer disabled:opacity-50"
        >
          Batal
        </button>

        <button
          type="button"
          disabled={isDeletingAll}
          on:click={handleDeleteAll}
          class="px-4 py-2 rounded-xl text-xs font-bold bg-black hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-200 dark:text-black transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
        >
          {#if isDeletingAll}
            <Icon name="refresh" size={13} class="animate-spin" />
            <span>Menghapus Semua...</span>
          {:else}
            <Icon name="trash" size={13} />
            <span>Ya, Hapus Semua Konten</span>
          {/if}
        </button>
      </div>
    </div>
  </div>
{/if}
