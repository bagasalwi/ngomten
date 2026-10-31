<script lang="ts">
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { ui } from "$lib/ui-classes";
  import HexColorControl from './HexColorControl.svelte';
  import ElementPositionControls from './ElementPositionControls.svelte';
  import { createEventDispatcher } from 'svelte';
  import { LOGO_CHOICE_LABELS, MEDIA_BORDER, MEDIA_SIZE, MOKULTUR_RUBRIKS, NGOBROLIN_LABEL_COLORS, NGOBROLIN_PALETTES, RUBRIK_NAME_MAX, TWEET_THEMES } from '@mokusocial/template-engine';
  export let value: Record<string, any> = {};
  /** Single image template: photo height and photo-to-panel gradient. */
  export let singleImage = false;
  /** Quote card: photo height, gradient, logo, the quote box and source tag colours (its own palette). */
  export let quoteCard = false;
  /** Tweet: the card theme (X's Terang/Redup/Gelap), the counts row and the logo; no palettes. */
  export let tweetCard = false;
  /** Ngobrolin Kultur: its own palettes and the "nk" bubble or the wordmark; nothing else applies. */
  export let ngobrolin = false;
  /** Ngobrolin foto layouts: the top-right label's colour (per pillar). */
  export let ngobrolinLabel = false;
  /** The Mokultur brand kit: its rubrik tag, page theme, logo file and title emphasis (mkLayout says which apply). */
  export let mokulturKit = false;
  export let mokulturLayout = '';
  /** Kutipan + Gambar and Judul Foto: the workspace logo, page colour, picture and element positions (type in Tipografi). */
  export let clean = false;
  /** A clean picture page: its pictures share the page by a split, so "Ukuran gambar" does not apply. */
  export let photoPage = false;
  /** Clean and kit pages: the page colour shown until one is picked, and the canvas height (positions). */
  export let pageColor = '#FFFFFF';
  export let canvasHeight = 1350;
  const dispatch = createEventDispatcher<{change: Record<string, any>}>();
  function set(key: string, next: unknown) { dispatch('change', { ...value, [key]: next }); }
  function setPart(part: string, key: string, next: unknown) { dispatch('change', { ...value, [part]: { ...(value[part] || {}), [key]: next } }); }
  const palettes = [
    { name:'Classic', background:'#FFFFFF', ink:'#151515', accent:'#F1FF32', muted:'#475569' },
    { name:'Cinema', background:'#13151B', ink:'#FAF4E3', accent:'#F1FF32', muted:'#D5D0C3' },
    { name:'Kertas', background:'#F2EDE3', ink:'#22211F', accent:'#DED3BD', muted:'#57534E' },
    { name:'Biru', background:'#EAF0F5', ink:'#142D46', accent:'#BBD4E8', muted:'#3E5A70' },
  ];
</script>

