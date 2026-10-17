<script lang="ts">
  import TemplatePreview from "$lib/components/TemplatePreview.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import { modal } from "$lib/modal";
  import { getBuiltInTemplateDefaults } from "@mokusocial/template-engine";
  import { invalidateAll } from "$app/navigation";
  export let data;

  type BankRow = { id: string; slug: string; name: string; type: string; isActive: boolean; defaultConfig: Record<string, any>; workspaceCount: number };
  $: templates = (data.templates || []) as BankRow[];
  let filter = "all";
  $: visible = templates.filter((template) => filter === "all" || template.type === filter);
  let busy = "";
  let notice = "";
  let noticeTone: "success" | "error" = "success";

  async function patch(template: BankRow, body: Record<string, unknown>) {
    const response = await fetch(`/api/template-bank/${template.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.message || payload.error || "Template gagal diubah.");
    return payload;
  }

  async function setActive(template: BankRow, isActive: boolean) {
    busy = template.id;
    notice = "";
    try {
      await patch(template, { isActive });
      await invalidateAll();
      notice = isActive ? `“${template.name}” aktif lagi di bank.` : `“${template.name}” dinonaktifkan untuk semua workspace. Output yang sudah ada tetap bisa dirender.`;
      noticeTone = "success";
    } catch (error) {
      notice = error instanceof Error ? error.message : "Template gagal diubah.";
      noticeTone = "error";
    } finally {
      busy = "";
    }
  }

  let renaming: BankRow | null = null;
  let renameDraft = "";
  let renameError = "";
  async function saveRename() {
    if (!renaming) return;
    renameError = "";
    try {
      await patch(renaming, { name: renameDraft });
      renaming = null;
      await invalidateAll();
      notice = "Nama di bank disimpan.";
      noticeTone = "success";
    } catch (error) {
      renameError = error instanceof Error ? error.message : "Nama gagal disimpan.";
    }
  }
  const size = (template: BankRow) => { const d = { ...getBuiltInTemplateDefaults(template.id), ...template.defaultConfig }; return `${d.width || 1080} × ${d.height || (template.type === "video" ? 1920 : 1350)}`; };
</script>

<svelte:head><title>Bank template · Mokusocial</title></svelte:head>

<div class="page-header mb-4">
  <h1 class="page-title">Bank template</h1>
  <p class="text-muted-foreground mb-0">Semua layout yang bisa diambil workspace. Nama di sini netral; tiap workspace bisa memberi nama tampilannya sendiri. Template yang dinonaktifkan tidak bisa dipilih untuk output baru di workspace mana pun.</p>
</div>

{#if notice}<div class="alert {noticeTone === 'error' ? 'alert-danger' : 'alert-success'}" role="status">{notice}</div>{/if}

<div class="d-flex flex-wrap align-items-center gap-2 mb-4">
  <div class="seg" role="group" aria-label="Filter format">
    {#each [{ id: "all", label: "Semua" }, { id: "carousel", label: "Gambar & carousel" }, { id: "video", label: "Video & reels" }] as option}
      <button type="button" aria-pressed={filter === option.id} on:click={() => (filter = option.id)}>{option.label}</button>
    {/each}
  </div>
  <span class="text-muted-foreground small ms-auto tabular-nums">{templates.filter((template) => template.isActive).length} dari {templates.length} aktif</span>
</div>

<div class="row row-cards g-3">
  {#each visible as template (template.id)}
    <div class="col-sm-6 col-lg-4 col-xl-3">
      <article class="card h-full" class:bank-inactive={!template.isActive} aria-label={`Bank ${template.name}`}>
        <div class="card-body bg-surface-secondary catalog-preview"><TemplatePreview {template} /></div>
        <div class="card-body">
          <div class="d-flex align-items-start gap-2">
            <h2 class="card-title mb-1 flex-grow-1">{template.name}</h2>
            {#if !template.isActive}<span class="badge bg-secondary-lt">Nonaktif</span>{/if}
          </div>
          <p class="text-muted-foreground small mb-1">{template.type === "carousel" ? "Gambar & carousel" : "Video & reels"} · {size(template)}</p>
          <p class="text-muted-foreground small mb-0"><span class="font-monospace">{template.id}</span> · dipakai {template.workspaceCount} workspace</p>
        </div>
        <div class="card-footer vstack gap-2">
          <label class="form-check form-switch mb-0 bank-switch">
            <input class="form-check-input" type="checkbox" checked={template.isActive} disabled={busy === template.id} on:change={(event) => setActive(template, event.currentTarget.checked)} />
            <span class="form-check-label">Aktif di bank</span>
          </label>
          <button type="button" class="btn btn-outline-secondary w-full" on:click={() => { renaming = template; renameDraft = template.name; renameError = ""; }}><Icon name="edit" size={15} class="me-1" />Ganti nama</button>
        </div>
      </article>
    </div>
  {/each}
</div>

{#if renaming}
  <dialog class="app-dialog" aria-labelledby="bank-rename-title" use:modal={!!renaming} on:close={() => (renaming = null)}>
    <form class="modal-content" on:submit|preventDefault={saveRename}>
      <div class="modal-header">
        <h2 class="modal-title" id="bank-rename-title">Nama template di bank</h2>
        <button type="button" class="btn-close" aria-label="Tutup" on:click={() => (renaming = null)}></button>
      </div>
      <div class="modal-body">
        <label class="form-label" for="bank-name">Nama</label>
        <input id="bank-name" class="form-control" type="text" maxlength="120" bind:value={renameDraft} />
        <p class="form-hint mb-0">ID dan slug tidak berubah, jadi output lama tetap memakai template ini.</p>
        {#if renameError}<p class="text-danger small mb-0 mt-2" role="alert">{renameError}</p>{/if}
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-outline-secondary" on:click={() => (renaming = null)}>Batal</button>
        <button type="submit" class="btn btn-primary">Simpan nama</button>
      </div>
    </form>
  </dialog>
{/if}

<style>
  .catalog-preview { pointer-events: none; }
  .bank-switch { min-height: 2.75rem; display: flex; align-items: center; gap: .5rem; }
  /* Toggles select in ink; terracotta stays on the one primary action. */
  .bank-switch .form-check-input:checked { background-color: var(--tblr-body-color); border-color: var(--tblr-body-color); }
  .bank-inactive .catalog-preview { opacity: .55; }
</style>
