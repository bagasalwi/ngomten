<script lang="ts">
  import { page } from "$app/stores";
  import { modal } from "$lib/modal";
  import Icon from "$lib/components/Icon.svelte";
  import HexColorControl from "$lib/components/HexColorControl.svelte";
  import BrandKitSwatches from "$lib/components/BrandKitSwatches.svelte";
  import EditorialPreview from "$lib/components/EditorialPreview.svelte";
  import ScaledPreview from "$lib/components/ScaledPreview.svelte";
  import { FOOTER_LABELS, LOGO_LABELS, uploadBrandingImage } from "$lib/brand-kits";
  import {
    BRAND_KIT_LIMITS, EDITORIAL_FONT_OPTIONS, EDITORIAL_FOOTER_TYPES, DEFAULT_BRAND_KIT, BRAND_KIT_LOGO_VARIANTS,
    applyBrandKit, brandEditorialInput, getBuiltInTemplateDefaults, validateBrandKit, validateBrandKitName,
    type BrandKit, type BrandKitRecord, type WorkspaceBrand,
  } from "@mokusocial/template-engine";

  export let data: { kits: BrandKitRecord[]; loadError?: string; brandKit?: BrandKit; brand?: WorkspaceBrand };
  $: workspaceName = $page.data?.workspace?.name || "Brand workspace";

  let kits: BrandKitRecord[] = data.kits || [];
  $: canEdit = $page.data?.workspaceRole === "admin";
  let notice = "";
  let noticeTone: "success" | "error" = "success";

  // --- Create / edit dialog ---
  let editorOpen = false;
  let editingId = "";
  let name = "";
  let isDefault = false;
  let kit: BrandKit = structuredClone(DEFAULT_BRAND_KIT);
  let formError = "";
  let saving = false;
  let uploading: "" | "logo" | "footer" = "";

  const colorFields: { key: "accent" | "ink" | "background" | "mutedText" | "categoryBackground" | "categoryText"; label: string }[] = [
    { key: "background", label: "Latar" },
    { key: "ink", label: "Judul" },
    { key: "accent", label: "Aksen (penekanan)" },
    { key: "mutedText", label: "Teks pendukung" },
    { key: "categoryBackground", label: "Latar kategori" },
    { key: "categoryText", label: "Teks kategori" },
  ];
  const alignLabels: Record<string, string> = { left: "Kiri", center: "Tengah", right: "Kanan" };

  function openEditor(record?: BrandKitRecord, preset?: BrandKit, presetName = "") {
    editingId = record?.id || "";
    name = record?.name || presetName;
    isDefault = record?.isDefault ?? !kits.length;
    kit = structuredClone(record?.config || preset || DEFAULT_BRAND_KIT);
    formError = "";
    editorOpen = true;
  }

  // Classic White carousel defaults dressed in the draft kit: the same pipeline the editors use.
  const SAMPLE_IMAGE = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="720"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="#3D5C65"/><stop offset="1" stop-color="#BD9B74"/></linearGradient></defs><rect width="1080" height="720" fill="url(#g)"/><circle cx="760" cy="300" r="170" fill="#E9D8B4" opacity=".75"/></svg>');
  const previewBase = (getBuiltInTemplateDefaults("mokultur-white-images").editorialStyle as Record<string, any>) || {};
  $: previewInput = {
    design: "classic" as const,
    headline: "Cerita **di balik** layar",
    category: data.brand?.category || "Kategori",
    summary: "Ruang untuk perspektif, detail, dan cerita pilihan Anda.",
    source: "© Pemilik karya",
    imageUrl: SAMPLE_IMAGE,
    style: applyBrandKit("editorial", previewBase, kit, { design: "classic" }),
    ...brandEditorialInput(data.brand),
  };

  function setOptionalNumber(target: "logo" | "footer", value: string) {
    const parsed = value === "" ? undefined : Number(value);
    kit = { ...kit, [target]: { ...kit[target], scale: parsed } };
  }

  async function upload(event: Event, target: "logo" | "footer") {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    uploading = target;
    formError = "";
    try {
      const url = await uploadBrandingImage(file, target);
      kit = target === "logo" ? { ...kit, logo: { ...kit.logo, variant: "custom", customUrl: url } } : { ...kit, footer: { ...kit.footer, type: "custom", customUrl: url } };
    } catch (error) {
      formError = error instanceof Error ? error.message : "Gagal mengunggah gambar.";
    } finally {
      uploading = "";
      input.value = "";
    }
  }

  function clean(value: BrandKit): BrandKit {
    const logo = { ...value.logo };
    const footer = { ...value.footer };
    for (const key of Object.keys(logo) as (keyof typeof logo)[]) if (logo[key] === undefined || logo[key] === "") delete logo[key];
    for (const key of Object.keys(footer) as (keyof typeof footer)[]) if (footer[key] === undefined || footer[key] === "") delete footer[key];
    return { ...value, logo, footer };
  }

  async function request(url: string, method: string, body?: unknown) {
    const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "Permintaan gagal. Coba lagi.");
    return payload;
  }

  function replaceKit(saved: BrandKitRecord) {
    const others = kits.filter((item) => item.id !== saved.id).map((item) => saved.isDefault ? { ...item, isDefault: false } : item);
    kits = [saved, ...others].sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name));
  }

  async function save() {
    const config = clean(kit);
    formError = validateBrandKitName(name) || validateBrandKit(config) || "";
    if (formError) return;
    saving = true;
    try {
      const payload = editingId
        ? await request(`/api/brand-kits/${editingId}`, "PATCH", { name, config, isDefault })
        : await request("/api/brand-kits", "POST", { name, config, isDefault });
      replaceKit(payload.kit);
      notice = editingId ? `Brand kit “${payload.kit.name}” diperbarui.` : `Brand kit “${payload.kit.name}” dibuat.`;
      noticeTone = "success";
      editorOpen = false;
    } catch (error) {
      formError = error instanceof Error ? error.message : "Brand kit gagal disimpan.";
    } finally {
      saving = false;
    }
  }

  async function makeDefault(record: BrandKitRecord) {
    try {
      const payload = await request(`/api/brand-kits/${record.id}`, "PATCH", { isDefault: true });
      replaceKit(payload.kit);
      notice = `“${record.name}” sekarang brand kit default.`;
      noticeTone = "success";
    } catch (error) {
      notice = error instanceof Error ? error.message : "Gagal menjadikan default.";
      noticeTone = "error";
    }
  }

  // --- Delete confirmation ---
  let deleting: BrandKitRecord | null = null;
  let deleteBusy = false;
  async function confirmDelete() {
    if (!deleting) return;
    deleteBusy = true;
    try {
      await request(`/api/brand-kits/${deleting.id}`, "DELETE");
      kits = kits.filter((item) => item.id !== deleting?.id);
      notice = `Brand kit “${deleting.name}” dihapus.`;
      noticeTone = "success";
      deleting = null;
    } catch (error) {
      notice = error instanceof Error ? error.message : "Brand kit gagal dihapus.";
      noticeTone = "error";
      deleting = null;
    } finally {
      deleteBusy = false;
    }
  }
