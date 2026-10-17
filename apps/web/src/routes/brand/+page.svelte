<script lang="ts">
  import { invalidateAll } from "$app/navigation";
  import { page } from "$app/stores";
  import Icon from "$lib/components/Icon.svelte";
  import HexColorControl from "$lib/components/HexColorControl.svelte";
  import EditorialPreview from "$lib/components/EditorialPreview.svelte";
  import ScaledPreview from "$lib/components/ScaledPreview.svelte";
  import { uploadBrandingImage } from "$lib/brand-kits";
  import {
    BRAND_LIMITS, brandGaps, brandSocialFooterHtml, getBuiltInTemplateDefaults, validateBrand,
    type WorkspaceBrand,
  } from "@mokusocial/template-engine";

  export let data: { savedBrand: WorkspaceBrand };

  let brand: WorkspaceBrand = { ...data.savedBrand };
  let saved = JSON.stringify(data.savedBrand);
  $: dirty = JSON.stringify(brand) !== saved;
  $: workspaceName = $page.data?.workspace?.name || brand.name || "workspace ini";
  $: gaps = brandGaps(brand);
  $: socialsPreview = brandSocialFooterHtml(brand, { fontSize: "14px", color: "currentColor", justify: "flex-start" });

  let saving = false;
  let uploading = "";
  let formError = "";
  let notice = "";

  type UrlKey = "primaryLogoUrl" | "secondaryLogoUrl" | "socialFooterUrl";
  const LOGO_SLOTS: Array<{ key: UrlKey; nameKey: "primaryLogoName" | "secondaryLogoName"; label: string; hint: string }> = [
    { key: "primaryLogoUrl", nameKey: "primaryLogoName", label: "Logo utama", hint: "Tampil di semua template (pilihan “Logo utama”)." },
    { key: "secondaryLogoUrl", nameKey: "secondaryLogoName", label: "Logo kedua (opsional)", hint: "Tampil di samping logo utama bila template memilih “Keduanya”." },
  ];
  const HANDLES: Array<{ key: "instagram" | "website" | "tiktok" | "youtube" | "x"; label: string; icon: string; placeholder: string }> = [
    { key: "instagram", label: "Instagram", icon: "instagram", placeholder: "@namamedia" },
    { key: "website", label: "Website", icon: "website", placeholder: "namamedia.com" },
    { key: "tiktok", label: "TikTok", icon: "tiktok", placeholder: "@namamedia" },
    { key: "youtube", label: "YouTube (opsional)", icon: "youtube", placeholder: "@namamedia" },
    { key: "x", label: "X (opsional)", icon: "x", placeholder: "@namamedia" },
  ];
  const COLORS: Array<{ key: "accent" | "ink" | "highlight"; label: string; hint: string; fallback: string }> = [
    { key: "highlight", label: "Warna sorotan", hint: "Badge kategori dan penanda.", fallback: "#F1FF32" },
    { key: "accent", label: "Warna aksen", hint: "Kata tebal di judul.", fallback: "#AD171C" },
    { key: "ink", label: "Warna tinta", hint: "Teks judul.", fallback: "#000000" },
  ];

  async function upload(event: Event, key: UrlKey) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    uploading = key;
    formError = "";
    try {
      const url = await uploadBrandingImage(file, key === "socialFooterUrl" ? "footer" : key === "secondaryLogoUrl" ? "logo-second" : "logo");
      brand = { ...brand, [key]: url };
    } catch (error) {
      formError = error instanceof Error ? error.message : "Gambar gagal diunggah.";
    } finally {
      uploading = "";
      input.value = "";
    }
  }

  async function save() {
    formError = validateBrand(brand) || "";
    if (formError) return;
    saving = true;
    notice = "";
    try {
      const response = await fetch("/api/brand", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ brand }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || payload.message || "Brand gagal disimpan.");
      brand = { ...payload.brand };
      saved = JSON.stringify(payload.brand);
      notice = "Brand disimpan. Render berikutnya memakai logo, akun dan teks ini.";
      // Previews everywhere read the brand from the layout.
      await invalidateAll();
    } catch (error) {
      formError = error instanceof Error ? error.message : "Brand gagal disimpan.";
    } finally {
      saving = false;
    }
  }

  // Previews: the Classic White image (main logo, social footer, category) and the single image (both logos, byline).
  const SAMPLE_IMAGE = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="720"><defs><linearGradient id="g" x2="1" y2="1"><stop offset="0" stop-color="#3D5C65"/><stop offset="1" stop-color="#BD9B74"/></linearGradient></defs><rect width="1080" height="720" fill="url(#g)"/><circle cx="760" cy="300" r="170" fill="#E9D8B4" opacity=".75"/></svg>');
  const classicStyle = (getBuiltInTemplateDefaults("mokultur-white-images").editorialStyle as Record<string, any>) || {};
  const singleStyle = (getBuiltInTemplateDefaults("mokultur-single-image").editorialStyle as Record<string, any>) || {};
  $: classicPreview = {
    design: "classic" as const, headline: "Cerita **di balik** layar", category: brand.category || "Kategori",
    source: "© Pemilik karya", imageUrl: SAMPLE_IMAGE, style: { ...classicStyle, footerType: "official-socials" },
    brand, logoUrl: brand.primaryLogoUrl, footerUrl: brand.socialFooterUrl,
  };
  $: singlePreview = {
    design: "single-image" as const, headline: "Judul berita **pilihan**", category: brand.tagline || "Berita",
    source: "© Pemilik karya", author: brand.byline, imageUrl: SAMPLE_IMAGE, style: { ...singleStyle, logoVariant: "dual" },
    brand, logoUrl: brand.primaryLogoUrl, logoAltUrl: brand.secondaryLogoUrl, footerUrl: brand.socialFooterUrl,
  };
