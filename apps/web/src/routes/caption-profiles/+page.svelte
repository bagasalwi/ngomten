<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { modal } from "$lib/modal";
  import { page } from "$app/stores";
  import { assembleCaptionSystemPrompt } from "@mokusocial/caption-engine";

  export let data;
  let profiles: any[] = [...data.profiles];
  // Generation uses the oldest active profile.
  $: usedId = profiles.find((profile) => profile.isActive)?.id || "";
  $: workspaceName = $page.data?.workspace?.name || "workspace ini";

  const LANGUAGES = [
    { id: "id", label: "Indonesia" }, { id: "en", label: "Inggris" }, { id: "ja", label: "Jepang" }, { id: "ko", label: "Korea" }, { id: "ms", label: "Melayu" },
  ];
  const languageLabel = (id: string) => LANGUAGES.find((language) => language.id === id)?.label || id;

  let notice = "";
  let noticeTone: "success" | "error" = "success";
  let busy = "";

  // Edit dialog
  let showEditModal = false;
  let editingProfile: any = null;
  let isSaving = false;
  let saveError = "";
  let form = { name: "", trigger: "", language: "id", description: "", systemPrompt: "", formatInstruction: "", styleInstruction: "", footerInstruction: "", disclaimer: "" };
  // What the AI receives with these fields (the same assembly the caption engine uses).
  $: assembled = assembleCaptionSystemPrompt(form);

  function openEditModal(profile: any) {
    editingProfile = profile;
    form = {
      name: profile.name || "", trigger: profile.trigger || "", language: profile.language || "id", description: profile.description || "",
      systemPrompt: profile.systemPrompt || "", formatInstruction: profile.formatInstruction || "", styleInstruction: profile.styleInstruction || "",
      footerInstruction: profile.footerInstruction || "", disclaimer: profile.disclaimer || "",
    };
    saveError = "";
    showEditModal = true;
  }

  function closeEditModal() {
    showEditModal = false;
    editingProfile = null;
    saveError = "";
  }

  async function request(url: string, method: string, body?: unknown) {
    const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.error) throw new Error(payload.error || payload.message || "Permintaan gagal. Coba lagi.");
    return payload;
  }

  async function handleSaveProfile() {
    if (!editingProfile) return;
    if (!form.name.trim() || !form.trigger.trim() || !form.systemPrompt.trim()) {
      saveError = "Nama, trigger, dan system prompt wajib diisi.";
      return;
    }
    isSaving = true;
    saveError = "";
    try {
      const result = await request(`/api/caption-profiles/${editingProfile.id}`, "PATCH", { ...form, name: form.name.trim(), trigger: form.trigger.trim(), description: form.description.trim() });
      profiles = profiles.map((profile) => (profile.id === editingProfile.id ? result.profile : profile));
      notice = `Profil “${result.profile.name}” disimpan.`;
      noticeTone = "success";
      closeEditModal();
    } catch (err: any) {
      saveError = err.message || "Profil gagal disimpan.";
    } finally {
      isSaving = false;
    }
  }

  async function useProfile(profile: any) {
    busy = profile.id;
    try {
      const result = await request(`/api/caption-profiles/${profile.id}`, "PATCH", { isActive: true });
      profiles = profiles.map((item) => (item.id === profile.id ? result.profile : { ...item, isActive: false }));
      notice = `Caption baru memakai “${profile.name}”.`;
      noticeTone = "success";
    } catch (err: any) {
      notice = err.message || "Profil gagal dipilih.";
      noticeTone = "error";
    } finally {
      busy = "";
    }
  }

  async function createStarter() {
    busy = "new";
    try {
      const result = await request("/api/caption-profiles", "POST");
      profiles = [...profiles, result.profile];
      notice = "Profil awal dibuat. Sesuaikan gaya dan penutupnya.";
      noticeTone = "success";
      openEditModal(result.profile);
    } catch (err: any) {
      notice = err.message || "Profil gagal dibuat.";
      noticeTone = "error";
    } finally {
      busy = "";
    }
  }
</script>

<svelte:head><title>Profil caption · Mokusocial</title></svelte:head>