</script>

<svelte:head><title>Brand kit · Mokusocial</title></svelte:head>

<div class="page-header mb-4">
  <div class="row align-items-end g-3">
    <div class="col">
      <a class="brand-kit-back" href="/templates"><Icon name="arrow-left" size={15} />Template</a>
      <h1 class="page-title">Brand kit</h1>
      <p class="text-muted-foreground mb-0">Simpan warna, font, logo, footer, dan gaya kategori, lalu terapkan ke output mana pun dari menu editor. Brand kit <strong>default</strong> otomatis dipakai untuk output baru.</p>
    </div>
    {#if canEdit}
      <div class="col-12 col-sm-auto d-flex flex-wrap gap-2">
        <button type="button" class="btn btn-outline-secondary" on:click={() => openEditor(undefined, data.brandKit || DEFAULT_BRAND_KIT, workspaceName)}><Icon name="sparkles" size={16} class="me-1" />Buat dari brand workspace</button>
        <button type="button" class="btn btn-primary" on:click={() => openEditor(undefined, undefined, "")}><Icon name="plus" size={16} class="me-1" />Brand kit baru</button>
      </div>
    {/if}
  </div>
</div>

{#if data.loadError}<div class="alert alert-danger" role="alert">{data.loadError}</div>{/if}
{#if notice}
  <div class="studio-notice mb-4" data-tone={noticeTone} role="status" aria-live="polite">
    <span>{notice}</span>
    <button type="button" class="btn btn-sm btn-outline-secondary" aria-label="Tutup pemberitahuan" on:click={() => (notice = "")}><Icon name="close" size={14} /></button>
  </div>
{/if}
{#if !canEdit}<p class="form-hint mb-4">Hanya admin yang dapat membuat atau mengubah brand kit. Semua editor dapat menerapkannya dari menu editor.</p>{/if}

{#if kits.length}
  <div class="row row-cards g-3">
    {#each kits as record (record.id)}
      <div class="col-md-6 col-xl-4">
        <article class="card h-full" aria-label={`Brand kit ${record.name}`}>
          <div class="card-body d-grid gap-4">
            <div class="d-flex align-items-center gap-2">
              <h2 class="card-title mb-0 text-truncate">{record.name}</h2>
              {#if record.isDefault}<span class="badge bg-secondary-lt">Default</span>{/if}
            </div>
            <BrandKitSwatches kit={record.config} />
            <p class="text-muted-foreground small mb-0">Logo {LOGO_LABELS[record.config.logo.variant]} · Footer {FOOTER_LABELS[record.config.footer.type]}{record.config.footer.type === "text" && record.config.footer.text ? ` “${record.config.footer.text}”` : ""}</p>
          </div>
          {#if canEdit}
            <div class="card-footer d-flex align-items-center gap-2">
              <button type="button" class="btn btn-outline-secondary" on:click={() => openEditor(record)}><Icon name="edit" size={15} class="me-1" />Ubah</button>
              {#if !record.isDefault}<button type="button" class="btn btn-ghost-secondary" on:click={() => makeDefault(record)}>Jadikan default</button>{/if}
              <button type="button" class="btn btn-ghost-secondary btn-icon ms-auto brand-kit-delete" aria-label={`Hapus brand kit ${record.name}`} on:click={() => (deleting = record)}><Icon name="trash" size={16} /></button>
            </div>
          {/if}
        </article>
      </div>
    {/each}
  </div>
{:else if !data.loadError}
  <div class="card">
    <div class="empty">
      <div class="empty-icon"><Icon name="palette" size={40} /></div>
      <p class="empty-title">Belum ada brand kit</p>
      <p class="empty-subtitle text-muted-foreground">Mulai dari warna brand workspace dan gaya template yang sudah dipakai, lalu sesuaikan untuk rubrik atau kampanye lain.</p>
      {#if canEdit}
        <div class="empty-action"><button type="button" class="btn btn-outline-secondary" on:click={() => openEditor(undefined, data.brandKit || DEFAULT_BRAND_KIT, workspaceName)}><Icon name="sparkles" size={16} class="me-1" />Buat dari brand workspace</button></div>
      {/if}
    </div>
  </div>
{/if}

{#if editorOpen}
  <dialog class="app-dialog app-dialog--lg app-dialog--sheet" aria-labelledby="brand-kit-editor-title" use:modal={editorOpen} on:close={() => (editorOpen = false)}>
    <form class="modal-content brand-kit-dialog__content" on:submit|preventDefault={save} novalidate>
      <div class="modal-header">
        <h2 class="modal-title" id="brand-kit-editor-title">{editingId ? "Ubah brand kit" : "Brand kit baru"}</h2>
        <button type="button" class="btn-close" aria-label="Tutup" on:click={() => (editorOpen = false)}></button>
      </div>
      <div class="modal-body brand-kit-form">
        <div class="brand-kit-form__fields">
          <label class="ins-label">Nama
            <input class="form-control" type="text" bind:value={name} maxlength={BRAND_KIT_LIMITS.nameMax} placeholder="Contoh: Rubrik musik" required />
          </label>

          <fieldset class="brand-kit-group">
            <legend>Warna</legend>
            <div class="brand-kit-grid">
              {#each colorFields as field (field.key)}
                <HexColorControl label={field.label} value={kit[field.key]} on:change={(event) => (kit = { ...kit, [field.key]: event.detail })} />
              {/each}
            </div>
            <label class="ins-label">
              <span class="ins-label-row"><span>Sudut kategori</span><span class="badge bg-secondary-lt tabular-nums">{kit.categoryRadius}px</span></span>
              <input class="form-range" type="range" min="0" max={BRAND_KIT_LIMITS.radiusMax} step="1" aria-label="Sudut kategori" value={kit.categoryRadius} on:input={(event) => (kit = { ...kit, categoryRadius: Number(event.currentTarget.value) })} />
            </label>
          </fieldset>

          <fieldset class="brand-kit-group">
            <legend>Font</legend>
            <div class="brand-kit-grid">
              <label class="ins-label">Font judul
                <select class="form-select" bind:value={kit.headlineFont}>{#each EDITORIAL_FONT_OPTIONS as font}<option value={font.id}>{font.label}</option>{/each}</select>
              </label>
              <label class="ins-label">Font teks
                <select class="form-select" bind:value={kit.bodyFont}>{#each EDITORIAL_FONT_OPTIONS as font}<option value={font.id}>{font.label}</option>{/each}</select>
              </label>
            </div>
            <p class="form-hint mb-0">Reels Card hanya memakai Inter, Arial, atau Georgia; font lain dilewati di sana.</p>
          </fieldset>

          <fieldset class="brand-kit-group">
            <legend>Logo</legend>
            <div class="brand-kit-grid">
              <label class="ins-label">Logo
                <select class="form-select" value={kit.logo.variant} on:change={(event) => (kit = { ...kit, logo: { ...kit.logo, variant: event.currentTarget.value as BrandKit["logo"]["variant"] } })}>
                  {#each BRAND_KIT_LOGO_VARIANTS as variant}<option value={variant}>{LOGO_LABELS[variant]}</option>{/each}
                </select>
              </label>
              <label class="ins-label">Posisi logo
                <select class="form-select" value={kit.logo.position || ""} on:change={(event) => (kit = { ...kit, logo: { ...kit.logo, position: (event.currentTarget.value || undefined) as BrandKit["logo"]["position"] } })}>
                  <option value="">Ikuti template</option>
                  {#each Object.entries(alignLabels) as [value, label]}<option {value}>{label}</option>{/each}
                </select>
              </label>
              <label class="ins-label">Ukuran logo
                <input class="form-control tabular-nums" type="number" min={BRAND_KIT_LIMITS.scaleMin} max={BRAND_KIT_LIMITS.scaleMax} step="0.1" placeholder="Ikuti template" value={kit.logo.scale ?? ""} on:input={(event) => setOptionalNumber("logo", event.currentTarget.value)} />
              </label>
            </div>
            {#if kit.logo.variant === "custom"}
              <div class="brand-kit-upload">
                {#if kit.logo.customUrl}<img src={kit.logo.customUrl} alt="Logo unggahan" />{/if}
                <label class="btn btn-outline-secondary">
                  <Icon name="upload" size={15} class="me-1" />{uploading === "logo" ? "Mengunggah…" : kit.logo.customUrl ? "Ganti logo" : "Unggah logo"}
                  <input class="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" disabled={!!uploading} on:change={(event) => upload(event, "logo")} />
                </label>
              </div>
              <p class="form-hint mb-0">Logo unggahan dipakai di video. Template gambar tetap memakai logo dari halaman Brand.</p>
            {/if}
          </fieldset>

          <fieldset class="brand-kit-group">
            <legend>Footer</legend>
            <div class="brand-kit-grid">
              <label class="ins-label">Jenis footer
                <select class="form-select" value={kit.footer.type} on:change={(event) => (kit = { ...kit, footer: { ...kit.footer, type: event.currentTarget.value as BrandKit["footer"]["type"] } })}>
                  {#each EDITORIAL_FOOTER_TYPES as type}<option value={type}>{FOOTER_LABELS[type]}</option>{/each}
                </select>
              </label>
              <label class="ins-label">Posisi footer
                <select class="form-select" value={kit.footer.align || ""} on:change={(event) => (kit = { ...kit, footer: { ...kit.footer, align: (event.currentTarget.value || undefined) as BrandKit["footer"]["align"] } })}>
                  <option value="">Ikuti template</option>
                  {#each Object.entries(alignLabels) as [value, label]}<option {value}>{label}</option>{/each}
                </select>
              </label>
              <label class="ins-label">Ukuran footer
                <input class="form-control tabular-nums" type="number" min={BRAND_KIT_LIMITS.scaleMin} max={BRAND_KIT_LIMITS.scaleMax} step="0.1" placeholder="Ikuti template" value={kit.footer.scale ?? ""} on:input={(event) => setOptionalNumber("footer", event.currentTarget.value)} />
              </label>
              <label class="ins-label">Teks footer
                <input class="form-control" type="text" maxlength={BRAND_KIT_LIMITS.footerTextMax} placeholder={data.brand?.instagram || "@akun"} value={kit.footer.text ?? ""} on:input={(event) => (kit = { ...kit, footer: { ...kit.footer, text: event.currentTarget.value } })} />
              </label>
            </div>
            {#if kit.footer.type === "custom"}
              <div class="brand-kit-upload">
                {#if kit.footer.customUrl}<img src={kit.footer.customUrl} alt="Footer unggahan" />{/if}
                <label class="btn btn-outline-secondary">
                  <Icon name="upload" size={15} class="me-1" />{uploading === "footer" ? "Mengunggah…" : kit.footer.customUrl ? "Ganti footer" : "Unggah footer"}
                  <input class="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" disabled={!!uploading} on:change={(event) => upload(event, "footer")} />
                </label>
              </div>
            {/if}
          </fieldset>

          <label class="form-check mb-0"><input class="form-check-input" type="checkbox" bind:checked={isDefault} /><span class="form-check-label">Jadikan brand kit default</span><span class="form-hint d-block">Brand kit default otomatis dipakai untuk setiap output baru (kecuali Music). Output yang sudah ada tidak berubah.</span></label>
        </div>

        <aside class="brand-kit-form__preview" aria-label="Contoh tampilan">
          <span class="ins-label">Contoh · Classic White</span>
          <div class="brand-kit-preview"><ScaledPreview baseWidth={240} ratio="4 / 5"><EditorialPreview input={previewInput} /></ScaledPreview></div>
          <BrandKitSwatches {kit} />
        </aside>
        {#if formError}<p class="text-danger small mb-0 brand-kit-form__error" role="alert">{formError}</p>{/if}
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-outline-secondary" on:click={() => (editorOpen = false)}>Batal</button>
        <button type="submit" class="btn btn-primary" disabled={saving || !!uploading}>{saving ? "Menyimpan…" : "Simpan brand kit"}</button>
      </div>
    </form>
  </dialog>
{/if}

{#if deleting}
  <dialog class="app-dialog" aria-labelledby="brand-kit-delete-title" use:modal={!!deleting} on:close={() => (deleting = null)}>
    <div class="modal-content">
      <div class="modal-header">
        <h2 class="modal-title" id="brand-kit-delete-title">Hapus brand kit?</h2>
        <button type="button" class="btn-close" aria-label="Tutup" on:click={() => (deleting = null)}></button>
      </div>
      <div class="modal-body">
        <p class="mb-0">“{deleting.name}” akan dihapus permanen. Output yang sudah memakai brand kit ini tidak berubah.</p>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-outline-secondary" on:click={() => (deleting = null)}>Batal</button>
        <button type="button" class="btn btn-danger" disabled={deleteBusy} on:click={confirmDelete}>{deleteBusy ? "Menghapus…" : "Hapus"}</button>
      </div>
    </div>
  </dialog>
{/if}

<style>
  .brand-kit-back { display: inline-flex; min-height: 2.75rem; align-items: center; gap: .35rem; color: var(--tblr-secondary-color); font-size: .8125rem; font-weight: 650; text-decoration: none; }
  .brand-kit-back:hover { color: var(--tblr-body-color); }
  /* Quiet destruction: secondary at rest, danger on hover or focus. */
  .brand-kit-delete { min-width: 2.75rem; min-height: 2.5rem; color: var(--tblr-secondary-color); }
  .brand-kit-delete:hover, .brand-kit-delete:focus-visible { color: var(--tblr-danger); }
  /* Header and footer stay put; only the fields scroll. */
  dialog form.modal-content.brand-kit-dialog__content { overflow: hidden; }
  .brand-kit-form { min-height: 0; overflow-y: auto; display: grid; grid-template-columns: minmax(0, 1fr) 15.5rem; gap: 1.25rem; align-items: start; }
  .brand-kit-form__fields { display: grid; gap: 1.25rem; min-width: 0; }
  .brand-kit-form__preview { position: sticky; top: 0; display: grid; gap: .6rem; min-width: 0; }
  .brand-kit-form__error { grid-column: 1 / -1; }
  .brand-kit-preview { overflow: hidden; border: 1px solid var(--tblr-border-color); border-radius: var(--tblr-border-radius-lg, .5rem); background: var(--tblr-bg-surface-secondary); pointer-events: none; }
  .brand-kit-group { display: grid; gap: .75rem; min-width: 0; margin: 0; padding: 0; border: 0; }
  .brand-kit-group legend { margin-bottom: .25rem; font-size: .8125rem; font-weight: 700; letter-spacing: .01em; }
  .brand-kit-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; }
  .brand-kit-upload { display: flex; align-items: center; gap: .75rem; }
  .brand-kit-upload img { max-width: 8rem; max-height: 2.75rem; padding: .25rem; border: 1px dashed var(--tblr-border-color-active); border-radius: var(--tblr-border-radius); background: var(--tblr-bg-surface-secondary); object-fit: contain; }
  @media (max-width: 767px) {
    .brand-kit-form { grid-template-columns: minmax(0, 1fr); }
    .brand-kit-form__preview { position: static; order: -1; grid-template-columns: 7.5rem minmax(0, 1fr); align-items: center; }
    .brand-kit-form__preview > .ins-label { grid-column: 1 / -1; }
  }
  @media (max-width: 420px) { .brand-kit-grid { grid-template-columns: minmax(0, 1fr); } }
</style>