</script>

<svelte:head><title>Brand · Mokusocial</title></svelte:head>

<div class="page-header mb-4">
  <h1 class="page-title">Brand</h1>
  <p class="text-muted-foreground mb-0">Logo, akun media sosial, dan teks yang dipakai setiap template untuk {workspaceName}. Bagian yang kosong tidak tampil di hasil render.</p>
</div>

{#if gaps.length}
  <div class="alert alert-warning brand-gaps" role="status">
    <Icon name="info" size={16} />
    <span>Belum diisi: {gaps.join(" dan ")}. Template tetap bisa dipakai, tetapi bagian itu tidak tampil.</span>
  </div>
{/if}

<form class="row g-3 align-items-start" on:submit|preventDefault={save} novalidate>
  <div class="col-lg-7 vstack gap-4">
    <section class="card" aria-labelledby="brand-logos">
      <div class="card-header"><h2 class="card-title" id="brand-logos">Logo</h2></div>
      <div class="card-body vstack gap-4">
        {#each LOGO_SLOTS as slot}
          {@const url = brand[slot.key]}
          <div class="brand-logo-row">
            <div class="brand-logo-thumbs" aria-hidden={!url}>
              {#if url}
                <span class="brand-thumb brand-thumb--light"><img src={url} alt={`${slot.label} di latar terang`} /></span>
                <span class="brand-thumb brand-thumb--dark"><img src={url} alt={`${slot.label} di latar gelap`} /></span>
              {:else}
                <span class="brand-thumb brand-thumb--empty">Belum ada</span>
              {/if}
            </div>
            <div class="min-w-0 vstack gap-2">
              <span class="form-label mb-0">{slot.label}</span>
              <span class="form-hint mt-0">{slot.hint} PNG transparan, WebP, atau SVG.</span>
              <div class="d-flex flex-wrap gap-2">
                <label class="btn btn-outline-secondary">
                  <Icon name="upload" size={15} class="me-1" />{uploading === slot.key ? "Mengunggah…" : url ? "Ganti" : "Unggah"}
                  <input class="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" disabled={!!uploading} on:change={(event) => upload(event, slot.key)} />
                </label>
                {#if url}<button type="button" class="btn btn-ghost-secondary" on:click={() => (brand = { ...brand, [slot.key]: "" })}>Hapus</button>{/if}
              </div>
              <label class="ins-label">Nama logo (teks alternatif)
                <input class="form-control" type="text" maxlength={BRAND_LIMITS.name} placeholder={slot.key === "primaryLogoUrl" ? workspaceName : "Nama program atau mitra"} bind:value={brand[slot.nameKey]} />
              </label>
            </div>
          </div>
        {/each}
      </div>
    </section>

    <section class="card" aria-labelledby="brand-socials">
      <div class="card-header"><h2 class="card-title" id="brand-socials">Akun media sosial</h2></div>
      <div class="card-body">
        <p class="form-hint mt-0">Dipakai di footer “Media sosial resmi” dan sebagai teks footer bawaan (Instagram).</p>
        <div class="row g-3">
          {#each HANDLES as handle}
            <div class="col-sm-6">
              <label class="ins-label" for={`brand-${handle.key}`}>{handle.label}</label>
              <div class="input-icon">
                <span class="input-icon-addon"><Icon name={handle.icon} size={16} /></span>
                <input id={`brand-${handle.key}`} class="form-control" type="text" maxlength={handle.key === "website" ? BRAND_LIMITS.website : BRAND_LIMITS.handle} placeholder={handle.placeholder} bind:value={brand[handle.key]} />
              </div>
            </div>
          {/each}
        </div>
      </div>
    </section>

    <section class="card" aria-labelledby="brand-footer">
      <div class="card-header"><h2 class="card-title" id="brand-footer">Footer media sosial</h2></div>
      <div class="card-body vstack gap-4">
        <p class="form-hint m-0">Tanpa gambar, footer dibuat otomatis dari akun di atas. Unggah gambar bila media punya desain footer sendiri.</p>
        {#if brand.socialFooterUrl}
          <div class="brand-footer-image"><img src={brand.socialFooterUrl} alt="Gambar footer media sosial" /></div>
        {:else if socialsPreview}
          <div class="brand-footer-auto" aria-label="Contoh footer otomatis">{@html socialsPreview}</div>
        {:else}
          <p class="text-muted-foreground small m-0">Isi minimal satu akun agar footer tampil.</p>
        {/if}
        <div class="d-flex flex-wrap gap-2">
          <label class="btn btn-outline-secondary">
            <Icon name="upload" size={15} class="me-1" />{uploading === "socialFooterUrl" ? "Mengunggah…" : brand.socialFooterUrl ? "Ganti gambar footer" : "Unggah gambar footer"}
            <input class="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" disabled={!!uploading} on:change={(event) => upload(event, "socialFooterUrl")} />
          </label>
          {#if brand.socialFooterUrl}<button type="button" class="btn btn-ghost-secondary" on:click={() => (brand = { ...brand, socialFooterUrl: "" })}>Pakai footer otomatis</button>{/if}
        </div>
      </div>
    </section>

    <section class="card" aria-labelledby="brand-texts">
      <div class="card-header"><h2 class="card-title" id="brand-texts">Teks brand</h2></div>
      <div class="card-body row g-3">
        <div class="col-sm-6">
          <label class="ins-label" for="brand-watermark">Watermark</label>
          <input id="brand-watermark" class="form-control text-uppercase" type="text" maxlength={BRAND_LIMITS.watermark} placeholder="NAMAMEDIA" bind:value={brand.watermark} />
          <span class="form-hint">Teks pengganti logo dan label seperti “… PERSPEKTIF”.</span>
        </div>
        <div class="col-sm-6">
          <label class="ins-label" for="brand-tagline">Tagline berita</label>
          <input id="brand-tagline" class="form-control" type="text" maxlength={BRAND_LIMITS.tagline} placeholder="NAMAMEDIA NEWS" bind:value={brand.tagline} />
          <span class="form-hint">Label berita di reels dan poster berita.</span>
        </div>
        <div class="col-sm-6">
          <label class="ins-label" for="brand-byline">Byline</label>
          <input id="brand-byline" class="form-control" type="text" maxlength={BRAND_LIMITS.byline} placeholder="Redaksi" bind:value={brand.byline} />
          <span class="form-hint">Penulis bawaan “Oleh …” pada gambar dari sumber otomatis.</span>
        </div>
        <div class="col-sm-6">
          <label class="ins-label" for="brand-category">Kategori utama</label>
          <input id="brand-category" class="form-control" type="text" maxlength={BRAND_LIMITS.category} placeholder="Contoh: Pop Culture" bind:value={brand.category} />
          <span class="form-hint">Kategori pertama di setiap caption, mis. “{brand.category || "Pop Culture"}, Anime”.</span>
        </div>
      </div>
    </section>

    <section class="card" aria-labelledby="brand-colors">
      <div class="card-header"><h2 class="card-title" id="brand-colors">Warna</h2></div>
      <div class="card-body">
        <p class="form-hint mt-0">Dipakai saat membuat brand kit dari brand dan sebagai pilihan warna di editor. Kosongkan untuk memakai warna template.</p>
        <div class="row g-3">
          {#each COLORS as color}
            <div class="col-sm-4 vstack gap-1">
              <HexColorControl label={color.label} value={brand[color.key] || color.fallback} on:change={(event) => (brand = { ...brand, [color.key]: event.detail })} />
              <span class="form-hint mt-0">{color.hint}{#if brand[color.key]} <button type="button" class="btn btn-link btn-sm p-0 align-baseline" on:click={() => (brand = { ...brand, [color.key]: "" })}>Kosongkan</button>{:else} Belum diatur.{/if}</span>
            </div>
          {/each}
        </div>
      </div>
    </section>

    <div class="brand-actions">
      {#if formError}<p class="text-danger small mb-0" role="alert">{formError}</p>{/if}
      {#if notice && !dirty}<p class="small mb-0 brand-saved" role="status"><Icon name="check" size={14} />{notice}</p>{/if}
      <button type="submit" class="btn btn-primary ms-auto" disabled={saving || !!uploading || !dirty}>{saving ? "Menyimpan…" : "Simpan brand"}</button>
    </div>
  </div>

  <aside class="col-lg-5 brand-preview" aria-label="Contoh tampilan">
    <div class="card">
      <div class="card-header"><h2 class="card-title">Contoh</h2></div>
      <div class="card-body">
        <div class="row g-2">
          <div class="col-6"><span class="ins-label">Classic White</span><div class="brand-preview-frame"><ScaledPreview baseWidth={240} ratio="4 / 5"><EditorialPreview input={classicPreview} /></ScaledPreview></div></div>
          <div class="col-6"><span class="ins-label">Single Image</span><div class="brand-preview-frame"><ScaledPreview baseWidth={240} ratio="4 / 5"><EditorialPreview input={singlePreview} /></ScaledPreview></div></div>
        </div>
        <p class="form-hint mb-0">Contoh memakai isi yang belum disimpan. Output yang sudah dirender tidak berubah sampai dirender ulang.</p>
      </div>
    </div>
  </aside>
</form>

<style>
  .min-w-0 { min-width: 0; }
  .brand-gaps { display: flex; align-items: center; gap: .5rem; }
  .brand-logo-row { display: grid; grid-template-columns: 10.5rem minmax(0, 1fr); gap: 1rem; align-items: start; }
  .brand-logo-thumbs { display: grid; gap: .4rem; }
  .brand-thumb { display: flex; height: 3.25rem; align-items: center; justify-content: center; padding: .4rem; border: 1px solid var(--tblr-border-color); border-radius: var(--tblr-border-radius); }
  .brand-thumb img { max-width: 100%; max-height: 100%; object-fit: contain; }
  .brand-thumb--light { background: #FFFFFF; }
  .brand-thumb--dark { background: #1A1916; }
  .brand-thumb--empty { height: 6.9rem; border-style: dashed; border-color: var(--tblr-border-color-active); color: var(--tblr-secondary-color); font-size: .8125rem; background: var(--tblr-bg-surface-secondary); }
  .brand-footer-image, .brand-footer-auto { display: flex; min-height: 2.75rem; align-items: center; padding: .5rem .75rem; border: 1px solid var(--tblr-border-color); border-radius: var(--tblr-border-radius); background: #FFFFFF; color: #000000; overflow-x: auto; }
  .brand-footer-image img { max-height: 1.75rem; max-width: 100%; object-fit: contain; }
  .brand-actions { position: sticky; bottom: 0; z-index: 2; display: flex; flex-wrap: wrap; align-items: center; gap: .75rem; padding: .75rem 0; background: var(--tblr-body-bg); border-top: 1px solid var(--tblr-border-color); }
  .brand-saved { display: inline-flex; align-items: center; gap: .35rem; color: var(--tblr-green); }
  .brand-preview { position: sticky; top: 1rem; }
  .brand-preview-frame { overflow: hidden; border: 1px solid var(--tblr-border-color); border-radius: var(--tblr-border-radius-lg, .5rem); background: var(--tblr-bg-surface-secondary); pointer-events: none; }
  @media (max-width: 991px) { .brand-preview { position: static; order: -1; } }
  @media (max-width: 520px) { .brand-logo-row { grid-template-columns: minmax(0, 1fr); } .brand-thumb--empty { height: 3.25rem; } }
</style>