<div class="page-header mb-4">
  <div class="row align-items-end g-3">
    <div class="col">
      <h1 class="page-title">Profil caption</h1>
      <p class="text-muted-foreground mb-0">Gaya caption untuk {workspaceName}: prompt, format, gaya bahasa, penutup, dan kalimat penafian. Profil yang dipakai berlaku untuk setiap caption baru di workspace ini. Provider AI (model, kunci, pencarian web) diatur App Admin.</p>
    </div>
    <div class="col-12 col-sm-auto">
      <button type="button" class="btn btn-outline-secondary w-full" on:click={createStarter} disabled={busy === "new"}><Icon name="plus" size={16} class="me-1" />Profil baru</button>
    </div>
  </div>
</div>

{#if notice}
  <div class="alert {noticeTone === 'error' ? 'alert-danger' : 'alert-success'}" role="status">{notice}</div>
{/if}

{#if profiles.length}
  <div class="row row-cards g-3">
    {#each profiles as prof (prof.id)}
      <div class="col-12">
        <article class="card" aria-label={`Caption profile ${prof.name}`}>
          <div class="card-header flex-wrap gap-2">
            <div class="min-w-0">
              <div class="d-flex flex-wrap align-items-center gap-2 mb-1">
                {#if prof.id === usedId}<span class="badge bg-dark text-white">Dipakai untuk caption</span>{/if}
                <span class="badge bg-secondary-lt font-monospace text-uppercase">Trigger: {prof.trigger}</span>
                <span class="text-muted-foreground small">{languageLabel(prof.language)} · versi {prof.version}</span>
              </div>
              <h2 class="card-title mb-0">{prof.name}</h2>
            </div>
            <div class="card-actions ms-auto d-flex gap-2">
              {#if prof.id !== usedId}<button type="button" class="btn btn-ghost-secondary" on:click={() => useProfile(prof)} disabled={busy === prof.id}>Pakai profil ini</button>{/if}
              <button type="button" class="btn btn-outline-secondary" on:click={() => openEditModal(prof)}><Icon name="pen" size={14} class="me-1" />Ubah</button>
            </div>
          </div>
          <div class="card-body">
            {#if prof.description}<p class="text-muted-foreground">{prof.description}</p>{/if}
            <div class="row g-3 mb-4">
              {#each [["Instruksi format", prof.formatInstruction], ["Instruksi gaya", prof.styleInstruction], ["Instruksi penutup", prof.footerInstruction], ["Kalimat penafian", prof.disclaimer]] as [label, value]}
                <div class="col-sm-6 col-lg-3">
                  <div class="card card-sm bg-surface-secondary h-full"><div class="card-body">
                    <div class="subheader">{label}</div>
                    <div class="small">{value || "–"}</div>
                  </div></div>
                </div>
              {/each}
            </div>
            <details>
              <summary class="profile-summary">Prompt yang dikirim ke AI <span class="text-muted-foreground small font-monospace">({assembleCaptionSystemPrompt(prof).length} karakter)</span></summary>
              <pre class="profile-prompt mt-2">{assembleCaptionSystemPrompt(prof)}</pre>
            </details>
          </div>
        </article>
      </div>
    {/each}
  </div>
{:else}
  <div class="card">
    <div class="empty">
      <div class="empty-icon"><Icon name="captions" size={40} /></div>
      <p class="empty-title">Belum ada caption profile</p>
      <p class="empty-subtitle text-muted-foreground">Tanpa profil, caption memakai gaya standar. Buat profil awal lalu sesuaikan dengan suara media Anda.</p>
      <div class="empty-action"><button type="button" class="btn btn-primary" on:click={createStarter} disabled={busy === "new"}><Icon name="plus" size={16} class="me-1" />Buat profil awal</button></div>
    </div>
  </div>
{/if}

<dialog class="app-dialog app-dialog--lg" use:modal={showEditModal && !!editingProfile} on:close={closeEditModal} aria-labelledby="edit-profile-title">
  {#if editingProfile}
    <form class="modal-content" on:submit|preventDefault={handleSaveProfile} novalidate>
      <div class="modal-header">
        <div>
          <h3 class="modal-title" id="edit-profile-title">Ubah caption profile</h3>
          <div class="text-muted-foreground small">Gaya dan susunan caption untuk {workspaceName}</div>
        </div>
        <button type="button" class="btn-close" on:click={closeEditModal} aria-label="Tutup"></button>
      </div>
      <div class="modal-body">
        {#if saveError}<div class="alert alert-danger" role="alert">{saveError}</div>{/if}
        <div class="row g-3">
          <div class="col-sm-8">
            <label class="form-label" for="profile-name">Nama profil</label>
            <input id="profile-name" type="text" class="form-control" bind:value={form.name} maxlength="120" placeholder="Contoh: Caption berita" />
          </div>
          <div class="col-sm-4">
            <label class="form-label" for="profile-language">Bahasa caption</label>
            <select id="profile-language" class="form-select" bind:value={form.language}>
              {#each LANGUAGES as language}<option value={language.id}>{language.label}</option>{/each}
            </select>
          </div>
          <div class="col-sm-6">
            <label class="form-label" for="profile-trigger">Trigger</label>
            <input id="profile-trigger" type="text" class="form-control font-monospace text-uppercase" bind:value={form.trigger} maxlength="80" placeholder="Contoh: CAPTION" />
          </div>
          <div class="col-sm-6">
            <label class="form-label" for="profile-description">Deskripsi singkat</label>
            <input id="profile-description" type="text" class="form-control" bind:value={form.description} maxlength="500" placeholder="Untuk apa profil ini dipakai" />
          </div>
          <div class="col-12">
            <label class="form-label" for="profile-system-prompt">System prompt</label>
            <textarea id="profile-system-prompt" rows="10" class="form-control font-monospace" bind:value={form.systemPrompt} placeholder="Instruksi lengkap untuk AI: susunan caption, gaya, dan aturan fakta."></textarea>
            <p class="form-hint">Tulis <code>{"{{disclaimer}}"}</code> di tempat kalimat penafian harus muncul.</p>
          </div>
          <div class="col-md-4">
            <label class="form-label" for="profile-format">Instruksi format</label>
            <textarea id="profile-format" rows="3" class="form-control" bind:value={form.formatInstruction}></textarea>
          </div>
          <div class="col-md-4">
            <label class="form-label" for="profile-style">Instruksi gaya</label>
            <textarea id="profile-style" rows="3" class="form-control" bind:value={form.styleInstruction}></textarea>
          </div>
          <div class="col-md-4">
            <label class="form-label" for="profile-footer">Instruksi penutup</label>
            <textarea id="profile-footer" rows="3" class="form-control" bind:value={form.footerInstruction}></textarea>
          </div>
          <div class="col-12">
            <label class="form-label" for="profile-disclaimer">Kalimat penafian</label>
            <input id="profile-disclaimer" type="text" class="form-control" bind:value={form.disclaimer} maxlength="300" placeholder="Contoh: Konten ini dibuat untuk informasi dan hiburan." />
            <p class="form-hint">Dipasang apa adanya sebelum hashtag di setiap caption. Kosongkan bila tidak perlu.</p>
          </div>
          <div class="col-12">
            <details>
              <summary class="profile-summary">Prompt yang dikirim ke AI <span class="text-muted-foreground small font-monospace">({assembled.length} karakter)</span></summary>
              <pre class="profile-prompt mt-2">{assembled}</pre>
            </details>
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-outline-secondary" on:click={closeEditModal} disabled={isSaving}>Batal</button>
        <button type="submit" class="btn btn-primary ms-auto" disabled={isSaving}>
          {#if isSaving}<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Menyimpan…{:else}<Icon name="check" size={14} class="me-1" />Simpan perubahan{/if}
        </button>
      </div>
    </form>
  {/if}
</dialog>

<style>
  .profile-summary { min-height: 2.75rem; display: flex; align-items: center; gap: .5rem; cursor: pointer; font-size: .8125rem; font-weight: 650; }
  .profile-prompt { color: var(--tblr-body-color); max-height: 20rem; overflow-y: auto; padding: 1rem; border: 1px solid var(--tblr-border-color); border-radius: var(--tblr-border-radius); background: var(--tblr-bg-surface-secondary); font-size: .8125rem; line-height: 1.6; white-space: pre-wrap; }
</style>
