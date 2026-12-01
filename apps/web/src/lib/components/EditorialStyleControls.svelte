<script lang="ts">
  import Icon from "./Icon.svelte";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { ui } from "$lib/ui-classes";
  import HexColorControl from "./HexColorControl.svelte";
  import EditorialFooterControls from "./EditorialFooterControls.svelte";
  import { createEventDispatcher } from "svelte";
  import { EDITORIAL_FONT_OPTIONS, LOGO_CHOICE_LABELS, type EditorialStyleOverrides } from "@mokusocial/template-engine";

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
  /** "Tampilkan logo": off where the design's own Logo choice already has "Tanpa logo" (Kutipan, Judul Foto). */
  export let showLogoToggle = true;
  /** "Posisi logo": off where the design has its own (Kutipan Card, Tweet). */
  export let showLogoPosition = true;
  /** Classic White header: which brand logos, and the carousel icon. */
  export let classicHeader = false;
  /** Single image: typography for the "Oleh <nama>" byline. */
  export let showByline = false;
  /** Image templates: reels-style footer (socials, logo, text, upload, none). */
  export let showFooter = false;

  export let adaptiveHeadline = false;
  /** Only the title's fields, without headings or other sections: the title card's "Opsi lanjutan". */
  export let headlineOnly = false;
  /** False where the title card carries the title's fields already (carousel "Opsi lanjutan"). */
  export let showHeadline = true;
  /** False where the title field itself has "Ukuran pas otomatis" and the size slider: one control for one value. */
  export let showHeadlineSize = true;
  /** The second text's font and weight too (designs that draw them from the style: clean, Mokultur kit). */
  export let summaryFont = false;
  /** A design's own starting values per text (clean, Mokultur kit), shown until a person changes one. */
  export let baseStyles: Partial<Record<"headline" | "category" | "source" | "summary" | "byline", Record<string, any>>> = {};

  const dispatch = createEventDispatcher<{ change: EditorialStyleOverrides; sourceChange: string; applySource: string }>();
  const defaults = {
    headline: { lineSpacing: 0, emphasisBackgroundEnabled: false, emphasisBackgroundColor: "#F1FF32", fontFamily: "inter", fontSize: 66, fontWeight: 700, color: "#FAF4E3", lineHeight: 1.1, letterSpacing: -0.8, textAlign: "left", autoFit: false },
    category: { backgroundEnabled: true, backgroundRadius: 0, fontFamily: "inter", fontSize: 24, fontWeight: 700, color: "#000000", backgroundColor: "#F1FF32", textAlign: "left" },
    summary: { fontFamily: "inter", fontSize: 24, fontWeight: 500, color: "#475569", lineHeight: 1.4, letterSpacing: 0, textAlign: "left", autoFit: false },
    source: { fontFamily: "inter", fontSize: 21, fontWeight: 500, color: "#FAF4E3", letterSpacing: 0, textAlign: "left" },
    byline: { fontFamily: "inter", fontSize: 26, fontWeight: 400, color: "#D5D0C3", letterSpacing: 0, textAlign: "left" },
  };

  function section(name: "headline" | "category" | "source" | "summary" | "byline", styles: typeof value, _base: typeof baseStyles = baseStyles): Record<string, any> {
    const overrides = (styles as any)?.[name] || {};
    return { ...defaults[name], ...(_base[name] || {}), ...Object.fromEntries(Object.entries(overrides).filter(([, item]) => item !== undefined)) };
  }

  $: headline = section("headline", value, baseStyles);
  $: category = section("category", value, baseStyles);
  $: summaryStyle = section("summary", value, baseStyles);
  $: sourceStyle = section("source", value, baseStyles);
  $: bylineStyle = section("byline", value, baseStyles);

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

