<script lang="ts">
  import TemplatePreview from '$lib/components/TemplatePreview.svelte';
  import Icon from '$lib/components/Icon.svelte';
  import MoreMenu from '$lib/components/MoreMenu.svelte';
  import { modal } from '$lib/modal';
  import { imageDesignForTemplate, easyImageTemplate, getBuiltInTemplateDefaults } from '@mokusocial/template-engine';
  import { invalidateAll } from '$app/navigation';
  import { page } from '$app/stores';
  export let data;

  type Row = { id: string; name: string; bankName: string; displayName: string | null; type: string; isActive: boolean; bankActive: boolean; isEnabled: boolean; sort: number; defaultConfig: Record<string, any> };
  $: templates = (data.templates || []) as Row[];
  // This workspace's templates (in its order) and the rest of the bank it may add.
  $: mine = templates.filter((template) => template.isEnabled);
  $: addable = templates.filter((template) => !template.isEnabled && template.bankActive);

  let filter = 'all';
  $: visible = mine.filter((template) => filter === 'all' || template.type === filter);
  let busy = '';
  let notice = '';
  let noticeTone: 'success' | 'error' = 'success';

  async function call(url: string, method: string, body: unknown) {
    const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.message || payload.error || 'Permintaan gagal. Coba lagi.');
    return payload;
  }
  async function run(key: string, action: () => Promise<unknown>, success: string) {
    busy = key;
    notice = '';
    try {
      await action();
      await invalidateAll();
      notice = success;
      noticeTone = 'success';
    } catch (error) {
      notice = error instanceof Error ? error.message : 'Permintaan gagal.';
      noticeTone = 'error';
    } finally {
      busy = '';
    }
  }

  const add = (template: Row) => run(template.id, () => call(`/api/templates/${template.id}/enabled`, 'PATCH', { isEnabled: true }), `“${template.name}” ditambahkan ke workspace.`);
  const remove = (template: Row) => run(template.id, () => call(`/api/templates/${template.id}/enabled`, 'PATCH', { isEnabled: false }), `“${template.name}” dihapus dari workspace. Output yang sudah ada tetap bisa diedit dan dirender.`);
  function move(template: Row, step: -1 | 1) {
    const ids = mine.map((item) => item.id);
    const index = ids.indexOf(template.id);
    const target = index + step;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    return run(template.id, () => call('/api/templates/order', 'PUT', { templateIds: ids }), 'Urutan template disimpan.');
  }

  // Rename (this workspace's display name).
  let renaming: Row | null = null;
  let renameDraft = '';
  let renameError = '';
  function openRename(template: Row) { renaming = template; renameDraft = template.displayName || ''; renameError = ''; }
  async function saveRename() {
    if (!renaming) return;
    const template = renaming;
    renameError = '';
    try {
      await call(`/api/templates/${template.id}`, 'PATCH', { displayName: renameDraft });
      renaming = null;
      await invalidateAll();
      notice = renameDraft.trim() ? `Nama tampilan disimpan.` : `Nama kembali ke nama bank “${template.bankName}”.`;
      noticeTone = 'success';
    } catch (error) {
      renameError = error instanceof Error ? error.message : 'Nama gagal disimpan.';
    }
  }

  let bankOpen = false;
  let bankFilter = 'all';
  $: bankVisible = addable.filter((template) => bankFilter === 'all' || template.type === bankFilter);
  const dims = (template: Row) => { const d = { ...getBuiltInTemplateDefaults(template.id), ...template.defaultConfig }; return { w: Number(d.width) || 1080, h: Number(d.height) || (template.type === 'video' ? 1920 : 1350) }; };
  const size = (template: Row) => { const d = { ...getBuiltInTemplateDefaults(template.id), ...template.defaultConfig }; return `${d.width || 1080} × ${d.height || (template.type === 'video' ? 1920 : 1350)}`; };
</script>

<svelte:head><title>Template · Mokusocial</title></svelte:head>

