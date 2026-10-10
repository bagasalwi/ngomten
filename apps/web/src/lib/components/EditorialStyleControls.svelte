<script lang="ts">
  import HexColorControl from "./HexColorControl.svelte";
  import { createEventDispatcher } from "svelte";
  import { EDITORIAL_FONT_OPTIONS, type EditorialStyleOverrides } from "@mokusocial/template-engine";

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

  function section(name: "headline" | "category" | "source" | "summary" | "byline", styles: typeof value) {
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

<div class="space-y-3 text-xs">
  <div class="flex items-center justify-between gap-3">
    <div>
      <h3 class="font-bold text-neutral-900 dark:text-white">Tipografi</h3>
      <p class="mt-0.5 text-xs text-neutral-500 dark:text-slate-400">Atur tampilan tulisan tanpa mengubah isi.</p>
    </div>
    <button type="button" on:click={reset} class="min-h-11 px-3 rounded-lg border border-neutral-300 dark:border-white/20 font-semibold text-neutral-700 dark:text-slate-200 hover:border-black dark:hover:border-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black dark:focus-visible:outline-white">Reset</button>
  </div>

  <div class="grid grid-cols-3 gap-2" aria-label="Referensi tipografi">
    {#each [{name:'Editorial',font:'inter',weight:700,size:64},{name:'Ulasan',font:'georgia',weight:400,size:68},{name:'Poster',font:'inter',weight:900,size:82}] as preset}
      <button type="button" class="type-reference" on:click={() => { value = { ...value, headline: { ...headline, fontFamily:preset.font, fontWeight:preset.weight, fontSize:preset.size, autoFit:false } }; dispatch('change', value); }}><span style:font-family={preset.font === 'georgia' ? 'Georgia, serif' : 'Inter, sans-serif'} style:font-weight={preset.weight}>Aa</span>{preset.name}</button>
    {/each}
  </div>
  <details open>
    <summary class="min-h-11 flex cursor-pointer items-center justify-between gap-3 border-y border-neutral-100 py-3 font-semibold text-neutral-800 dark:border-white/10 dark:text-slate-200">
      <span>Judul</span><span class="text-xs font-normal text-neutral-500">Tipografi</span>
    </summary>
    <div class="grid grid-cols-1 gap-3 py-3 sm:grid-cols-2">
      <label class="space-y-1">Font
        <select aria-label="Font judul" value={headline.fontFamily} on:change={(event) => setStyle("headline", "fontFamily", event.currentTarget.value)} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 text-neutral-900 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white">
          {#each EDITORIAL_FONT_OPTIONS as font}<option value={font.id}>{font.label}</option>{/each}
        </select>
      </label>
      {#if adaptiveHeadline}
        <label class="space-y-1 sm:col-span-2">
          <span class="flex items-center justify-between gap-3">
            <span>Ukuran judul maksimum</span>
            <span class="font-mono font-bold text-neutral-900 dark:text-white">{Math.round(Number(headline.fontSize))}px</span>
          </span>
          <input type="range" min="36" max="90" step="2" value={headline.fontSize} aria-label="Ukuran judul maksimum" on:input={(event) => setStyle("headline", "fontSize", Number(event.currentTarget.value))} class="mt-2 w-full accent-black dark:accent-white" />
          <span class="block text-xs leading-relaxed text-neutral-500 dark:text-slate-400">Gambar mengecil lebih dulu. Judul hanya diperkecil otomatis jika ruang masih tidak cukup.</span>
        </label>
      {:else}
        <label class="space-y-1">Ukuran (px)
          <input aria-label="Ukuran judul" type="number" min="10" max="140" step="1" value={headline.fontSize} on:input={(event) => setStyle("headline", "fontSize", Number(event.currentTarget.value))} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 text-neutral-900 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white" />
        </label>
      {/if}
      <HexColorControl label="Warna judul" value={headline.color} on:change={e => setStyle('headline','color',e.detail)} />
      {#if showEmphasis}
        <div class="space-y-1"><HexColorControl label="Warna penekanan" value={(headline as any).emphasisColor || '#AD171C'} on:change={e => setStyle('headline','emphasisColor',e.detail)} /><p class="text-xs text-neutral-500">Tulis **kata** pada judul untuk memberi teks tebal dan warna penekanan.</p></div>
      {/if}
      {#if showDecorations}
        <label class="flex min-h-11 items-center gap-2 sm:col-span-2"><input type="checkbox" checked={headline.emphasisBackgroundEnabled} on:change={e => setStyle('headline','emphasisBackgroundEnabled',e.currentTarget.checked)} class="h-5 w-5 accent-black dark:accent-white" /> Background kotak pada penekanan</label>
        {#if headline.emphasisBackgroundEnabled}
          <div class="sm:col-span-2"><HexColorControl label="Warna background penekanan" value={headline.emphasisBackgroundColor} on:change={e => setStyle('headline','emphasisBackgroundColor',e.detail)} /></div>
        {/if}
      {/if}
      <label class="space-y-1">Ketebalan
        <select aria-label="Ketebalan judul" value={headline.fontWeight} on:change={(event) => setStyle("headline", "fontWeight", Number(event.currentTarget.value))} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 text-neutral-900 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white"><option value={400}>Regular</option><option value={500}>Medium</option><option value={600}>Semibold</option><option value={700}>Bold</option><option value={800}>Extra bold</option><option value={900}>Black</option></select>
      </label>
      {#if headline.fontFamily === 'lilita-one'}
        <p class="text-xs leading-relaxed text-neutral-600 dark:text-slate-300 sm:col-span-2">Lilita One memiliki satu bobot asli. Bold memakai penebalan dari browser. Pilih Barlow Condensed untuk pilihan bobot asli Regular hingga Black.</p>
      {/if}
      <details class="ins-details sm:col-span-2">
        <summary>Lanjutan · jarak baris &amp; huruf</summary>
        <div>
      <label class="space-y-1">Line height <span class="font-mono text-neutral-500">{Number(headline.lineHeight).toFixed(2)}</span>
        <input type="range" min="0.8" max="2" step="0.05" value={headline.lineHeight} aria-label="Line height judul" on:input={(event) => setStyle("headline", "lineHeight", Number(event.currentTarget.value))} class="mt-2 w-full accent-black dark:accent-white" />
      </label>
      {#if showDecorations}
        <label class="space-y-1">Jarak antarbaris (+/− px)
          <input type="number" aria-label="Jarak antarbaris" min="-60" max="100" step="1" value={headline.lineSpacing} on:input={e => setStyle('headline','lineSpacing',Number(e.currentTarget.value))} class="min-h-11 w-full rounded-lg border px-2 dark:bg-[#0B0D11]" />
          <span class="block text-xs text-neutral-500">Nilai minus merapatkan baris, nilai plus merenggangkan. Background tetap berada di belakang teks.</span>
        </label>
      {/if}
      <label class="space-y-1">Jarak huruf <span class="font-mono text-neutral-500">{Number(headline.letterSpacing).toFixed(1)}px</span>
        <input type="range" min="-6" max="10" step="0.1" value={headline.letterSpacing} aria-label="Jarak huruf judul" on:input={(event) => setStyle("headline", "letterSpacing", Number(event.currentTarget.value))} class="mt-2 w-full accent-black dark:accent-white" />
      </label>
        </div>
      </details>
      <label class="space-y-1">Perataan judul
        <select aria-label="Perataan judul" value={headline.textAlign} on:change={event => setStyle('headline','textAlign',event.currentTarget.value)} class="min-h-11 w-full rounded-lg border px-2 dark:bg-[#0B0D11]"><option value="left">Kiri</option><option value="center">Tengah</option><option value="right">Kanan</option></select>
      </label>
      {#if !adaptiveHeadline}
        <label class="flex min-h-11 items-center gap-2 sm:col-span-2"><input type="checkbox" checked={!headline.autoFit} on:change={(event) => setStyle("headline", "autoFit", !event.currentTarget.checked)} class="h-5 w-5 accent-black dark:accent-white" /> Gunakan ukuran judul persis seperti angka di atas</label>
      {/if}
    </div>
  </details>

  {#if showSummary}
  <details>
    <summary class="min-h-11 flex items-center border-b py-3 font-semibold">Isi / Ringkasan</summary>
    <div class="grid grid-cols-2 gap-3 py-3">
      <label>Ukuran isi<input aria-label="Ukuran isi" type="number" min="10" max="140" value={summaryStyle.fontSize} on:input={e => setStyle('summary','fontSize',Number(e.currentTarget.value))} class="mt-1 min-h-11 w-full rounded-lg border px-2 dark:bg-[#0B0D11]" /></label>
      <HexColorControl label="Warna isi" value={summaryStyle.color} on:change={e => setStyle('summary','color',e.detail)} />
      <label>Perataan isi<select aria-label="Perataan isi" value={summaryStyle.textAlign} on:change={e => setStyle('summary','textAlign',e.currentTarget.value)} class="mt-1 min-h-11 w-full rounded-lg border px-2 dark:bg-[#0B0D11]"><option value="left">Kiri</option><option value="center">Tengah</option><option value="right">Kanan</option></select></label>
      <label>Jarak baris isi<input aria-label="Jarak baris isi" type="number" min="0.8" max="2" step="0.05" value={summaryStyle.lineHeight} on:input={e => setStyle('summary','lineHeight',Number(e.currentTarget.value))} class="mt-1 min-h-11 w-full rounded-lg border px-2 dark:bg-[#0B0D11]" /></label>
    </div>
  </details>

  {/if}
  {#if showCategory}
  <details>
    <summary class="min-h-11 flex cursor-pointer items-center justify-between gap-3 border-b border-neutral-100 py-3 font-semibold text-neutral-800 dark:border-white/10 dark:text-slate-200"><span>Kategori</span><span class="text-xs font-normal text-neutral-500">Badge</span></summary>
    <div class="grid grid-cols-1 gap-3 py-3 sm:grid-cols-2">
      {#if showDecorations}
        <fieldset class="min-w-0 sm:col-span-2">
          <legend class="mb-2 font-semibold">Tema kategori <span class="font-normal text-neutral-500">· {categoryThemes.find(theme => theme.id === activeCategoryTheme)?.name || 'Kustom'}</span></legend>
          <div class="category-themes">
            {#each categoryThemes as theme}
              <button type="button" class="category-theme" aria-label={`Tema kategori ${theme.name}`} aria-pressed={activeCategoryTheme === theme.id} on:click={() => applyCategoryTheme(theme)}>
                <span class="category-theme-sample"><span style:color={theme.color} style:background-color={theme.backgroundEnabled ? theme.backgroundColor : 'transparent'} style:border-radius={`${theme.backgroundRadius / 3}px`}>KATEGORI</span></span>
                <span>{theme.name}</span>
              </button>
            {/each}
          </div>
          <p class="mt-2 text-xs text-neutral-500">Tema mengatur warna dan bentuk. Sesuaikan lagi lewat kontrol di bawah.</p>
        </fieldset>
      {/if}
      <label class="space-y-1">Font
        <select value={category.fontFamily} on:change={(event) => setStyle("category", "fontFamily", event.currentTarget.value)} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white">{#each EDITORIAL_FONT_OPTIONS as font}<option value={font.id}>{font.label}</option>{/each}</select>
      </label>
      <label class="space-y-1">Ukuran (px)<input type="number" min="10" max="80" step="1" value={category.fontSize} on:input={(event) => setStyle("category", "fontSize", Number(event.currentTarget.value))} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white" /></label>
      <label class="space-y-1">Ketebalan
        <select value={category.fontWeight} on:change={(event) => setStyle("category", "fontWeight", Number(event.currentTarget.value))} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white"><option value={400}>Regular</option><option value={500}>Medium</option><option value={600}>Semibold</option><option value={700}>Bold</option><option value={800}>Extra bold</option><option value={900}>Black</option></select>
      </label>
      <HexColorControl label="Warna teks kategori" hexLabel="Kode warna kategori" value={category.color} on:change={e => setStyle('category','color',e.detail)} />
      <label class="space-y-1">Perataan kategori<select aria-label="Perataan kategori" value={category.textAlign} on:change={e => setStyle('category','textAlign',e.currentTarget.value)} class="min-h-11 w-full rounded-lg border px-2 dark:bg-[#0B0D11]"><option value="left">Kiri</option><option value="center">Tengah</option><option value="right">Kanan</option></select></label>
      {#if showDecorations}
        <label class="flex min-h-11 items-center gap-2 sm:col-span-2"><input type="checkbox" checked={category.backgroundEnabled} on:change={e => setStyle('category','backgroundEnabled',e.currentTarget.checked)} class="h-5 w-5 accent-black dark:accent-white" /> Pakai background kategori</label>
      {/if}
      {#if !showDecorations || category.backgroundEnabled}
      <HexColorControl label="Warna latar kategori" value={category.backgroundColor} on:change={e => setStyle('category','backgroundColor',e.detail)} />
        {#if showDecorations}
          <label class="space-y-1">Sudut kategori (px)<input type="number" min="0" max="100" step="1" aria-label="Sudut kategori" value={category.backgroundRadius} on:input={e => setStyle('category','backgroundRadius',Number(e.currentTarget.value))} class="min-h-11 w-full rounded-lg border px-2 dark:bg-[#0B0D11]" /><span class="block text-xs text-neutral-500">0 untuk kotak; naikkan untuk sudut membulat.</span></label>
        {/if}
      {/if}
    </div>
  </details>

  {/if}
  {#if showSource}
    <details>
      <summary class="min-h-11 flex cursor-pointer items-center justify-between gap-3 border-b border-neutral-100 py-3 font-semibold text-neutral-800 dark:border-white/10 dark:text-slate-200"><span>Sumber & Copyright</span><span class="text-xs font-normal text-neutral-500">Kredit media</span></summary>
      <div class="space-y-3 py-3">
        {#if showSourceInput}
          <label class="space-y-1">Sumber Post / Copyright
            <input type="text" value={source} aria-label="Sumber Post atau Copyright" on:input={(event) => dispatch("sourceChange", event.currentTarget.value)} placeholder="© Pemilik karya / sumber media" class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 text-neutral-900 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white" />
          </label>
          {#if sourceSuggestion}
            <button type="button" on:click={() => dispatch("applySource", sourceSuggestion)} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-neutral-50 px-3 text-left text-xs text-neutral-800 hover:border-black dark:border-white/20 dark:bg-white/5 dark:text-slate-200 dark:hover:border-white">Gunakan sumber terdeteksi: {sourceSuggestion}</button>
          {/if}
        {/if}
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label class="space-y-1">Font
            <select value={sourceStyle.fontFamily} on:change={(event) => setStyle("source", "fontFamily", event.currentTarget.value)} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white">{#each EDITORIAL_FONT_OPTIONS as font}<option value={font.id}>{font.label}</option>{/each}</select>
          </label>
          <label class="space-y-1">Ukuran (px)<input type="number" min="10" max="60" step="1" value={sourceStyle.fontSize} on:input={(event) => setStyle("source", "fontSize", Number(event.currentTarget.value))} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white" /></label>
          <label class="space-y-1">Ketebalan
            <select value={sourceStyle.fontWeight} on:change={(event) => setStyle("source", "fontWeight", Number(event.currentTarget.value))} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white"><option value={400}>Regular</option><option value={500}>Medium</option><option value={600}>Semibold</option><option value={700}>Bold</option><option value={800}>Extra bold</option><option value={900}>Black</option></select>
          </label>
          <label class="space-y-1">Perataan sumber<select aria-label="Perataan sumber" value={sourceStyle.textAlign} on:change={e => setStyle('source','textAlign',e.currentTarget.value)} class="min-h-11 w-full rounded-lg border px-2 dark:bg-[#0B0D11]"><option value="left">Kiri</option><option value="center">Tengah</option><option value="right">Kanan</option></select></label>
          <HexColorControl label="Warna sumber" value={sourceStyle.color} on:change={e => setStyle('source','color',e.detail)} />
        </div>
      </div>
    </details>
  {/if}

  {#if showByline}
    <details>
      <summary class="min-h-11 flex cursor-pointer items-center justify-between gap-3 border-b border-neutral-100 py-3 font-semibold text-neutral-800 dark:border-white/10 dark:text-slate-200"><span>Byline</span><span class="text-xs font-normal text-neutral-500">Oleh …</span></summary>
      <div class="grid grid-cols-1 gap-3 py-3 sm:grid-cols-2">
        <label class="space-y-1">Font
          <select aria-label="Font byline" value={bylineStyle.fontFamily} on:change={(event) => setStyle("byline", "fontFamily", event.currentTarget.value)} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white">{#each EDITORIAL_FONT_OPTIONS as font}<option value={font.id}>{font.label}</option>{/each}</select>
        </label>
        <label class="space-y-1">Ukuran (px)<input aria-label="Ukuran byline" type="number" min="10" max="60" step="1" value={bylineStyle.fontSize} on:input={(event) => setStyle("byline", "fontSize", Number(event.currentTarget.value))} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white" /></label>
        <label class="space-y-1">Ketebalan awalan
          <select aria-label="Ketebalan byline" value={bylineStyle.fontWeight} on:change={(event) => setStyle("byline", "fontWeight", Number(event.currentTarget.value))} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white"><option value={300}>Light</option><option value={400}>Regular</option><option value={500}>Medium</option><option value={600}>Semibold</option></select>
          <span class="block text-xs text-neutral-500">Nama penulis selalu tampil lebih tebal.</span>
        </label>
        <label class="space-y-1">Perataan byline<select aria-label="Perataan byline" value={bylineStyle.textAlign} on:change={e => setStyle('byline','textAlign',e.currentTarget.value)} class="min-h-11 w-full rounded-lg border px-2 dark:bg-[#0B0D11]"><option value="left">Kiri</option><option value="center">Tengah</option><option value="right">Kanan</option></select></label>
        <HexColorControl label="Warna byline" value={bylineStyle.color} on:change={e => setStyle('byline','color',e.detail)} />
      </div>
    </details>
  {/if}

  {#if showLogo}
    <div class="grid grid-cols-1 gap-3 border-t border-neutral-100 pt-3 dark:border-white/10 sm:grid-cols-3">
      <label class="space-y-1">Ukuran logo <span class="font-mono text-neutral-500">{Math.round(Number(value.logoScale ?? 1) * 100)}%</span>
        <input type="range" min="0.4" max="1.8" step="0.05" value={value.logoScale ?? 1} aria-label="Ukuran logo" on:input={(event) => setTop("logoScale", Number(event.currentTarget.value))} class="mt-2 w-full accent-black dark:accent-white" />
      </label>
      <label class="space-y-1">Posisi logo
        <select value={value.logoPosition || "left"} aria-label="Posisi logo" on:change={(event) => setTop("logoPosition", event.currentTarget.value)} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 text-neutral-900 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white">{#if showByline}<option value="left">Kiri</option><option value="center">Tengah</option><option value="right">Kanan</option>{:else}<option value="left">Kiri atas</option><option value="center">Tengah atas</option><option value="right">Kanan atas</option>{/if}</select>
      </label>
      <label class="flex min-h-11 items-center gap-2"><input type="checkbox" checked={value.logoVisible !== false} on:change={(event) => setTop("logoVisible", event.currentTarget.checked)} class="h-5 w-5 accent-black dark:accent-white" /> Tampilkan logo</label>
    </div>
  {/if}
  {#if showFooter}
    <div class="grid grid-cols-1 gap-3 border-t border-neutral-100 pt-3 dark:border-white/10 sm:grid-cols-2">
      <label class="space-y-1 sm:col-span-2">Footer
        <select aria-label="Isi footer" value={(value as any).footerType || ""} on:change={(event) => setTop("footerType", event.currentTarget.value || undefined)} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 text-neutral-900 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white">
          <option value="">Bawaan template</option>
          <option value="official-socials">Gambar media sosial resmi</option>
          <option value="logo-single">Logo Mokultur</option>
          <option value="text">Teks</option>
          <option value="custom">Unggah gambar sendiri</option>
          <option value="none">Tanpa footer</option>
        </select>
      </label>
      {#if (value as any).footerType === "text"}
        <label class="space-y-1 sm:col-span-2">Teks footer
          <input type="text" maxlength="60" value={(value as any).footerText ?? "@mokultur"} on:input={(event) => setTop("footerText", event.currentTarget.value)} placeholder="@mokultur" class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 text-neutral-900 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white" />
        </label>
      {/if}
      {#if (value as any).footerType === "custom"}
        <div class="flex flex-wrap items-center gap-2 sm:col-span-2">
          {#if (value as any).customFooterUrl}<img src={(value as any).customFooterUrl} alt="Footer terpasang" class="h-6 max-w-[160px] object-contain" />{/if}
          <label class="ins-mini-button cursor-pointer">{footerUploading ? "Mengunggah…" : (value as any).customFooterUrl ? "Ganti gambar" : "Pilih gambar footer"}
            <input type="file" accept="image/png,image/webp,image/jpeg,image/svg+xml" class="sr-only" on:change={uploadFooter} disabled={footerUploading} />
          </label>
          <span class="text-xs text-neutral-500">PNG transparan disarankan.</span>
          {#if footerUploadError}<p class="w-full text-xs text-red-700" role="alert">{footerUploadError}</p>{/if}
        </div>
      {/if}
      {#if (value as any).footerType !== "none"}
        <label class="space-y-1">Ukuran footer <span class="font-mono text-neutral-500">{Math.round(Number((value as any).footerScale ?? 1) * 100)}%</span>
          <input type="range" min="0.4" max="1.8" step="0.05" value={(value as any).footerScale ?? 1} aria-label="Ukuran footer" on:input={(event) => setTop("footerScale", Number(event.currentTarget.value))} class="mt-2 w-full accent-black dark:accent-white" />
        </label>
        <label class="space-y-1">Posisi footer
          <select aria-label="Posisi footer" value={(value as any).footerAlign || "center"} on:change={(event) => setTop("footerAlign", event.currentTarget.value)} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 text-neutral-900 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white"><option value="left">Kiri</option><option value="center">Tengah</option><option value="right">Kanan</option></select>
        </label>
      {/if}
    </div>
  {/if}
</div>

<style>
.category-themes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .5rem; }
.category-theme { display: grid; justify-items: center; gap: .35rem; min-width: 0; min-height: 44px; padding: .5rem; border: 1px solid var(--dashboard-line); border-radius: .5rem; color: var(--dashboard-ink); background: var(--dashboard-surface); }
.category-theme:hover { border-color: var(--dashboard-accent); }
.category-theme[aria-pressed=true] { border-color: var(--dashboard-ink); outline: 1px solid var(--dashboard-ink); }
.category-theme:focus-visible { outline: 2px solid var(--dashboard-accent); outline-offset: 3px; }
.category-theme-sample { display: flex; align-items: center; justify-content: center; width: 100%; min-height: 36px; background: #E8E5DF; border-radius: .25rem; }
.category-theme-sample > span { padding: .3rem .45rem; font-size: 10px; font-weight: 700; }
.type-reference { display: grid; gap: .35rem; padding: .65rem .3rem; border: 1px solid var(--dashboard-line); border-radius: .5rem; text-align: center; color: var(--dashboard-ink); background: var(--dashboard-surface-alt); }
.type-reference span { font-size: 1.5rem; line-height: 1.1; }
.type-reference:hover { border-color: var(--dashboard-accent); }
.type-reference:focus-visible { outline: 2px solid var(--dashboard-accent); outline-offset: 2px; }
</style>
