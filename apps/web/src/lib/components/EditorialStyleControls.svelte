<script lang="ts">
  import HexColorControl from "./HexColorControl.svelte";
  import { createEventDispatcher } from "svelte";
  import { EDITORIAL_FONT_OPTIONS, FOOTER_CHOICE_LABELS, type EditorialStyleOverrides } from "@mokusocial/template-engine";
  import { useWorkspaceBrand } from "$lib/workspace-brand";
  // A text footer without its own text shows the workspace brand's Instagram handle.
  const workspaceBrand = useWorkspaceBrand();

  export let value: EditorialStyleOverrides | Record<string, any> = {};
  export let source = "";
  export let sourceSuggestion = "";
  export let showSource = true;
  export let showCategory = true;
  export let showSummary = false;
  export let showEmphasis = false;
  export let showDecorations = false;
  export let showSourceInput = true;
  export let showLogo = true;
  /** Single image: typography for the "Oleh <nama>" byline. */
  export let showByline = false;
  /** Image templates: reels-style footer (socials, logo, text, upload, none). */
  export let showFooter = false;

  let footerUploading = false;
  let footerUploadError = "";
  async function uploadFooter(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    footerUploading = true;
    footerUploadError = "";
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("category", "footer");
      const response = await fetch("/api/branding/upload", { method: "POST", body: form });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || "Gagal mengunggah gambar footer.");
      value = { ...value, footerType: "custom", customFooterUrl: `/api/storage/${body.storageKey}` };
      dispatch("change", value as EditorialStyleOverrides);
    } catch (error) {
      footerUploadError = error instanceof Error ? error.message : "Gagal mengunggah gambar footer.";
    } finally {
      footerUploading = false;
      input.value = "";
    }
  }
  export let compact = false;
  export let adaptiveHeadline = false;

  const dispatch = createEventDispatcher<{ change: EditorialStyleOverrides; sourceChange: string; applySource: string }>();
  const defaults = {
    headline: { lineSpacing: 0, emphasisBackgroundEnabled: false, emphasisBackgroundColor: "#F1FF32", fontFamily: "inter", fontSize: 66, fontWeight: 700, color: "#FAF4E3", lineHeight: 1.1, letterSpacing: -0.8, textAlign: "left", autoFit: false },
    category: { backgroundEnabled: true, backgroundRadius: 0, fontFamily: "inter", fontSize: 24, fontWeight: 700, color: "#000000", backgroundColor: "#F1FF32", textAlign: "left" },
    summary: { fontFamily: "inter", fontSize: 24, fontWeight: 500, color: "#475569", lineHeight: 1.4, letterSpacing: 0, textAlign: "left", autoFit: false },
    source: { fontFamily: "inter", fontSize: 21, fontWeight: 500, color: "#FAF4E3", letterSpacing: 0, textAlign: "left" },
    byline: { fontFamily: "inter", fontSize: 26, fontWeight: 400, color: "#D5D0C3", letterSpacing: 0, textAlign: "left" },
  };

  function section(name: "headline" | "category" | "source" | "summary" | "byline", styles: typeof value): Record<string, any> {
    const overrides = (styles as any)?.[name] || {};
    return { ...defaults[name], ...Object.fromEntries(Object.entries(overrides).filter(([, item]) => item !== undefined)) };
  }

  $: headline = section("headline", value);
  $: category = section("category", value);
  $: summaryStyle = section("summary", value);
  $: sourceStyle = section("source", value);
  $: bylineStyle = section("byline", value);

  const categoryThemes = [
    { id: 'classic', name: 'Classic', color: '#151515', backgroundColor: '#F1FF32', backgroundEnabled: true, backgroundRadius: 8 },
    { id: 'red', name: 'Merah', color: '#FFFFFF', backgroundColor: '#A51D2D', backgroundEnabled: true, backgroundRadius: 0 },
    { id: 'dark', name: 'Gelap', color: '#FFFFFF', backgroundColor: '#151515', backgroundEnabled: true, backgroundRadius: 100 },
    { id: 'white', name: 'Putih', color: '#151515', backgroundColor: '#FFFFFF', backgroundEnabled: true, backgroundRadius: 8 },
    { id: 'paper', name: 'Kertas', color: '#44372A', backgroundColor: '#F2EDE3', backgroundEnabled: true, backgroundRadius: 0 },
    { id: 'plain', name: 'Tanpa latar', color: '#151515', backgroundColor: '#FFFFFF', backgroundEnabled: false, backgroundRadius: 0 },
  ];
  $: activeCategoryTheme = categoryThemes.find(theme =>
    category.color.toUpperCase() === theme.color &&
    category.backgroundEnabled === theme.backgroundEnabled &&
    (!theme.backgroundEnabled || (category.backgroundColor.toUpperCase() === theme.backgroundColor && category.backgroundRadius === theme.backgroundRadius))
  )?.id;

  function applyCategoryTheme(theme: typeof categoryThemes[number]) {
    const { id, name, ...styles } = theme;
    value = { ...value, category: { ...category, ...styles } };
    dispatch('change', value as EditorialStyleOverrides);
  }

  function setStyle(name: "headline" | "category" | "source" | "summary" | "byline", key: string, next: any) {
    const current = { ...((value as any)?.[name] || {}) };
    if (name === "headline" && key === "fontSize") current.autoFit = adaptiveHeadline;
    value = { ...value, [name]: { ...current, [key]: next } };
    dispatch("change", value as EditorialStyleOverrides);
  }

  function setTop(key: string, next: any) {
    value = { ...value, [key]: next };
    dispatch("change", value as EditorialStyleOverrides);
  }

  function reset() {
    value = {};
    dispatch("change", value as EditorialStyleOverrides);
  }
