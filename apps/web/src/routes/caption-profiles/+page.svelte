<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { modal } from "$lib/modal";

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

<svelte:head><title>Caption Profiles · Mokusocial</title></svelte:head>

<div class="page-header mb-3">
  <h1 class="page-title">Caption Profiles</h1>
  <p class="text-secondary mb-0">Aturan penulisan caption terstruktur, pendeteksi trigger keyword, dan format prompt AI.</p>
</div>

<div class="row row-cards g-3">
  {#each profiles as prof (prof.id)}
    <div class="col-12">
      <div class="card">
        <div class="card-header flex-wrap gap-2">
          <div>
            <div class="d-flex align-items-center gap-2 mb-1">
              <span class="badge bg-secondary-lt font-monospace text-uppercase">Trigger: {prof.trigger}</span>
              <span class="text-secondary small font-monospace">{prof.language.toUpperCase()} &bull; v{prof.version}</span>
            </div>
            <h2 class="card-title mb-0">{prof.name}</h2>
          </div>
          <div class="card-actions ms-auto">
            <button type="button" class="btn btn-outline-secondary btn-sm" on:click={() => openEditModal(prof)}><Icon name="pen" size={14} class="me-1" />Edit Profile</button>
          </div>
        </div>
        <div class="card-body">
          <p class="text-secondary">{prof.description}</p>
          <div class="d-flex align-items-center justify-content-between mb-2">
            <span class="subheader mb-0">Stored System Prompt</span>
            <span class="text-secondary small font-monospace">{prof.systemPrompt.length} karakter</span>
          </div>
          <pre class="profile-prompt">{prof.systemPrompt}</pre>
          <div class="row g-3 mt-1">
            {#each [["Format Instruction", prof.formatInstruction], ["Style Instruction", prof.styleInstruction], ["Footer Instruction", prof.footerInstruction]] as [label, value]}
              <div class="col-md-4">
                <div class="card card-sm bg-surface-secondary h-100"><div class="card-body">
                  <div class="subheader">{label}</div>
                  <div class="small">{value || "-"}</div>
                </div></div>
              </div>
            {/each}
          </div>
        </div>
      </div>
    </div>
  {/each}
</div>

<dialog class="app-dialog app-dialog--lg" use:modal={showEditModal && !!editingProfile} on:close={closeEditModal} aria-labelledby="edit-profile-title">
  {#if editingProfile}
    <div class="modal-content">
      <div class="modal-header">
        <div>
          <h3 class="modal-title" id="edit-profile-title">Edit Caption Profile</h3>
          <div class="text-secondary small">Ubah aturan sistem AI dan trigger prompt</div>
        </div>
        <button type="button" class="btn-close" on:click={closeEditModal} aria-label="Tutup"></button>
      </div>
      <div class="modal-body">
        {#if saveError}<div class="alert alert-danger" role="alert">{saveError}</div>{/if}
        {#if saveSuccessMessage}<div class="alert alert-success" role="status"><Icon name="check" size={16} class="me-1" />{saveSuccessMessage}</div>{/if}

        <div class="row g-3">
          <div class="col-sm-8">
            <label class="form-label" for="profile-name">Nama Profile</label>
            <input id="profile-name" type="text" class="form-control" bind:value={formName} placeholder="Contoh: MOKULTUR CAPTION" />
          </div>
          <div class="col-sm-4">
            <label class="form-label" for="profile-language">Bahasa</label>
            <input id="profile-language" type="text" class="form-control" bind:value={formLanguage} placeholder="id / en" />
          </div>
          <div class="col-sm-6">
            <label class="form-label" for="profile-trigger">Trigger Keyword</label>
            <input id="profile-trigger" type="text" class="form-control font-monospace text-uppercase" bind:value={formTrigger} placeholder="Contoh: MOKULTUR CAPTION" />
          </div>
          <div class="col-sm-6">
            <label class="form-label" for="profile-description">Deskripsi Singkat</label>
            <input id="profile-description" type="text" class="form-control" bind:value={formDescription} placeholder="Deskripsi kegunaan profil" />
          </div>
          <div class="col-12">
            <div class="d-flex align-items-center justify-content-between">
              <label class="form-label" for="profile-system-prompt">System Prompt AI</label>
              <span class="form-hint">Digunakan oleh AI Caption Engine</span>
            </div>
            <textarea id="profile-system-prompt" rows="10" class="form-control font-monospace" bind:value={formSystemPrompt} placeholder="Tulis instruksi sistem lengkap di sini..."></textarea>
          </div>
          <div class="col-md-4">
            <label class="form-label" for="profile-format">Format Instruction</label>
            <textarea id="profile-format" rows="3" class="form-control" bind:value={formFormatInstruction}></textarea>
          </div>
          <div class="col-md-4">
            <label class="form-label" for="profile-style">Style Instruction</label>
            <textarea id="profile-style" rows="3" class="form-control" bind:value={formStyleInstruction}></textarea>
          </div>
          <div class="col-md-4">
            <label class="form-label" for="profile-footer">Footer Instruction</label>
            <textarea id="profile-footer" rows="3" class="form-control" bind:value={formFooterInstruction}></textarea>
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-link link-secondary" on:click={closeEditModal} disabled={isSaving}>Batal</button>
        <button type="button" class="btn btn-primary ms-auto" on:click={handleSaveProfile} disabled={isSaving}>
          {#if isSaving}<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Menyimpan...{:else}<Icon name="check" size={14} class="me-1" />Simpan Perubahan{/if}
        </button>
      </div>
    </div>
  {/if}
</dialog>

<style>
  .profile-prompt { color: var(--tblr-body-color); max-height: 20rem; overflow-y: auto; padding: 1rem; border: 1px solid var(--tblr-border-color); border-radius: var(--tblr-border-radius); background: var(--tblr-bg-surface-secondary); font-size: .8125rem; line-height: 1.6; white-space: pre-wrap; }
</style>