<div class="page-header mb-4">
  <div class="row align-items-end g-3">
    <div class="col">
      <h1 class="page-title">Template</h1>
      <p class="text-muted-foreground mb-0">Template yang dipakai {$page.data.workspace?.name || 'workspace ini'}. Creator hanya melihat template di daftar ini, dengan urutan dan nama di sini. Default desain disimpan dari editor (“Simpan sebagai default”).</p>
    </div>
    <div class="col-12 col-sm-auto d-flex flex-wrap gap-2">
      <a class="btn btn-outline-secondary" href="/brand"><Icon name="brand" size={16} class="me-1" />Brand</a>
      <a class="btn btn-outline-secondary" href="/templates/brand-kits"><Icon name="palette" size={16} class="me-1" />Brand kit</a>
      <button type="button" class="btn btn-primary" on:click={() => (bankOpen = true)}><Icon name="add-template" size={16} class="me-1" />Tambah dari bank</button>
    </div>
  </div>
</div>

{#if notice}<div class="alert {noticeTone === 'error' ? 'alert-danger' : 'alert-success'}" role="status">{notice}</div>{/if}

<div class="d-flex flex-wrap align-items-center gap-2 mb-4">
  <div class="seg" role="group" aria-label="Filter format template">
    {#each [{ id: 'all', label: 'Semua' }, { id: 'carousel', label: 'Gambar & carousel' }, { id: 'video', label: 'Video & reels' }] as option}
      <button type="button" aria-pressed={filter === option.id} on:click={() => (filter = option.id)}>{option.label}</button>
    {/each}
  </div>
  <span class="text-muted-foreground small ms-auto tabular-nums">{mine.length} template aktif · {addable.length} lagi di bank</span>
</div>

{#if visible.length}
  <div class="row row-cards g-3">
    {#each visible as template (template.id)}
      {@const design = imageDesignForTemplate(template.id)}
      {@const position = mine.findIndex((item) => item.id === template.id)}
      <div class="col-sm-6 col-lg-4 col-xl-3">
        <article class="card h-full" aria-label={`Template ${template.name}`}>
          <!-- Same preview height on every card; the width follows the format (9:16 or 4:5). -->
          <div class="card-body bg-surface-secondary catalog-preview"><div class="catalog-frame" style:aspect-ratio={`${dims(template).w} / ${dims(template).h}`}><TemplatePreview {template} /></div></div>
          <div class="card-body">
            <h2 class="card-title mb-1">{template.name}</h2>
            <p class="text-muted-foreground small mb-0">{template.type === 'carousel' ? 'Gambar & carousel' : 'Video & reels'} · {size(template)}{#if template.displayName} · bank: {template.bankName}{/if}</p>
            {#if !template.bankActive}<p class="small text-warning mb-0 mt-1">Dinonaktifkan di bank oleh App Admin; tidak bisa dipilih untuk output baru.</p>{/if}
          </div>
          <!-- One row: the main action, everything else (rename, order, remove) in the menu. -->
          <div class="card-footer d-flex gap-2">
            <a class="btn btn-outline-secondary flex-fill" href={design && easyImageTemplate(template.id) ? `/content/new?mode=template&template=${template.id}` : "/content/new"}><Icon name="plus" size={15} class="me-1" />Buat konten</a>
            <MoreMenu label={`Opsi ${template.name}`} direction="up">
              <button type="button" role="menuitem" on:click={() => openRename(template)}><Icon name="edit" size={16} />Ganti nama</button>
              <button type="button" role="menuitem" disabled={position <= 0 || !!busy} on:click={() => move(template, -1)}><Icon name="arrow-up" size={16} />Pindah ke atas</button>
              <button type="button" role="menuitem" disabled={position >= mine.length - 1 || !!busy} on:click={() => move(template, 1)}><Icon name="arrow-down" size={16} />Pindah ke bawah</button>
              <hr />
              <button type="button" role="menuitem" class="text-danger" disabled={!!busy} on:click={() => remove(template)}><Icon name="trash" size={16} />Hapus dari workspace</button>
            </MoreMenu>
          </div>
        </article>
      </div>
    {/each}
  </div>
{:else}
  <div class="card">
    <div class="empty">
      <div class="empty-icon"><Icon name="templates" size={40} /></div>
      <p class="empty-title">{mine.length ? 'Tidak ada template untuk format ini' : 'Belum ada template di workspace ini'}</p>
      <p class="empty-subtitle text-muted-foreground">Tambahkan layout dari bank template. Creator hanya bisa memakai template yang ada di sini.</p>
      <div class="empty-action"><button type="button" class="btn btn-outline-secondary" on:click={() => (bankOpen = true)}><Icon name="add-template" size={16} class="me-1" />Tambah dari bank</button></div>
    </div>
  </div>
{/if}

{#if bankOpen}
  <dialog class="app-dialog app-dialog--lg app-dialog--sheet" aria-labelledby="bank-title" use:modal={bankOpen} on:close={() => (bankOpen = false)}>
    <div class="modal-content">
      <div class="modal-header">
        <h2 class="modal-title" id="bank-title">Tambah dari bank template</h2>
        <button type="button" class="btn-close" aria-label="Tutup" on:click={() => (bankOpen = false)}></button>
      </div>
      <div class="modal-body">
        <div class="seg mb-4" role="group" aria-label="Filter format bank">
          {#each [{ id: 'all', label: 'Semua' }, { id: 'carousel', label: 'Gambar & carousel' }, { id: 'video', label: 'Video & reels' }] as option}
            <button type="button" aria-pressed={bankFilter === option.id} on:click={() => (bankFilter = option.id)}>{option.label}</button>
          {/each}
        </div>
        {#if bankVisible.length}
          <div class="row g-3">
            {#each bankVisible as template (template.id)}
              <div class="col-sm-6 col-lg-4">
                <article class="card h-full" aria-label={`Bank ${template.name}`}>
                  <div class="card-body bg-surface-secondary catalog-preview"><TemplatePreview {template} baseWidth={200} /></div>
                  <div class="card-body">
                    <h3 class="card-title mb-1">{template.bankName}</h3>
                    <p class="text-muted-foreground small mb-0">{template.type === 'carousel' ? 'Gambar & carousel' : 'Video & reels'} · {size(template)}</p>
                  </div>
                  <div class="card-footer"><button type="button" class="btn btn-outline-secondary w-full" disabled={busy === template.id} on:click={() => add(template)}><Icon name="plus" size={15} class="me-1" />{busy === template.id ? 'Menambahkan…' : 'Tambah'}</button></div>
                </article>
              </div>
            {/each}
          </div>
        {:else}
          <p class="text-muted-foreground mb-0">Semua template aktif di bank sudah ada di workspace ini.</p>
        {/if}
      </div>
      <div class="modal-footer"><button type="button" class="btn btn-outline-secondary" on:click={() => (bankOpen = false)}>Selesai</button></div>
    </div>
  </dialog>
{/if}

{#if renaming}
  <dialog class="app-dialog" aria-labelledby="rename-title" use:modal={!!renaming} on:close={() => (renaming = null)}>
    <form class="modal-content" on:submit|preventDefault={saveRename}>
      <div class="modal-header">
        <h2 class="modal-title" id="rename-title">Nama template di workspace ini</h2>
        <button type="button" class="btn-close" aria-label="Tutup" on:click={() => (renaming = null)}></button>
      </div>
      <div class="modal-body">
        <label class="form-label" for="template-display-name">Nama tampilan</label>
        <input id="template-display-name" class="form-control" type="text" maxlength="120" placeholder={renaming.bankName} bind:value={renameDraft} />
        <p class="form-hint mb-0">Kosongkan untuk memakai nama di bank: “{renaming.bankName}”.</p>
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
  .catalog-preview { display: grid; flex: 0 0 18rem; height: 18rem; place-items: center; padding: 1rem; pointer-events: none; }
  .catalog-frame { height: 100%; max-width: 100%; overflow: hidden; border-radius: .5rem; }
  .catalog-frame :global(.template-preview-placeholder) { height: 100%; max-height: none; border: 1px dashed var(--tblr-border-color); border-radius: .5rem; }
</style>
