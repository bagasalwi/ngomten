<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";

  export let data;
  let profiles = [...data.profiles];

  // Edit Modal State
  let showEditModal = false;
  let editingProfile: any = null;
  let isSaving = false;
  let saveError = "";
  let saveSuccessMessage = "";

  // Form Fields
  let formName = "";
  let formTrigger = "";
  let formLanguage = "";
  let formDescription = "";
  let formSystemPrompt = "";
  let formFormatInstruction = "";
  let formStyleInstruction = "";
  let formFooterInstruction = "";

  function openEditModal(prof: any) {
    editingProfile = prof;
    formName = prof.name || "";
    formTrigger = prof.trigger || "";
    formLanguage = prof.language || "id";
    formDescription = prof.description || "";
    formSystemPrompt = prof.systemPrompt || "";
    formFormatInstruction = prof.formatInstruction || "";
    formStyleInstruction = prof.styleInstruction || "";
    formFooterInstruction = prof.footerInstruction || "";
    saveError = "";
    saveSuccessMessage = "";
    showEditModal = true;
  }

  function closeEditModal() {
    showEditModal = false;
    editingProfile = null;
    saveError = "";
  }

  async function handleSaveProfile() {
    if (!editingProfile) return;
    if (!formName.trim() || !formTrigger.trim() || !formSystemPrompt.trim()) {
      saveError = "Nama, Trigger, dan System Prompt tidak boleh kosong.";
      return;
    }

    isSaving = true;
    saveError = "";

    try {
      const res = await fetch(`/api/caption-profiles/${editingProfile.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formName.trim(),
          trigger: formTrigger.trim(),
          language: formLanguage.trim(),
          description: formDescription.trim(),
          systemPrompt: formSystemPrompt,
          formatInstruction: formFormatInstruction,
          styleInstruction: formStyleInstruction,
          footerInstruction: formFooterInstruction,
        }),
      });

      const result = await res.json();
      if (!res.ok || result.error) {
        throw new Error(result.error || "Gagal menyimpan perubahan");
      }

      // Update local profiles list reactively
      profiles = profiles.map((p) => (p.id === editingProfile.id ? result.profile : p));

      saveSuccessMessage = "Caption Profile berhasil diperbarui!";
      setTimeout(() => {
        saveSuccessMessage = "";
        closeEditModal();
      }, 900);
    } catch (err: any) {
      saveError = err.message || "Terjadi kesalahan saat menyimpan";
    } finally {
      isSaving = false;
    }
  }
</script>

<div class="space-y-6">
  <!-- Page Header -->
  <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
    <div>
      <h1 class="text-2xl font-black text-neutral-900 dark:text-white tracking-tight">Caption Profiles</h1>
      <p class="text-xs text-neutral-500 dark:text-slate-400 mt-1">
        Aturan penulisan caption terstruktur, pendeteksi trigger keyword, dan format prompt AI.
      </p>
    </div>
  </div>

  <!-- Profiles List -->
  <div class="space-y-6">
    {#each profiles as prof}
      <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl p-6 space-y-4 shadow-sm transition-all">
        <!-- Header Info & Actions -->
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-100 dark:border-white/5 pb-4">
          <div class="space-y-1.5">
            <div class="flex items-center gap-2">
              <span class="text-[10px] font-mono uppercase bg-neutral-100 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white px-2.5 py-0.5 rounded-full font-bold">
                Trigger: {prof.trigger}
              </span>
              <span class="text-xs font-mono text-neutral-400 dark:text-slate-500">
                {prof.language.toUpperCase()} &bull; v{prof.version}
              </span>
            </div>
            <h2 class="text-lg font-bold text-neutral-900 dark:text-white">{prof.name}</h2>
          </div>

          <button
            type="button"
            on:click={() => openEditModal(prof)}
            class="px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-white/10 bg-neutral-50 hover:bg-neutral-100 dark:bg-white/5 dark:hover:bg-white/10 text-neutral-900 dark:text-white text-xs font-bold transition-all flex items-center gap-2 self-start sm:self-center shadow-xs"
          >
            <Icon name="pen" size={13} />
            <span>Edit Profile</span>
          </button>
        </div>

        <p class="text-xs text-neutral-600 dark:text-slate-300 leading-relaxed">{prof.description}</p>

        <!-- Stored System Prompt Display -->
        <div class="border-t border-neutral-100 dark:border-white/5 pt-4">
          <div class="flex items-center justify-between mb-2">
            <span class="text-xs font-bold text-neutral-700 dark:text-slate-400 uppercase tracking-wider">
              Stored System Prompt
            </span>
            <span class="text-[10px] font-mono text-neutral-400 dark:text-slate-500">
              {prof.systemPrompt.length} karakter
            </span>
          </div>
          <pre class="bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-200 dark:border-white/5 rounded-xl p-4 font-mono text-xs text-neutral-800 dark:text-slate-300 whitespace-pre-wrap leading-relaxed max-h-80 overflow-y-auto">{prof.systemPrompt}</pre>
        </div>

        <!-- Additional Instructions Grid -->
        <div class="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 text-xs">
          <div class="bg-neutral-50/70 dark:bg-white/[0.02] border border-neutral-200/70 dark:border-white/5 p-3 rounded-xl">
            <div class="text-[10px] font-bold uppercase text-neutral-500 dark:text-slate-400 mb-1">Format Instruction</div>
            <div class="text-neutral-700 dark:text-slate-300 text-[11px] leading-relaxed">{prof.formatInstruction || "-"}</div>
          </div>
          <div class="bg-neutral-50/70 dark:bg-white/[0.02] border border-neutral-200/70 dark:border-white/5 p-3 rounded-xl">
            <div class="text-[10px] font-bold uppercase text-neutral-500 dark:text-slate-400 mb-1">Style Instruction</div>
            <div class="text-neutral-700 dark:text-slate-300 text-[11px] leading-relaxed">{prof.styleInstruction || "-"}</div>
          </div>
          <div class="bg-neutral-50/70 dark:bg-white/[0.02] border border-neutral-200/70 dark:border-white/5 p-3 rounded-xl">
            <div class="text-[10px] font-bold uppercase text-neutral-500 dark:text-slate-400 mb-1">Footer Instruction</div>
            <div class="text-neutral-700 dark:text-slate-300 text-[11px] leading-relaxed">{prof.footerInstruction || "-"}</div>
          </div>
        </div>
      </div>
    {/each}
  </div>
</div>

<!-- EDIT CAPTION PROFILE MODAL -->
{#if showEditModal && editingProfile}
  <div class="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
    <div class="bg-white dark:bg-[#12151C] border border-neutral-200 dark:border-white/10 rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden transition-all">
      <!-- Modal Header -->
      <div class="px-6 py-4 border-b border-neutral-200 dark:border-white/10 flex items-center justify-between">
        <div class="flex items-center gap-2.5">
          <div class="p-2 rounded-lg bg-neutral-100 dark:bg-white/5 text-neutral-900 dark:text-white">
            <Icon name="pen" size={16} />
          </div>
          <div>
            <h3 class="text-sm font-bold text-neutral-900 dark:text-white">Edit Caption Profile</h3>
            <p class="text-[11px] text-neutral-500 dark:text-slate-400">Ubah aturan sistem AI dan trigger prompt</p>
          </div>
        </div>
        <button
          type="button"
          on:click={closeEditModal}
          class="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-white/5 text-base transition-colors"
        >
          &times;
        </button>
      </div>

      <!-- Modal Body (Scrollable) -->
      <div class="px-6 py-5 overflow-y-auto space-y-4 text-xs flex-1">
        {#if saveError}
          <div class="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 font-medium">
            {saveError}
          </div>
        {/if}

        {#if saveSuccessMessage}
          <div class="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-2">
            <span>&check;</span>
            <span>{saveSuccessMessage}</span>
          </div>
        {/if}

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div class="sm:col-span-2">
            <label class="block font-semibold text-neutral-700 dark:text-slate-300 mb-1">Nama Profile</label>
            <input
              type="text"
              bind:value={formName}
              placeholder="Contoh: MOKULTUR CAPTION"
              class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-300 dark:border-white/10 rounded-xl px-3.5 py-2 text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white"
            />
          </div>
          <div>
            <label class="block font-semibold text-neutral-700 dark:text-slate-300 mb-1">Bahasa</label>
            <input
              type="text"
              bind:value={formLanguage}
              placeholder="id / en"
              class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-300 dark:border-white/10 rounded-xl px-3.5 py-2 text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white"
            />
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-neutral-700 dark:text-slate-300 mb-1">Trigger Keyword</label>
            <input
              type="text"
              bind:value={formTrigger}
              placeholder="Contoh: MOKULTUR CAPTION"
              class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-300 dark:border-white/10 rounded-xl px-3.5 py-2 text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white font-mono uppercase"
            />
          </div>
          <div>
            <label class="block font-semibold text-neutral-700 dark:text-slate-300 mb-1">Deskripsi Singkat</label>
            <input
              type="text"
              bind:value={formDescription}
              placeholder="Deskripsi kegunaan profil"
              class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-300 dark:border-white/10 rounded-xl px-3.5 py-2 text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white"
            />
          </div>
        </div>

        <div>
          <div class="flex items-center justify-between mb-1">
            <label class="block font-semibold text-neutral-700 dark:text-slate-300">System Prompt AI</label>
            <span class="text-[10px] text-neutral-400 dark:text-slate-500 font-mono">Digunakan oleh MiniMax / AI Engine</span>
          </div>
          <textarea
            rows="10"
            bind:value={formSystemPrompt}
            placeholder="Tulis instruksi sistem lengkap di sini..."
            class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-300 dark:border-white/10 rounded-xl p-3.5 font-mono text-xs text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white leading-relaxed resize-y"
          ></textarea>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label class="block font-semibold text-neutral-700 dark:text-slate-300 mb-1">Format Instruction</label>
            <textarea
              rows="3"
              bind:value={formFormatInstruction}
              class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-300 dark:border-white/10 rounded-xl p-2.5 text-[11px] text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white resize-none"
            ></textarea>
          </div>
          <div>
            <label class="block font-semibold text-neutral-700 dark:text-slate-300 mb-1">Style Instruction</label>
            <textarea
              rows="3"
              bind:value={formStyleInstruction}
              class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-300 dark:border-white/10 rounded-xl p-2.5 text-[11px] text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white resize-none"
            ></textarea>
          </div>
          <div>
            <label class="block font-semibold text-neutral-700 dark:text-slate-300 mb-1">Footer Instruction</label>
            <textarea
              rows="3"
              bind:value={formFooterInstruction}
              class="w-full bg-neutral-50 dark:bg-[#0B0D11] border border-neutral-300 dark:border-white/10 rounded-xl p-2.5 text-[11px] text-neutral-900 dark:text-white focus:outline-none focus:border-black dark:focus:border-white resize-none"
            ></textarea>
          </div>
        </div>
      </div>

      <!-- Modal Footer -->
      <div class="px-6 py-4 border-t border-neutral-200 dark:border-white/10 bg-neutral-50/50 dark:bg-white/[0.02] flex items-center justify-end gap-3">
        <button
          type="button"
          on:click={closeEditModal}
          class="px-4 py-2 rounded-xl border border-neutral-200 dark:border-white/10 text-neutral-700 dark:text-slate-300 hover:bg-neutral-100 dark:hover:bg-white/5 font-semibold text-xs transition-colors"
          disabled={isSaving}
        >
          Batal
        </button>
        <button
          type="button"
          on:click={handleSaveProfile}
          class="btn-primary text-xs px-5 py-2 flex items-center gap-2"
          disabled={isSaving}
        >
          {#if isSaving}
            <div class="w-3.5 h-3.5 border-2 border-white/30 dark:border-black/30 border-t-white dark:border-t-black rounded-full animate-spin"></div>
            <span>Menyimpan...</span>
          {:else}
            <Icon name="check" size={13} />
            <span>Simpan Perubahan</span>
          {/if}
        </button>
      </div>
    </div>
  </div>
{/if}