{#snippet pictureSize()}
  <label class="ins-label" data-task="media" data-task-adv><span class="ins-label-row"><span>Sudut gambar</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{value.mediaRadius ?? (mokulturKit ? 20 : 0)}px</span></span><input type="range" class="{ui.range}" aria-label="Sudut gambar" min="0" max="100" step="2" value={value.mediaRadius ?? (mokulturKit ? 20 : 0)} on:change={e => set('mediaRadius', Number(e.currentTarget.value))} /><span class="text-muted-foreground text-xs">0 untuk sudut tajam; naikkan supaya gambar membulat.</span></label>
  {#if !photoPage}<label class="ins-label" data-task="media" data-task-adv><span class="ins-label-row"><span>Ukuran gambar</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{value.mediaSize ?? MEDIA_SIZE.fallback}%</span></span><input type="range" class="{ui.range}" aria-label="Ukuran gambar" min={MEDIA_SIZE.min} max={MEDIA_SIZE.max} step="5" value={value.mediaSize ?? MEDIA_SIZE.fallback} on:change={e => set('mediaSize', Number(e.currentTarget.value))} /></label>{/if}
{/snippet}

{#if clean}
<section class="ins-section design-controls" aria-label="Logo, halaman, gambar, dan posisi">
  <label class="ins-label" data-task="logo">Logo<select class="{ui.select}" aria-label="Pilihan logo" value={value.logoVisible === false ? 'none' : value.logoVariant || 'mokultur'} on:change={e => e.currentTarget.value === 'none' ? set('logoVisible', false) : dispatch('change', { ...value, logoVariant: e.currentTarget.value, logoVisible: true })}><option value="mokultur">{LOGO_CHOICE_LABELS.mokultur}</option><option value="ngobrolin">{LOGO_CHOICE_LABELS.ngobrolin}</option><option value="dual">{LOGO_CHOICE_LABELS.dual}</option><option value="none">Tanpa logo</option></select></label>
  <label class="ins-check" data-task="kategori"><input type="checkbox" checked={value.categoryVisible !== false} on:change={e => set('categoryVisible', e.currentTarget.checked)} />Tampilkan kategori (kalau diisi)</label>
  <div data-task="warna"><HexColorControl label="Warna halaman" value={value.backgroundColor || pageColor} on:change={e => set('backgroundColor', e.detail)} /></div>
  {@render pictureSize()}
  {#if value.cleanLayout === 'judul-foto'}
    <label class="ins-label" data-task="media" data-task-adv><span class="ins-label-row"><span>Gradasi foto ke latar</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{value.gradientStrength ?? 60}%</span></span><input type="range" class="{ui.range}" aria-label="Gradasi foto ke latar" min="0" max="100" step="5" value={value.gradientStrength ?? 60} on:change={e => set('gradientStrength', Number(e.currentTarget.value))} /></label>
  {:else}
    <label class="ins-label" data-task="media" data-task-adv><span class="ins-label-row"><span>Garis bingkai gambar</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{value.mediaBorder ?? 4}px</span></span><input type="range" class="{ui.range}" aria-label="Garis bingkai gambar" min={MEDIA_BORDER.min} max={MEDIA_BORDER.max} step="1" value={value.mediaBorder ?? 4} on:change={e => set('mediaBorder', Number(e.currentTarget.value))} /><span class="text-muted-foreground text-xs">Warna bingkai ikut warna kutipan.</span></label>
  {/if}
  <p class="text-muted-foreground text-xs" data-task="judul">Font, ukuran, warna, dan perataan tiap teks ada di Tipografi. Tulis frasa di antara **dua bintang** supaya tebal{value.cleanLayout === 'judul-foto' ? ' dan berwarna penekanan' : ''}.</p>
  <ElementPositionControls {value} height={canvasHeight} parts={[{ part: 'text', task: 'judul' }, { part: 'category', task: 'kategori' }, { part: 'source', task: 'sumber' }, { part: 'media', task: 'media' }, { part: 'logo', task: 'logo' }]} on:change={e => dispatch('change', e.detail)} />
</section>
{:else if mokulturKit}
<section class="ins-section design-controls" aria-label="Rubrik dan gaya Mokultur">
  <div class="ins-heading"><h3>Rubrik</h3></div>
  <div class="palettes palettes--3" data-task="kategori" role="radiogroup" aria-label="Rubrik Mokultur">
    {#each Object.entries(MOKULTUR_RUBRIKS) as [id, rubrik] (id)}
      <button type="button" role="radio" aria-checked={(value.mkRubrik || 'berita') === id} class="palette" class:palette--on={(value.mkRubrik || 'berita') === id} on:click={() => set('mkRubrik', id)}>
        <span class="palette__swatch" style:background={rubrik.color} style:color={id === 'kolab' ? '#EEFF33' : '#141414'}><strong>Aa</strong></span>{rubrik.name}
      </button>
    {/each}
  </div>
  <label class="ins-label" data-task="kategori">Nama di tag rubrik
    <input type="text" class="{ui.input}" maxlength={RUBRIK_NAME_MAX} value={value.mkRubrikName || ''} placeholder={MOKULTUR_RUBRIKS[value.mkRubrik as keyof typeof MOKULTUR_RUBRIKS]?.tag || 'Berita'} on:change={e => set('mkRubrikName', e.currentTarget.value.trim() || undefined)} />
    <span class="text-muted-foreground text-xs">Kosongkan untuk memakai nama rubrik. Warna, font, dan ukuran tag ada di Tipografi → Kategori.</span>
  </label>
  <label class="ins-check" data-task="kategori"><input type="checkbox" checked={value.categoryVisible !== false} on:change={e => set('categoryVisible', e.currentTarget.checked)} />Tampilkan tag rubrik</label>
  {#if mokulturLayout === 'kyc' || mokulturLayout === 'ulasan' || mokulturLayout === 'berita' || mokulturLayout === 'reels'}
    <label class="ins-label" data-task="warna">Tema<select class="{ui.select}" aria-label="Tema Mokultur" value={value.mkTheme || 'kertas'} on:change={e => set('mkTheme', e.currentTarget.value)}><option value="kertas">Kertas (terang)</option><option value="tinta">Tinta (gelap)</option></select></label>
  {/if}
  <div data-task="warna"><HexColorControl label="Warna halaman" value={value.backgroundColor || pageColor} on:change={e => set('backgroundColor', e.detail)} /></div>
  <label class="ins-label" data-task="logo">Logo<select class="{ui.select}" aria-label="Logo Mokultur" value={value.mkLogo || 'auto'} on:change={e => set('mkLogo', e.currentTarget.value)}><option value="auto">Otomatis</option><option value="utama">Utama (kuning)</option><option value="putih">Putih di foto</option><option value="brand">Logo workspace</option></select></label>
  <label class="ins-label" data-task="judul">Penekanan judul<select class="{ui.select}" aria-label="Penekanan judul Mokultur" value={value.mkEmphasis || 'auto'} on:change={e => set('mkEmphasis', e.currentTarget.value)}><option value="auto">Otomatis</option><option value="sorot">Blok kuning</option><option value="italic">Miring</option></select></label>
  {@render pictureSize()}
  <p class="text-muted-foreground text-xs" data-task="judul">Font, ukuran, warna, dan perataan tiap teks ada di Tipografi. Tulis satu kata kunci judul di antara **dua bintang**: blok warna atau miring.</p>
  <ElementPositionControls {value} height={canvasHeight} parts={[{ part: 'text', task: 'judul' }, { part: 'category', task: 'kategori', label: 'Tag rubrik' }, { part: 'source', task: 'sumber' }, { part: 'media', task: 'media', label: 'Foto' }, { part: 'logo', task: 'logo' }]} on:change={e => dispatch('change', e.detail)} />
</section>
{:else if ngobrolin}
<section class="ins-section design-controls" aria-label="Palet dan logo Ngobrolin">
  <div class="ins-heading"><h3>Palet</h3></div>
  <div class="palettes palettes--3" data-task="warna" role="radiogroup" aria-label="Palet Ngobrolin">
    {#each Object.entries(NGOBROLIN_PALETTES) as [id, palette] (id)}
      <button type="button" role="radio" aria-checked={(value.nkPalette || 'sambal') === id} class="palette" class:palette--on={(value.nkPalette || 'sambal') === id} on:click={() => set('nkPalette', id)}>
        <span class="palette__swatch" style:background={palette.utama} style:color={palette.onUtama}><strong>Aa</strong><i style:background={palette.label}></i></span>{palette.name}
      </button>
    {/each}
  </div>
  <label class="ins-label" data-task="logo">Logo<select class="{ui.select}" aria-label="Logo Ngobrolin" value={value.nkLogo || 'ikon'} on:change={e => set('nkLogo', e.currentTarget.value)}><option value="ikon">Ikon gelembung "nk"</option><option value="teks">Teks "ngobrolin Kultur."</option></select></label>
  {#if ngobrolinLabel}
    <label class="ins-label" data-task="kategori">Warna label<select class="{ui.select}" aria-label="Warna label Ngobrolin" value={value.nkLabel || 'auto'} on:change={e => set('nkLabel', e.currentTarget.value)}>{#each Object.entries(NGOBROLIN_LABEL_COLORS) as [id, name] (id)}<option value={id}>{name}</option>{/each}</select></label>
  {/if}
  <p class="text-muted-foreground text-xs" data-task="warna">Logo selalu di kiri atas. Tulis satu kata kunci judul di antara **dua bintang** supaya tampil miring dan berwarna.</p>
</section>
{:else}
<section class="ins-section design-controls" aria-label="Referensi media dan gaya">
  <div class="ins-heading"><h3>{quoteCard || tweetCard ? "Warna" : "Referensi warna"}</h3></div>
  {#if quoteCard}
    <div class="grid grid-cols-12 gap-x-2 gap-y-2" data-task="warna">
      <div class="col-span-6"><HexColorControl label="Kotak kutipan dan footer" value={value.headline?.backgroundColor || '#F2FF3A'} on:change={e => setPart('headline','backgroundColor',e.detail)} /></div>
      <div class="col-span-6"><HexColorControl label="Label sumber" value={value.source?.backgroundColor || '#FFD45E'} on:change={e => setPart('source','backgroundColor',e.detail)} /></div>
    </div>
  {:else if tweetCard}
    <label class="ins-label" data-task="warna">Tema kartu<select class="{ui.select}" aria-label="Tema kartu tweet" value={value.tweetTheme || 'light'} on:change={e => set('tweetTheme', e.currentTarget.value)}>{#each Object.entries(TWEET_THEMES) as [id, theme] (id)}<option value={id}>{theme.label}</option>{/each}</select></label>
    <label class="ins-check" data-task="teks"><input type="checkbox" checked={value.tweetStats !== false} on:change={e => set('tweetStats', e.currentTarget.checked)} />Tampilkan balasan, repost, dan suka</label>
  {:else}
  <div class="palettes" data-task="warna">
    {#each palettes as palette}
      <button type="button" class="palette" aria-label={`Palet ${palette.name}`} on:click={() => dispatch('change', {...value, backgroundColor:palette.background, headline:{...value.headline,color:palette.ink}, summary:{...value.summary,color:palette.muted}, source:{...value.source,color:palette.muted}, byline:{...value.byline,color:palette.muted}, category:{...value.category,color:palette.ink,backgroundColor:palette.accent}})}>
        <span class="palette__swatch" style:background={palette.background} style:color={palette.ink}><strong>Aa</strong><i style:background={palette.accent}></i></span>{palette.name}
      </button>
    {/each}
  </div>
  {/if}
  <div data-task="warna"><HexColorControl label={tweetCard ? "Warna latar halaman" : "Warna kanvas"} value={value.backgroundColor || (tweetCard ? '#0F1419' : '#FFFFFF')} on:change={e => set('backgroundColor',e.detail)} /></div>
  <label class="ins-label" data-task="media" data-task-adv>Framing gambar<select class="{ui.select}" aria-label="Framing gambar" value={value.mediaFit || 'cover'} on:change={e => set('mediaFit',e.currentTarget.value)}><option value="cover">Isi bingkai (crop)</option><option value="contain">Tampilkan seluruh gambar</option></select></label>
  {#if tweetCard}
    <div class="grid grid-cols-12 gap-x-2 gap-y-2" data-task="logo">
      <div class="col-span-6"><label class="ins-label">Logo<select class="{ui.select}" aria-label="Pilihan logo" value={value.logoVariant || 'mokultur'} on:change={e => set('logoVariant',e.currentTarget.value)}><option value="mokultur">{LOGO_CHOICE_LABELS.mokultur}</option><option value="ngobrolin">{LOGO_CHOICE_LABELS.ngobrolin}</option><option value="dual">{LOGO_CHOICE_LABELS.dual}</option></select></label></div>
      <div class="col-span-6"><label class="ins-label">Posisi logo<select class="{ui.select}" aria-label="Posisi logo" value={value.logoPosition || 'center'} on:change={e => set('logoPosition',e.currentTarget.value)}><option value="left">Kiri</option><option value="center">Tengah</option><option value="right">Kanan</option></select></label></div>
    </div>
  {/if}
  {#if quoteCard}
    <label class="ins-label" data-task="media" data-task-adv><span class="ins-label-row"><span>Tinggi foto</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{value.photoHeight ?? 62}%</span></span><input type="range" class="{ui.range}" aria-label="Tinggi foto" min="35" max="75" step="1" value={value.photoHeight ?? 62} on:input={e => set('photoHeight',Number(e.currentTarget.value))} /></label>
    <label class="ins-label" data-task="media" data-task-adv><span class="ins-label-row"><span>Gradasi foto ke latar</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{value.gradientStrength ?? 70}%</span></span><input type="range" class="{ui.range}" aria-label="Gradasi foto ke latar" min="0" max="100" step="5" value={value.gradientStrength ?? 70} on:input={e => set('gradientStrength',Number(e.currentTarget.value))} /></label>
    <label class="ins-label" data-task="sumber" data-task-adv><span class="ins-label-row"><span>Jarak kutipan ke label sumber</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{value.sourceGap ?? 16}px</span></span><input type="range" class="{ui.range}" aria-label="Jarak kutipan ke label sumber" min="0" max="120" step="2" value={value.sourceGap ?? 16} on:input={e => set('sourceGap',Number(e.currentTarget.value))} /></label>
    <div class="grid grid-cols-12 gap-x-2 gap-y-2" data-task="logo">
      <div class="col-span-6"><label class="ins-label">Logo<select class="{ui.select}" aria-label="Pilihan logo" value={value.logoVariant || 'dual'} on:change={e => set('logoVariant',e.currentTarget.value)}><option value="mokultur">{LOGO_CHOICE_LABELS.mokultur}</option><option value="ngobrolin">{LOGO_CHOICE_LABELS.ngobrolin}</option><option value="dual">{LOGO_CHOICE_LABELS.dual}</option></select></label></div>
      <div class="col-span-6"><label class="ins-label">Posisi logo<select class="{ui.select}" aria-label="Posisi logo" value={value.logoPosition || 'center'} on:change={e => set('logoPosition',e.currentTarget.value)}><option value="left">Kiri</option><option value="center">Tengah</option><option value="right">Kanan</option></select></label></div>
    </div>
  {/if}
  {#if singleImage}
    <label class="ins-label" data-task="media" data-task-adv><span class="ins-label-row"><span>Tinggi foto</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{value.photoHeight ?? 58}%</span></span><input type="range" class="{ui.range}" aria-label="Tinggi foto" min="35" max="75" step="1" value={value.photoHeight ?? 58} on:input={e => set('photoHeight',Number(e.currentTarget.value))} /></label>
    <label class="ins-label" data-task="media" data-task-adv><span class="ins-label-row"><span>Gradasi foto ke panel</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{value.gradientStrength ?? 60}%</span></span><input type="range" class="{ui.range}" aria-label="Gradasi foto ke panel" min="0" max="100" step="5" value={value.gradientStrength ?? 60} on:input={e => set('gradientStrength',Number(e.currentTarget.value))} /></label>
    <label class="ins-label" data-task="sumber" data-task-adv><span class="ins-label-row"><span>Jarak judul ke sumber</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{value.sourceGap ?? 16}px</span></span><input type="range" class="{ui.range}" aria-label="Jarak judul ke sumber" min="0" max="120" step="2" value={value.sourceGap ?? 16} on:input={e => set('sourceGap',Number(e.currentTarget.value))} /></label>
    <label class="ins-label" data-task="sumber" data-task-adv><span class="ins-label-row"><span>Jarak sumber ke byline</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{value.bylineGap ?? 56}px</span></span><input type="range" class="{ui.range}" aria-label="Jarak sumber ke byline" min="0" max="240" step="4" value={value.bylineGap ?? 56} on:input={e => set('bylineGap',Number(e.currentTarget.value))} /></label>
    <div class="grid grid-cols-12 gap-x-2 gap-y-2" data-task="logo">
      <div class="col-span-6"><label class="ins-label">Logo<select class="{ui.select}" aria-label="Pilihan logo" value={value.logoVariant || 'mokultur'} on:change={e => set('logoVariant',e.currentTarget.value)}><option value="mokultur">{LOGO_CHOICE_LABELS.mokultur}</option><option value="ngobrolin">{LOGO_CHOICE_LABELS.ngobrolin}</option><option value="dual">{LOGO_CHOICE_LABELS.dual}</option></select></label></div>
      <div class="col-span-6"><label class="ins-label">Letak logo<select class="{ui.select}" aria-label="Letak logo" value={value.logoPlacement || 'inline'} on:change={e => set('logoPlacement',e.currentTarget.value)}><option value="inline">Di samping kategori</option><option value="top">Di atas foto</option></select></label></div>
    </div>
  {/if}
  {#if !quoteCard && !tweetCard}
  <label class="ins-label" data-task="media" data-task-adv><span class="ins-label-row"><span>Sudut gambar</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{value.mediaRadius ?? 24}px</span></span><input type="range" class="{ui.range}" aria-label="Sudut gambar" min="0" max="100" value={value.mediaRadius ?? 24} on:input={e => set('mediaRadius',Number(e.currentTarget.value))} /></label>
  <p class="text-muted-foreground text-xs" data-task="warna">Palet mengubah warna halaman ini. Isi dan gambar tetap tersimpan.</p>
  {/if}
</section>
{/if}

<style>
  .palettes { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .5rem; }
  .palette { display: grid; gap: .4rem; padding: 0; border: 0; background: transparent; color: var(--foreground); font-size: .6875rem; font-weight: 600; text-align: center; cursor: pointer; }
  .palettes--3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .palette--on .palette__swatch { outline: 2px solid var(--foreground); outline-offset: 2px; }
  .palette:focus-visible { outline: 2px solid var(--primary); outline-offset: 3px; border-radius: .4rem; }
  .palette__swatch { display: grid; align-content: center; gap: .3rem; height: 3.5rem; padding: .5rem; border: 1px solid var(--border); border-radius: .4rem; }
  .palette__swatch strong { font-size: 1.2rem; }
  .palette__swatch i { height: .35rem; width: 60%; margin: auto; }
</style>