</script>

<div class="ins-stack esc">
  <div class="ins-heading">
    <div class="min-w-0">
      <h3>Tipografi</h3>
      <p class="form-hint">Atur tampilan tulisan tanpa mengubah isi.</p>
    </div>
    <button type="button" class="btn btn-sm btn-outline-secondary flex-shrink-0" on:click={reset}>Reset</button>
  </div>

  <div class="type-references" aria-label="Referensi tipografi">
    {#each [{name:'Editorial',font:'inter',weight:700,size:64},{name:'Ulasan',font:'georgia',weight:400,size:68},{name:'Poster',font:'inter',weight:900,size:82}] as preset}
      <button type="button" class="type-reference" on:click={() => { value = { ...value, headline: { ...headline, fontFamily:preset.font, fontWeight:preset.weight, fontSize:preset.size, autoFit:false } }; dispatch('change', value); }}><span style:font-family={preset.font === 'georgia' ? 'Georgia, serif' : 'Inter, sans-serif'} style:font-weight={preset.weight}>Aa</span>{preset.name}</button>
    {/each}
  </div>

  <details class="esc-section" open>
    <summary><span>Judul</span><small>Tipografi</small></summary>
    <div class="row g-3">
      <div class="col-sm-6">
        <label class="ins-label">Font
          <select aria-label="Font judul" class="form-select" value={headline.fontFamily} on:change={(event) => setStyle("headline", "fontFamily", event.currentTarget.value)}>
            {#each EDITORIAL_FONT_OPTIONS as font}<option value={font.id}>{font.label}</option>{/each}
          </select>
        </label>
      </div>
      {#if adaptiveHeadline}
        <div class="col-12">
          <label class="ins-label">
            <span class="ins-label-row"><span>Ukuran judul maksimum</span><span class="badge bg-secondary-lt tabular-nums">{Math.round(Number(headline.fontSize))}px</span></span>
            <input type="range" class="form-range" min="36" max="90" step="2" value={headline.fontSize} aria-label="Ukuran judul maksimum" on:input={(event) => setStyle("headline", "fontSize", Number(event.currentTarget.value))} />
            <span class="form-hint">Gambar mengecil lebih dulu. Judul hanya diperkecil otomatis jika ruang masih tidak cukup.</span>
          </label>
        </div>
      {:else}
        <div class="col-sm-6">
          <label class="ins-label">Ukuran (px)
            <input aria-label="Ukuran judul" type="number" class="form-control" min="10" max="140" step="1" value={headline.fontSize} on:input={(event) => setStyle("headline", "fontSize", Number(event.currentTarget.value))} />
          </label>
        </div>
      {/if}
      <div class="col-sm-6"><HexColorControl label="Warna judul" value={headline.color} on:change={e => setStyle('headline','color',e.detail)} /></div>
      {#if showEmphasis}
        <div class="col-sm-6">
          <HexColorControl label="Warna penekanan" value={(headline as any).emphasisColor || '#AD171C'} on:change={e => setStyle('headline','emphasisColor',e.detail)} />
          <p class="form-hint mt-1">Tulis **kata** pada judul untuk memberi teks tebal dan warna penekanan.</p>
        </div>
      {/if}
      {#if showDecorations}
        <div class="col-12">
          <label class="form-check mb-0"><input type="checkbox" class="form-check-input" checked={headline.emphasisBackgroundEnabled} on:change={e => setStyle('headline','emphasisBackgroundEnabled',e.currentTarget.checked)} /><span class="form-check-label">Background kotak pada penekanan</span></label>
        </div>
        {#if headline.emphasisBackgroundEnabled}
          <div class="col-12"><HexColorControl label="Warna background penekanan" value={headline.emphasisBackgroundColor} on:change={e => setStyle('headline','emphasisBackgroundColor',e.detail)} /></div>
        {/if}
      {/if}
      <div class="col-sm-6">
        <label class="ins-label">Ketebalan
          <select aria-label="Ketebalan judul" class="form-select" value={headline.fontWeight} on:change={(event) => setStyle("headline", "fontWeight", Number(event.currentTarget.value))}><option value={400}>Regular</option><option value={500}>Medium</option><option value={600}>Semibold</option><option value={700}>Bold</option><option value={800}>Extra bold</option><option value={900}>Black</option></select>
        </label>
      </div>
      {#if headline.fontFamily === 'lilita-one'}
        <div class="col-12"><p class="form-hint">Lilita One memiliki satu bobot asli. Bold memakai penebalan dari browser. Pilih Barlow Condensed untuk pilihan bobot asli Regular hingga Black.</p></div>
      {/if}
      <div class="col-12">
        <details class="ins-details">
          <summary>Lanjutan · jarak baris &amp; huruf</summary>
          <div>
            <label class="ins-label">
              <span class="ins-label-row"><span>Line height</span><span class="badge bg-secondary-lt tabular-nums">{Number(headline.lineHeight).toFixed(2)}</span></span>
              <input type="range" class="form-range" min="0.8" max="2" step="0.05" value={headline.lineHeight} aria-label="Line height judul" on:input={(event) => setStyle("headline", "lineHeight", Number(event.currentTarget.value))} />
            </label>
            {#if showDecorations}
              <label class="ins-label">Jarak antarbaris (+/− px)
                <input type="number" class="form-control" aria-label="Jarak antarbaris" min="-60" max="100" step="1" value={headline.lineSpacing} on:input={e => setStyle('headline','lineSpacing',Number(e.currentTarget.value))} />
                <span class="form-hint">Nilai minus merapatkan baris, nilai plus merenggangkan. Background tetap berada di belakang teks.</span>
              </label>
            {/if}
            <label class="ins-label">
              <span class="ins-label-row"><span>Jarak huruf</span><span class="badge bg-secondary-lt tabular-nums">{Number(headline.letterSpacing).toFixed(1)}px</span></span>
              <input type="range" class="form-range" min="-6" max="10" step="0.1" value={headline.letterSpacing} aria-label="Jarak huruf judul" on:input={(event) => setStyle("headline", "letterSpacing", Number(event.currentTarget.value))} />
            </label>
          </div>
        </details>
      </div>
      <div class="col-sm-6">
        <label class="ins-label">Perataan judul
          <select aria-label="Perataan judul" class="form-select" value={headline.textAlign} on:change={event => setStyle('headline','textAlign',event.currentTarget.value)}><option value="left">Kiri</option><option value="center">Tengah</option><option value="right">Kanan</option></select>
        </label>
      </div>
      {#if !adaptiveHeadline}
        <div class="col-12">
          <label class="form-check mb-0"><input type="checkbox" class="form-check-input" checked={!headline.autoFit} on:change={(event) => setStyle("headline", "autoFit", !event.currentTarget.checked)} /><span class="form-check-label">Gunakan ukuran judul persis seperti angka di atas</span></label>
        </div>
      {/if}
    </div>
  </details>

  {#if showSummary}
    <details class="esc-section">
      <summary><span>Isi / Ringkasan</span></summary>
      <div class="row g-3">
        <div class="col-6"><label class="ins-label">Ukuran isi<input aria-label="Ukuran isi" type="number" class="form-control" min="10" max="140" value={summaryStyle.fontSize} on:input={e => setStyle('summary','fontSize',Number(e.currentTarget.value))} /></label></div>
        <div class="col-6"><HexColorControl label="Warna isi" value={summaryStyle.color} on:change={e => setStyle('summary','color',e.detail)} /></div>
        <div class="col-6"><label class="ins-label">Perataan isi<select aria-label="Perataan isi" class="form-select" value={summaryStyle.textAlign} on:change={e => setStyle('summary','textAlign',e.currentTarget.value)}><option value="left">Kiri</option><option value="center">Tengah</option><option value="right">Kanan</option></select></label></div>
        <div class="col-6"><label class="ins-label">Jarak baris isi<input aria-label="Jarak baris isi" type="number" class="form-control" min="0.8" max="2" step="0.05" value={summaryStyle.lineHeight} on:input={e => setStyle('summary','lineHeight',Number(e.currentTarget.value))} /></label></div>
      </div>
    </details>
  {/if}

  {#if showCategory}
    <details class="esc-section">
      <summary><span>Kategori</span><small>Badge</small></summary>
      <div class="row g-3">
        {#if showDecorations}
          <div class="col-12">
            <fieldset class="min-w-0">
              <legend class="ins-title mb-2">Tema kategori <span class="fw-normal text-secondary">· {categoryThemes.find(theme => theme.id === activeCategoryTheme)?.name || 'Kustom'}</span></legend>
              <div class="category-themes">
                {#each categoryThemes as theme}
                  <button type="button" class="category-theme" aria-label={`Tema kategori ${theme.name}`} aria-pressed={activeCategoryTheme === theme.id} on:click={() => applyCategoryTheme(theme)}>
                    <span class="category-theme-sample"><span style:color={theme.color} style:background-color={theme.backgroundEnabled ? theme.backgroundColor : 'transparent'} style:border-radius={`${theme.backgroundRadius / 3}px`}>KATEGORI</span></span>
                    <span>{theme.name}</span>
                  </button>
                {/each}
              </div>
              <p class="form-hint mt-2">Tema mengatur warna dan bentuk. Sesuaikan lagi lewat kontrol di bawah.</p>
            </fieldset>
          </div>
        {/if}
        <div class="col-sm-6">
          <label class="ins-label">Font
            <select class="form-select" value={category.fontFamily} on:change={(event) => setStyle("category", "fontFamily", event.currentTarget.value)}>{#each EDITORIAL_FONT_OPTIONS as font}<option value={font.id}>{font.label}</option>{/each}</select>
          </label>
        </div>
        <div class="col-sm-6"><label class="ins-label">Ukuran (px)<input type="number" class="form-control" min="10" max="80" step="1" value={category.fontSize} on:input={(event) => setStyle("category", "fontSize", Number(event.currentTarget.value))} /></label></div>
        <div class="col-sm-6">
          <label class="ins-label">Ketebalan
            <select class="form-select" value={category.fontWeight} on:change={(event) => setStyle("category", "fontWeight", Number(event.currentTarget.value))}><option value={400}>Regular</option><option value={500}>Medium</option><option value={600}>Semibold</option><option value={700}>Bold</option><option value={800}>Extra bold</option><option value={900}>Black</option></select>
          </label>
        </div>
        <div class="col-sm-6"><HexColorControl label="Warna teks kategori" hexLabel="Kode warna kategori" value={category.color} on:change={e => setStyle('category','color',e.detail)} /></div>
        <div class="col-sm-6"><label class="ins-label">Perataan kategori<select aria-label="Perataan kategori" class="form-select" value={category.textAlign} on:change={e => setStyle('category','textAlign',e.currentTarget.value)}><option value="left">Kiri</option><option value="center">Tengah</option><option value="right">Kanan</option></select></label></div>
        {#if showDecorations}
          <div class="col-12"><label class="form-check mb-0"><input type="checkbox" class="form-check-input" checked={category.backgroundEnabled} on:change={e => setStyle('category','backgroundEnabled',e.currentTarget.checked)} /><span class="form-check-label">Pakai background kategori</span></label></div>
        {/if}
        {#if !showDecorations || category.backgroundEnabled}
          <div class="col-sm-6"><HexColorControl label="Warna latar kategori" value={category.backgroundColor} on:change={e => setStyle('category','backgroundColor',e.detail)} /></div>
          {#if showDecorations}
            <div class="col-sm-6"><label class="ins-label">Sudut kategori (px)<input type="number" class="form-control" min="0" max="100" step="1" aria-label="Sudut kategori" value={category.backgroundRadius} on:input={e => setStyle('category','backgroundRadius',Number(e.currentTarget.value))} /><span class="form-hint">0 untuk kotak; naikkan untuk sudut membulat.</span></label></div>
          {/if}
        {/if}
      </div>
    </details>
  {/if}

  {#if showSource}
    <details class="esc-section">
      <summary><span>Sumber &amp; Copyright</span><small>Kredit media</small></summary>
      <div class="ins-section">
        {#if showSourceInput}
          <label class="ins-label">Sumber Post / Copyright
            <input type="text" class="form-control" value={source} aria-label="Sumber Post atau Copyright" on:input={(event) => dispatch("sourceChange", event.currentTarget.value)} placeholder="© Pemilik karya / sumber media" />
          </label>
          {#if sourceSuggestion}
            <button type="button" class="btn btn-outline-secondary w-100 text-start ins-suggestion" on:click={() => dispatch("applySource", sourceSuggestion)}><span>Gunakan sumber terdeteksi: {sourceSuggestion}</span></button>
          {/if}
        {/if}
        <div class="row g-3">
          <div class="col-sm-6">
            <label class="ins-label">Font
              <select class="form-select" value={sourceStyle.fontFamily} on:change={(event) => setStyle("source", "fontFamily", event.currentTarget.value)}>{#each EDITORIAL_FONT_OPTIONS as font}<option value={font.id}>{font.label}</option>{/each}</select>
            </label>
          </div>
          <div class="col-sm-6"><label class="ins-label">Ukuran (px)<input type="number" class="form-control" min="10" max="60" step="1" value={sourceStyle.fontSize} on:input={(event) => setStyle("source", "fontSize", Number(event.currentTarget.value))} /></label></div>
          <div class="col-sm-6">
            <label class="ins-label">Ketebalan
              <select class="form-select" value={sourceStyle.fontWeight} on:change={(event) => setStyle("source", "fontWeight", Number(event.currentTarget.value))}><option value={400}>Regular</option><option value={500}>Medium</option><option value={600}>Semibold</option><option value={700}>Bold</option><option value={800}>Extra bold</option><option value={900}>Black</option></select>
            </label>
          </div>
          <div class="col-sm-6"><label class="ins-label">Perataan sumber<select aria-label="Perataan sumber" class="form-select" value={sourceStyle.textAlign} on:change={e => setStyle('source','textAlign',e.currentTarget.value)}><option value="left">Kiri</option><option value="center">Tengah</option><option value="right">Kanan</option></select></label></div>
          <div class="col-sm-6"><HexColorControl label="Warna sumber" value={sourceStyle.color} on:change={e => setStyle('source','color',e.detail)} /></div>
        </div>
      </div>
    </details>
  {/if}

  {#if showByline}
    <details class="esc-section">
      <summary><span>Byline</span><small>Oleh …</small></summary>
      <div class="row g-3">
        <div class="col-sm-6">
          <label class="ins-label">Font
            <select aria-label="Font byline" class="form-select" value={bylineStyle.fontFamily} on:change={(event) => setStyle("byline", "fontFamily", event.currentTarget.value)}>{#each EDITORIAL_FONT_OPTIONS as font}<option value={font.id}>{font.label}</option>{/each}</select>
          </label>
        </div>
        <div class="col-sm-6"><label class="ins-label">Ukuran (px)<input aria-label="Ukuran byline" type="number" class="form-control" min="10" max="60" step="1" value={bylineStyle.fontSize} on:input={(event) => setStyle("byline", "fontSize", Number(event.currentTarget.value))} /></label></div>
        <div class="col-sm-6">
          <label class="ins-label">Ketebalan awalan
            <select aria-label="Ketebalan byline" class="form-select" value={bylineStyle.fontWeight} on:change={(event) => setStyle("byline", "fontWeight", Number(event.currentTarget.value))}><option value={300}>Light</option><option value={400}>Regular</option><option value={500}>Medium</option><option value={600}>Semibold</option></select>
            <span class="form-hint">Nama penulis selalu tampil lebih tebal.</span>
          </label>
        </div>
        <div class="col-sm-6"><label class="ins-label">Perataan byline<select aria-label="Perataan byline" class="form-select" value={bylineStyle.textAlign} on:change={e => setStyle('byline','textAlign',e.currentTarget.value)}><option value="left">Kiri</option><option value="center">Tengah</option><option value="right">Kanan</option></select></label></div>
        <div class="col-sm-6"><HexColorControl label="Warna byline" value={bylineStyle.color} on:change={e => setStyle('byline','color',e.detail)} /></div>
      </div>
    </details>
  {/if}

  {#if showLogo}
    <div class="esc-group row g-3">
      <div class="col-12">
        <label class="ins-label">
          <span class="ins-label-row"><span>Ukuran logo</span><span class="badge bg-secondary-lt tabular-nums">{Math.round(Number(value.logoScale ?? 1) * 100)}%</span></span>
          <input type="range" class="form-range" min="0.4" max="1.8" step="0.05" value={value.logoScale ?? 1} aria-label="Ukuran logo" on:input={(event) => setTop("logoScale", Number(event.currentTarget.value))} />
        </label>
      </div>
      <div class="col-6">
        <label class="ins-label">Posisi logo
          <select class="form-select" value={value.logoPosition || "left"} aria-label="Posisi logo" on:change={(event) => setTop("logoPosition", event.currentTarget.value)}>{#if showByline}<option value="left">Kiri</option><option value="center">Tengah</option><option value="right">Kanan</option>{:else}<option value="left">Kiri atas</option><option value="center">Tengah atas</option><option value="right">Kanan atas</option>{/if}</select>
        </label>
      </div>
      <div class="col-6 d-flex align-items-end">
        <label class="form-check mb-0"><input type="checkbox" class="form-check-input" checked={value.logoVisible !== false} on:change={(event) => setTop("logoVisible", event.currentTarget.checked)} /><span class="form-check-label">Tampilkan logo</span></label>
      </div>
    </div>
  {/if}

  {#if showFooter}
    <!-- data-slot-control: the editor reveals and outlines this group when the preview's footer slot is selected. -->
    <div class="esc-group row g-3" data-slot-control="footer">
      <div class="col-12">
        <label class="ins-label">Footer
          <select aria-label="Isi footer" class="form-select" value={(value as any).footerType || ""} on:change={(event) => setTop("footerType", event.currentTarget.value || undefined)}>
            <option value="">Bawaan template</option>
            <option value="official-socials">{FOOTER_CHOICE_LABELS["official-socials"]}</option>
            <option value="logo-single">{FOOTER_CHOICE_LABELS["logo-single"]}</option>
            <option value="text">Teks</option>
            <option value="custom">Unggah gambar sendiri</option>
            <option value="none">Tanpa footer</option>
          </select>
        </label>
      </div>
      {#if (value as any).footerType === "text"}
        <div class="col-12">
          <label class="ins-label">Teks footer
            <input type="text" class="form-control" maxlength="60" value={(value as any).footerText ?? $workspaceBrand.instagram} on:input={(event) => setTop("footerText", event.currentTarget.value)} placeholder={$workspaceBrand.instagram || "@akun"} />
          </label>
        </div>
      {/if}
      {#if (value as any).footerType === "custom"}
        <div class="col-12 upload-box">
          {#if (value as any).customFooterUrl}<img src={(value as any).customFooterUrl} alt="Footer terpasang" class="footer-thumb" />{/if}
          <label class="btn btn-sm btn-outline-secondary mb-0">{footerUploading ? "Mengunggah…" : (value as any).customFooterUrl ? "Ganti gambar" : "Pilih gambar footer"}
            <input type="file" accept="image/png,image/webp,image/jpeg,image/svg+xml" class="visually-hidden" on:change={uploadFooter} disabled={footerUploading} />
          </label>
          <span class="form-hint">PNG transparan disarankan.</span>
          {#if footerUploadError}<p class="w-100 text-danger small mb-0" role="alert">{footerUploadError}</p>{/if}
        </div>
      {/if}
      {#if (value as any).footerType !== "none"}
        <div class="col-sm-6">
          <label class="ins-label">
            <span class="ins-label-row"><span>Ukuran footer</span><span class="badge bg-secondary-lt tabular-nums">{Math.round(Number((value as any).footerScale ?? 1) * 100)}%</span></span>
            <input type="range" class="form-range" min="0.4" max="1.8" step="0.05" value={(value as any).footerScale ?? 1} aria-label="Ukuran footer" on:input={(event) => setTop("footerScale", Number(event.currentTarget.value))} />
          </label>
        </div>
        <div class="col-sm-6">
          <label class="ins-label">Posisi footer
            <select aria-label="Posisi footer" class="form-select" value={(value as any).footerAlign || "center"} on:change={(event) => setTop("footerAlign", event.currentTarget.value)}><option value="left">Kiri</option><option value="center">Tengah</option><option value="right">Kanan</option></select>
          </label>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .esc { gap: 1rem; }
  /* Flat sections: a summary row with a bottom rule, body indented by the grid gutter only. */
  .esc-section > summary { display: flex; min-height: 2.75rem; align-items: center; justify-content: space-between; gap: .75rem; padding: .5rem 0; border-bottom: 1px solid var(--tblr-border-color); color: var(--tblr-body-color); font-size: .8125rem; font-weight: 700; cursor: pointer; list-style: none; }
  .esc-section > summary::-webkit-details-marker { display: none; }
  .esc-section > summary small { color: var(--tblr-secondary-color); font-size: .75rem; font-weight: 500; }
  .esc-section > :not(summary) { padding-top: .75rem; }
  .esc-section > .ins-section { padding-bottom: .25rem; }
  .esc-group { padding-top: .75rem; border-top: 1px solid var(--tblr-border-color); }
  .esc-group.row { margin-top: 0; }
  .esc fieldset { margin: 0; padding: 0; border: 0; }
  .esc legend { float: none; width: auto; font-size: .8125rem; }
  .footer-thumb { height: 1.5rem; max-width: 10rem; object-fit: contain; }

  .type-references { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .5rem; }
  .type-reference { display: grid; gap: .35rem; padding: .65rem .3rem; border: 1px solid var(--tblr-border-color); border-radius: .5rem; text-align: center; color: var(--tblr-body-color); background: var(--tblr-bg-surface-secondary); font-size: .75rem; font-weight: 600; cursor: pointer; }
  .type-reference span { font-size: 1.5rem; line-height: 1.1; }
  .type-reference:hover { border-color: var(--tblr-primary); }
  .type-reference:focus-visible { outline: 2px solid var(--tblr-primary); outline-offset: 2px; }

  .category-themes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .5rem; }
  .category-theme { display: grid; justify-items: center; gap: .35rem; min-width: 0; min-height: 44px; padding: .5rem; border: 1px solid var(--tblr-border-color); border-radius: .5rem; color: var(--tblr-body-color); background: var(--tblr-bg-surface); font-size: .75rem; font-weight: 600; cursor: pointer; }
  .category-theme:hover { border-color: var(--tblr-primary); }
  .category-theme[aria-pressed=true] { border-color: var(--tblr-body-color); outline: 1px solid var(--tblr-body-color); }
  .category-theme:focus-visible { outline: 2px solid var(--tblr-primary); outline-offset: 3px; }
  .category-theme-sample { display: flex; align-items: center; justify-content: center; width: 100%; min-height: 36px; background: #E8E5DF; border-radius: .25rem; }
  .category-theme-sample > span { padding: .3rem .45rem; font-size: 10px; font-weight: 700; }
</style>