{#snippet headlineFields()}
    <div class="grid grid-cols-12 gap-x-2 gap-y-2">
      <div class="col-span-6">
        <label class="ins-label">Font
          <select aria-label="Font judul" class="{ui.select}" value={headline.fontFamily} on:change={(event) => setStyle("headline", "fontFamily", event.currentTarget.value)}>
            {#each EDITORIAL_FONT_OPTIONS as font}<option value={font.id}>{font.label}</option>{/each}
          </select>
        </label>
      </div>
      {#if adaptiveHeadline}
        <div class="col-span-12">
          <label class="ins-label">
            <span class="ins-label-row"><span>Ukuran judul maksimum</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(Number(headline.fontSize))}px</span></span>
            <input type="range" class="{ui.range}" min="36" max="90" step="2" value={headline.fontSize} aria-label="Ukuran judul maksimum" on:input={(event) => setStyle("headline", "fontSize", Number(event.currentTarget.value))} />
            <span class="text-muted-foreground text-xs">Gambar mengecil lebih dulu. Judul hanya diperkecil otomatis jika ruang masih tidak cukup.</span>
          </label>
        </div>
      {:else if showHeadlineSize}
        <div class="col-span-6">
          <label class="ins-label">Ukuran (px)
            <input aria-label="Ukuran judul" type="number" class="{ui.input}" min="10" max="140" step="1" value={headline.fontSize} on:input={(event) => setStyle("headline", "fontSize", Number(event.currentTarget.value))} />
          </label>
        </div>
      {/if}
      <div class="col-span-6"><HexColorControl label="Warna judul" value={headline.color} on:change={e => setStyle('headline','color',e.detail)} /></div>
      {#if showEmphasis}
        <div class="col-span-6">
          <HexColorControl label="Warna penekanan" value={(headline as any).emphasisColor || '#AD171C'} on:change={e => setStyle('headline','emphasisColor',e.detail)} />
          <p class="text-muted-foreground text-xs mt-1">Tulis **kata** pada judul untuk memberi teks tebal dan warna penekanan.</p>
        </div>
      {/if}
      {#if showDecorations}
        <div class="col-span-12">
          <label class="ins-check"><input type="checkbox" checked={headline.emphasisBackgroundEnabled} on:change={e => setStyle('headline','emphasisBackgroundEnabled',e.currentTarget.checked)} />Latar kotak pada penekanan</label>
        </div>
        {#if headline.emphasisBackgroundEnabled}
          <div class="col-span-12"><HexColorControl label="Warna background penekanan" value={headline.emphasisBackgroundColor} on:change={e => setStyle('headline','emphasisBackgroundColor',e.detail)} /></div>
        {/if}
      {/if}
      <div class="col-span-6">
        <label class="ins-label">Ketebalan
          <select aria-label="Ketebalan judul" class="{ui.select}" value={headline.fontWeight} on:change={(event) => setStyle("headline", "fontWeight", Number(event.currentTarget.value))}><option value={400}>Regular</option><option value={500}>Medium</option><option value={600}>Semibold</option><option value={700}>Bold</option><option value={800}>Extra bold</option><option value={900}>Black</option></select>
        </label>
      </div>
      <div class="col-span-6">
        <label class="ins-label">Ketebalan kata tebal
          <select aria-label="Ketebalan kata tebal" class="{ui.select}" value={String((headline as any).emphasisWeight ?? "auto")} on:change={(event) => setStyle("headline", "emphasisWeight", event.currentTarget.value === "auto" ? "auto" : Number(event.currentTarget.value))}><option value="auto">Otomatis</option><option value="500">Medium</option><option value="600">Semibold</option><option value="700">Bold</option><option value="800">Extra bold</option><option value="900">Black</option></select>
        </label>
      </div>
      <p class="text-muted-foreground col-span-12 -mt-2 text-xs">Untuk kata yang ditulis **seperti ini**. Otomatis: satu tingkat di atas judul (Regular → Medium).</p>
      {#if headline.fontFamily === 'lilita-one'}
        <div class="col-span-12"><p class="text-muted-foreground text-xs">Lilita One memiliki satu bobot asli. Bold memakai penebalan dari browser. Pilih Barlow Condensed untuk pilihan bobot asli Regular hingga Black.</p></div>
      {/if}
      <div class="col-span-12">
        <details class="ins-details">
          <summary>Lanjutan · jarak baris &amp; huruf</summary>
          <div>
            <label class="ins-label">
              <span class="ins-label-row"><span>Jarak baris</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Number(headline.lineHeight).toFixed(2)}</span></span>
              <input type="range" class="{ui.range}" min="0.8" max="2" step="0.05" value={headline.lineHeight} aria-label="Jarak baris judul" on:input={(event) => setStyle("headline", "lineHeight", Number(event.currentTarget.value))} />
            </label>
            {#if showDecorations}
              <label class="ins-label">Jarak antarbaris (+/− px)
                <input type="number" class="{ui.input}" aria-label="Jarak antarbaris" min="-60" max="100" step="1" value={headline.lineSpacing} on:input={e => setStyle('headline','lineSpacing',Number(e.currentTarget.value))} />
                <span class="text-muted-foreground text-xs">Nilai minus merapatkan baris, nilai plus merenggangkan. Background tetap berada di belakang teks.</span>
              </label>
            {/if}
            <label class="ins-label">
              <span class="ins-label-row"><span>Jarak huruf</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Number(headline.letterSpacing).toFixed(1)}px</span></span>
              <input type="range" class="{ui.range}" min="-6" max="10" step="0.1" value={headline.letterSpacing} aria-label="Jarak huruf judul" on:input={(event) => setStyle("headline", "letterSpacing", Number(event.currentTarget.value))} />
            </label>
          </div>
        </details>
      </div>
      <div class="col-span-6">
        <label class="ins-label">Perataan judul
          <select aria-label="Perataan judul" class="{ui.select}" value={headline.textAlign} on:change={event => setStyle('headline','textAlign',event.currentTarget.value)}><option value="left">Kiri</option><option value="center">Tengah</option><option value="right">Kanan</option></select>
        </label>
      </div>
      {#if !adaptiveHeadline && showHeadlineSize}
        <div class="col-span-12">
          <label class="ins-check"><input type="checkbox" checked={!headline.autoFit} on:change={(event) => setStyle("headline", "autoFit", !event.currentTarget.checked)} />Gunakan ukuran judul persis seperti angka di atas</label>
        </div>
      {/if}
    </div>
{/snippet}

<div class="ins-stack esc">
  {#if !headlineOnly}
  <div class="ins-heading">
    <div class="min-w-0">
      <h3>Tipografi</h3>
      <p class="text-muted-foreground text-xs">Atur tampilan tulisan tanpa mengubah isi.</p>
    </div>
    <button type="button" class={buttonVariants({ variant: "outline", size: "sm", class: "shrink-0" })} on:click={reset}><Icon name="refresh" size={13} />Reset</button>
  </div>

  <div class="type-references" data-task="judul" data-task-adv aria-label="Referensi tipografi">
    {#each [{name:'Editorial',font:'inter',weight:700,size:64},{name:'Ulasan',font:'georgia',weight:400,size:68},{name:'Poster',font:'inter',weight:900,size:82}] as preset}
      <button type="button" class="type-reference" on:click={() => { value = { ...value, headline: { ...headline, fontFamily:preset.font, fontWeight:preset.weight, fontSize:preset.size, autoFit:false } }; dispatch('change', value); }}><span style:font-family={preset.font === 'georgia' ? 'Georgia, serif' : 'Inter, sans-serif'} style:font-weight={preset.weight}>Aa</span>{preset.name}</button>
    {/each}
  </div>
  {/if}

  {#if headlineOnly}
    {@render headlineFields()}
  {:else}
  {#if !showHeadline}
    <p class="text-muted-foreground text-xs" data-task-skip>Font, ukuran, ketebalan, dan warna judul ada di kartu Judul → Opsi lanjutan.</p>
  {:else}
  <details class="ins-details" open data-task="judul" data-task-adv>
    <summary><span>Judul <small class="text-muted-foreground font-medium">· Tipografi</small></span></summary>
    {@render headlineFields()}
  </details>
  {/if}

  {#if showSummary}
    <details class="ins-details" data-task="teks" data-task-adv>
      <summary><span>Isi / Ringkasan</span></summary>
      <div class="grid grid-cols-12 gap-x-2 gap-y-2">
        {#if summaryFont}
          <div class="col-span-6"><label class="ins-label">Font isi<select aria-label="Font isi" class="{ui.select}" value={summaryStyle.fontFamily} on:change={e => setStyle('summary','fontFamily',e.currentTarget.value)}>{#each EDITORIAL_FONT_OPTIONS as font}<option value={font.id}>{font.label}</option>{/each}</select></label></div>
          <div class="col-span-6"><label class="ins-label">Ketebalan isi<select aria-label="Ketebalan isi" class="{ui.select}" value={summaryStyle.fontWeight} on:change={e => setStyle('summary','fontWeight',Number(e.currentTarget.value))}><option value={300}>Light</option><option value={400}>Regular</option><option value={500}>Medium</option><option value={600}>Semibold</option><option value={700}>Bold</option><option value={800}>Extra bold</option><option value={900}>Black</option></select></label></div>
        {/if}
        <div class="col-span-6"><label class="ins-label">Ukuran isi<input aria-label="Ukuran isi" type="number" class="{ui.input}" min="10" max="140" value={summaryStyle.fontSize} on:input={e => setStyle('summary','fontSize',Number(e.currentTarget.value))} /></label></div>
        <div class="col-span-6"><HexColorControl label="Warna isi" value={summaryStyle.color} on:change={e => setStyle('summary','color',e.detail)} /></div>
        <div class="col-span-6"><label class="ins-label">Perataan isi<select aria-label="Perataan isi" class="{ui.select}" value={summaryStyle.textAlign} on:change={e => setStyle('summary','textAlign',e.currentTarget.value)}><option value="left">Kiri</option><option value="center">Tengah</option><option value="right">Kanan</option></select></label></div>
        <div class="col-span-6"><label class="ins-label">Jarak baris isi<input aria-label="Jarak baris isi" type="number" class="{ui.input}" min="0.8" max="2" step="0.05" value={summaryStyle.lineHeight} on:input={e => setStyle('summary','lineHeight',Number(e.currentTarget.value))} /></label></div>
      </div>
    </details>
  {/if}

  {#if showCategory}
    <details class="ins-details" data-task="kategori" data-task-adv>
      <summary><span>Kategori <small class="text-muted-foreground font-medium">· Badge</small></span></summary>
      <div class="grid grid-cols-12 gap-x-2 gap-y-2">
        {#if showDecorations}
          <div class="col-span-12">
            <fieldset class="min-w-0">
              <legend class="ins-title mb-2">Tema kategori <span class="font-normal text-muted-foreground">· {categoryThemes.find(theme => theme.id === activeCategoryTheme)?.name || 'Kustom'}</span></legend>
              <div class="category-themes">
                {#each categoryThemes as theme}
                  <button type="button" class="category-theme" aria-label={`Tema kategori ${theme.name}`} aria-pressed={activeCategoryTheme === theme.id} on:click={() => applyCategoryTheme(theme)}>
                    <span class="category-theme-sample"><span style:color={theme.color} style:background-color={theme.backgroundEnabled ? theme.backgroundColor : 'transparent'} style:border-radius={`${theme.backgroundRadius / 3}px`}>KATEGORI</span></span>
                    <span>{theme.name}</span>
                  </button>
                {/each}
              </div>
              <p class="text-muted-foreground text-xs mt-2">Tema mengatur warna dan bentuk. Sesuaikan lagi lewat kontrol di bawah.</p>
            </fieldset>
          </div>
        {/if}
        <div class="col-span-6">
          <label class="ins-label">Font
            <select class="{ui.select}" value={category.fontFamily} on:change={(event) => setStyle("category", "fontFamily", event.currentTarget.value)}>{#each EDITORIAL_FONT_OPTIONS as font}<option value={font.id}>{font.label}</option>{/each}</select>
          </label>
        </div>
        <div class="col-span-6"><label class="ins-label">Ukuran (px)<input type="number" class="{ui.input}" min="10" max="80" step="1" value={category.fontSize} on:input={(event) => setStyle("category", "fontSize", Number(event.currentTarget.value))} /></label></div>
        <div class="col-span-6">
          <label class="ins-label">Ketebalan
            <select class="{ui.select}" value={category.fontWeight} on:change={(event) => setStyle("category", "fontWeight", Number(event.currentTarget.value))}><option value={400}>Regular</option><option value={500}>Medium</option><option value={600}>Semibold</option><option value={700}>Bold</option><option value={800}>Extra bold</option><option value={900}>Black</option></select>
          </label>
        </div>
        <div class="col-span-6"><HexColorControl label="Warna teks kategori" hexLabel="Kode warna kategori" value={category.color} on:change={e => setStyle('category','color',e.detail)} /></div>
        <div class="col-span-6"><label class="ins-label">Perataan kategori<select aria-label="Perataan kategori" class="{ui.select}" value={category.textAlign} on:change={e => setStyle('category','textAlign',e.currentTarget.value)}><option value="left">Kiri</option><option value="center">Tengah</option><option value="right">Kanan</option></select></label></div>
        {#if showDecorations}
          <div class="col-span-12"><label class="ins-check"><input type="checkbox" checked={category.backgroundEnabled} on:change={e => setStyle('category','backgroundEnabled',e.currentTarget.checked)} />Pakai background kategori</label></div>
        {/if}
        {#if !showDecorations || category.backgroundEnabled}
          <div class="col-span-6"><HexColorControl label="Warna latar kategori" value={category.backgroundColor} on:change={e => setStyle('category','backgroundColor',e.detail)} /></div>
          {#if showDecorations}
            <div class="col-span-6"><label class="ins-label">Sudut kategori (px)<input type="number" class="{ui.input}" min="0" max="100" step="1" aria-label="Sudut kategori" value={category.backgroundRadius} on:input={e => setStyle('category','backgroundRadius',Number(e.currentTarget.value))} /><span class="text-muted-foreground text-xs">0 untuk kotak; naikkan untuk sudut membulat.</span></label></div>
          {/if}
        {/if}
      </div>
    </details>
  {/if}

  {#if showSource}
    <details class="ins-details" data-task="sumber" data-task-adv>
      <summary><span>Sumber &amp; Copyright <small class="text-muted-foreground font-medium">· Kredit media</small></span></summary>
      <div class="ins-section">
        {#if showSourceInput}
          <label class="ins-label">Sumber Post / Copyright
            <input type="text" class="{ui.input}" value={source} aria-label="Sumber Post atau Copyright" on:input={(event) => dispatch("sourceChange", event.currentTarget.value)} placeholder="© Pemilik karya / sumber media" />
          </label>
          {#if sourceSuggestion}
            <button type="button" class={buttonVariants({ variant: "outline", class: "h-auto min-h-11 w-full justify-between py-2 text-start whitespace-normal ins-suggestion" })} on:click={() => dispatch("applySource", sourceSuggestion)}><span>Saran AI: {sourceSuggestion}</span><strong>Pakai</strong></button>
          {/if}
        {/if}
        <div class="grid grid-cols-12 gap-x-2 gap-y-2">
          <div class="col-span-6">
            <label class="ins-label">Font
              <select class="{ui.select}" value={sourceStyle.fontFamily} on:change={(event) => setStyle("source", "fontFamily", event.currentTarget.value)}>{#each EDITORIAL_FONT_OPTIONS as font}<option value={font.id}>{font.label}</option>{/each}</select>
            </label>
          </div>
          <div class="col-span-6"><label class="ins-label">Ukuran (px)<input type="number" class="{ui.input}" min="10" max="60" step="1" value={sourceStyle.fontSize} on:input={(event) => setStyle("source", "fontSize", Number(event.currentTarget.value))} /></label></div>
          <div class="col-span-6">
            <label class="ins-label">Ketebalan
              <select class="{ui.select}" value={sourceStyle.fontWeight} on:change={(event) => setStyle("source", "fontWeight", Number(event.currentTarget.value))}><option value={400}>Regular</option><option value={500}>Medium</option><option value={600}>Semibold</option><option value={700}>Bold</option><option value={800}>Extra bold</option><option value={900}>Black</option></select>
            </label>
          </div>
          <div class="col-span-6"><label class="ins-label">Perataan sumber<select aria-label="Perataan sumber" class="{ui.select}" value={sourceStyle.textAlign} on:change={e => setStyle('source','textAlign',e.currentTarget.value)}><option value="left">Kiri</option><option value="center">Tengah</option><option value="right">Kanan</option></select></label></div>
          <div class="col-span-6"><HexColorControl label="Warna sumber" value={sourceStyle.color} on:change={e => setStyle('source','color',e.detail)} /></div>
        </div>
      </div>
    </details>
  {/if}

  {#if showByline}
    <details class="ins-details" data-task="teks" data-task-adv>
      <summary><span>Byline <small class="text-muted-foreground font-medium">· Oleh …</small></span></summary>
      <div class="grid grid-cols-12 gap-x-2 gap-y-2">
        <div class="col-span-6">
          <label class="ins-label">Font
            <select aria-label="Font byline" class="{ui.select}" value={bylineStyle.fontFamily} on:change={(event) => setStyle("byline", "fontFamily", event.currentTarget.value)}>{#each EDITORIAL_FONT_OPTIONS as font}<option value={font.id}>{font.label}</option>{/each}</select>
          </label>
        </div>
        <div class="col-span-6"><label class="ins-label">Ukuran (px)<input aria-label="Ukuran byline" type="number" class="{ui.input}" min="10" max="60" step="1" value={bylineStyle.fontSize} on:input={(event) => setStyle("byline", "fontSize", Number(event.currentTarget.value))} /></label></div>
        <div class="col-span-6">
          <label class="ins-label">Ketebalan awalan
            <select aria-label="Ketebalan byline" class="{ui.select}" value={bylineStyle.fontWeight} on:change={(event) => setStyle("byline", "fontWeight", Number(event.currentTarget.value))}><option value={300}>Light</option><option value={400}>Regular</option><option value={500}>Medium</option><option value={600}>Semibold</option></select>
            <span class="text-muted-foreground text-xs">Nama penulis selalu tampil lebih tebal.</span>
          </label>
        </div>
        <div class="col-span-6"><label class="ins-label">Perataan byline<select aria-label="Perataan byline" class="{ui.select}" value={bylineStyle.textAlign} on:change={e => setStyle('byline','textAlign',e.currentTarget.value)}><option value="left">Kiri</option><option value="center">Tengah</option><option value="right">Kanan</option></select></label></div>
        <div class="col-span-6"><HexColorControl label="Warna byline" value={bylineStyle.color} on:change={e => setStyle('byline','color',e.detail)} /></div>
      </div>
    </details>
  {/if}

  {#if showLogo}
    <div class="grid grid-cols-12 gap-x-2 gap-y-2 esc-group">
      <div class="col-span-12" data-task="logo" data-task-adv>
        <label class="ins-label">
          <span class="ins-label-row"><span>Ukuran logo</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(Number(value.logoScale ?? 1) * 100)}%</span></span>
          <input type="range" class="{ui.range}" min="0.4" max="1.8" step="0.05" value={value.logoScale ?? 1} aria-label="Ukuran logo" on:input={(event) => setTop("logoScale", Number(event.currentTarget.value))} />
        </label>
      </div>
      {#if showLogoPosition}
      <div class="col-span-6" data-task="logo" data-task-adv>
        <label class="ins-label">Posisi logo
          <select class="{ui.select}" value={value.logoPosition || "left"} aria-label="Posisi logo" on:change={(event) => setTop("logoPosition", event.currentTarget.value)}>{#if showByline}<option value="left">Kiri</option><option value="center">Tengah</option><option value="right">Kanan</option>{:else}<option value="left">Kiri atas</option><option value="center">Tengah atas</option><option value="right">Kanan atas</option>{/if}</select>
        </label>
      </div>
      {/if}
      {#if showLogoToggle}
      <div class="col-span-6 flex items-end" data-task="logo">
        <label class="ins-check"><input type="checkbox" checked={value.logoVisible !== false} on:change={(event) => setTop("logoVisible", event.currentTarget.checked)} />Tampilkan logo</label>
      </div>
      {/if}
      {#if classicHeader}
        <div class="col-span-6" data-task="logo">
          <label class="ins-label">Logo
            <select class="{ui.select}" value={value.logoVariant || "dual"} aria-label="Pilihan logo" on:change={(event) => setTop("logoVariant", event.currentTarget.value)}><option value="dual">{LOGO_CHOICE_LABELS.dual}</option><option value="mokultur">{LOGO_CHOICE_LABELS.mokultur}</option><option value="ngobrolin">{LOGO_CHOICE_LABELS.ngobrolin}</option></select>
          </label>
        </div>
        <div class="col-span-6 flex items-end" data-task="logo">
          <label class="ins-check"><input type="checkbox" checked={value.carouselIcon !== false} on:change={(event) => setTop("carouselIcon", event.currentTarget.checked)} />Ikon carousel</label>
        </div>
      {/if}
    </div>
  {/if}

  {#if showFooter}
    <EditorialFooterControls {value} on:change={(event) => { value = { ...value, ...event.detail }; dispatch("change", value as EditorialStyleOverrides); }} />
  {/if}
  {/if}
</div>

<style>
  .esc { gap: .75rem; }
  .esc-group { padding-top: .75rem; border-top: 1px solid var(--border); }
  .esc-group.row { margin-top: 0; }
  .esc fieldset { margin: 0; padding: 0; border: 0; }
  .esc legend { float: none; width: auto; font-size: .8125rem; }

  .type-references { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .5rem; }
  .type-reference { display: grid; gap: .35rem; padding: .65rem .3rem; border: 1px solid var(--border); border-radius: .5rem; text-align: center; color: var(--foreground); background: var(--muted); font-size: .75rem; font-weight: 600; cursor: pointer; }
  .type-reference span { font-size: 1.5rem; line-height: 1.1; }
  .type-reference:hover { border-color: var(--primary); }
  .type-reference:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }

  .category-themes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .5rem; }
  .category-theme { display: grid; justify-items: center; gap: .35rem; min-width: 0; min-height: 44px; padding: .5rem; border: 1px solid var(--border); border-radius: .5rem; color: var(--foreground); background: var(--card); font-size: .75rem; font-weight: 600; cursor: pointer; }
  .category-theme:hover { border-color: var(--primary); }
  .category-theme[aria-pressed=true] { border-color: var(--foreground); outline: 1px solid var(--foreground); }
  .category-theme:focus-visible { outline: 2px solid var(--primary); outline-offset: 3px; }
  .category-theme-sample { display: flex; align-items: center; justify-content: center; width: 100%; min-height: 36px; background: #E8E5DF; border-radius: .25rem; }
  .category-theme-sample > span { padding: .3rem .45rem; font-size: 10px; font-weight: 700; }
</style>
