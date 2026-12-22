<script lang="ts">
  import SizeField from "./editor/SizeField.svelte";
  import LogoField from "./editor/LogoField.svelte";
  import { photoLogo, photoLogoChoice, photoLogoPatch } from "$lib/brand-parts";
  import { ui } from "$lib/ui-classes";
  import HexColorControl from './HexColorControl.svelte';
  import ElementPositionControls from './ElementPositionControls.svelte';
  import { createEventDispatcher } from 'svelte';
  import { ARCADE_RUBRIKS, CAHAYA_RUBRIKS, MEDIA_BORDER, MEDIA_SIZE, MASCOT_POSES, STIKER_RUBRIKS, type MascotPose, resolveArcadeStyle, resolveCahayaStyle, pixelIconPath, BINCANG_LABEL_COLORS, BINCANG_PALETTES, RUBRIK_NAME_MAX, TWEET_THEMES } from '@ngomten/template-engine';
  export let value: Record<string, any> = {};
  /** Single image template: photo height and photo-to-panel gradient. */
  export let singleImage = false;
  /** Quote card: photo height, gradient, the quote box and source tag colours (its own palette). */
  export let quoteCard = false;
  /** Tweet: the card theme (X's Terang/Redup/Gelap), the counts row; no palettes. */
  export let tweetCard = false;
  /** Bincang: its own palettes and the "nk" bubble or the wordmark; nothing else applies. */
  export let bincang = false;
  /** Bincang foto layouts: the top-right label's colour (per pillar). */
  export let bincangLabel = false;
  /** The Stiker kit: its rubrik tag, page theme and title emphasis (mkLayout says which apply). */
  export let stiker = false;
  export let stikerLayout = '';
  /** Cahaya: dark or light and the segment's light. */
  export let cahaya = false;
  /** Cahaya and Arcade pages with the mascot: the pose they draw by themselves; null: no mascot here. */
  export let pose: MascotPose | null = null;
  /** Arcade: the segment's pixel tile and name. */
  export let arcade = false;
  /** Kutipan + Gambar and Judul Foto: page colour, picture and element positions (type in Tipografi). */
  export let clean = false;
  /** A clean picture page: its pictures share the page by a split, so "Ukuran gambar" does not apply. */
  export let photoPage = false;
  /** Clean and kit pages: the page colour shown until one is picked, and the canvas height (positions). */
  export let pageColor = '#FFFFFF';
  export let canvasHeight = 1350;
  const dispatch = createEventDispatcher<{change: Record<string, any>}>();
  function set(key: string, next: unknown) { dispatch('change', { ...value, [key]: next }); }
  function setPart(part: string, key: string, next: unknown) { dispatch('change', { ...value, [part]: { ...(value[part] || {}), [key]: next } }); }
  const bincangLogo = photoLogo("bincang");
  const palettes = [
    { name:'Classic', background:'#FFFFFF', ink:'#151515', accent:'#F1FF32', muted:'#475569' },
    { name:'Cinema', background:'#13151B', ink:'#FAF4E3', accent:'#F1FF32', muted:'#D5D0C3' },
    { name:'Kertas', background:'#F2EDE3', ink:'#22211F', accent:'#DED3BD', muted:'#57534E' },
    { name:'Biru', background:'#EAF0F5', ink:'#142D46', accent:'#BBD4E8', muted:'#3E5A70' },
  ];
</script>

{#snippet pictureSize()}
  <SizeField label="Sudut gambar" value={value.mediaRadius ?? (stiker ? 20 : 0)} min={0} max={100} step={2} release hint="0 untuk sudut tajam; naikkan supaya gambar membulat." data-task="media" data-task-adv onchange={(next) => set('mediaRadius', next)} />
  {#if !photoPage}<SizeField label="Ukuran gambar" value={value.mediaSize ?? MEDIA_SIZE.fallback} min={MEDIA_SIZE.min} max={MEDIA_SIZE.max} step={5} unit="%" release data-task="media" data-task-adv onchange={(next) => set('mediaSize', next)} />{/if}
{/snippet}

{#snippet mascot(look: { mascot: boolean; pose: string })}
  {#if pose}
    <label class="ins-label" data-task="media">Maskot
      <select class="{ui.select}" aria-label="Maskot" value={!look.mascot ? 'tanpa' : look.pose} on:change={e => { const next = e.currentTarget.value; dispatch('change', { ...value, chMascot: next === 'tanpa' ? false : undefined, chPose: next === 'tanpa' || !next ? undefined : next }); }}>
        <option value="">Otomatis: {MASCOT_POSES.find((entry) => entry.id === pose)?.name.toLowerCase()}</option>
        {#each MASCOT_POSES as entry (entry.id)}<option value={entry.id}>{entry.name}</option>{/each}
        <option value="tanpa">Tanpa maskot</option>
      </select>
      <span class="text-muted-foreground text-xs">Gambarnya dari Brand → Identitas. Pose yang belum diunggah memakai gambar utama maskot.</span>
    </label>
  {/if}
{/snippet}

{#if clean}
<section class="ins-section design-controls" aria-label="Halaman, gambar, dan posisi">
  <label class="ins-check" data-task="kategori"><input type="checkbox" checked={value.categoryVisible !== false} on:change={e => set('categoryVisible', e.currentTarget.checked)} />Tampilkan kategori (kalau diisi)</label>
  <div data-task="warna"><HexColorControl label="Warna halaman" value={value.backgroundColor || pageColor} on:change={e => set('backgroundColor', e.detail)} /></div>
  {@render pictureSize()}
  {#if value.cleanLayout === 'judul-foto'}
    <SizeField label="Gradasi foto ke latar" value={value.gradientStrength ?? 60} min={0} max={100} step={5} unit="%" release data-task="media" data-task-adv onchange={(next) => set('gradientStrength', next)} />
  {:else}
    <SizeField label="Garis bingkai gambar" value={value.mediaBorder ?? 4} min={MEDIA_BORDER.min} max={MEDIA_BORDER.max} release hint="Warna bingkai ikut warna kutipan." data-task="media" data-task-adv onchange={(next) => set('mediaBorder', next)} />
  {/if}
  <p class="text-muted-foreground text-xs" data-task="judul">Font, ukuran, warna, dan perataan tiap teks ada di Tipografi. Tulis frasa di antara **dua bintang** supaya tebal{value.cleanLayout === 'judul-foto' ? ' dan berwarna penekanan' : ''}.</p>
  <ElementPositionControls {value} height={canvasHeight} parts={[{ part: 'text', task: 'judul' }, { part: 'category', task: 'kategori' }, { part: 'source', task: 'sumber' }, { part: 'media', task: 'media' }, { part: 'logo', task: 'logo' }]} on:change={e => dispatch('change', e.detail)} />
</section>
{:else if stiker}
<section class="ins-section design-controls" aria-label="Rubrik dan gaya Stiker">
  <div class="ins-heading"><h3>Rubrik</h3></div>
  <div class="palettes palettes--3" data-task="kategori" role="radiogroup" aria-label="Rubrik Stiker">
    {#each Object.entries(STIKER_RUBRIKS) as [id, rubrik] (id)}
      <button type="button" role="radio" aria-checked={(value.mkRubrik || 'berita') === id} class="palette" class:palette--on={(value.mkRubrik || 'berita') === id} on:click={() => set('mkRubrik', id)}>
        <span class="palette__swatch" style:background={rubrik.color} style:color={id === 'kolab' ? '#EEFF33' : '#141414'}><strong>Aa</strong></span>{rubrik.name}
      </button>
    {/each}
  </div>
  <label class="ins-label" data-task="kategori">Nama di tag rubrik
    <input type="text" class="{ui.input}" maxlength={RUBRIK_NAME_MAX} value={value.mkRubrikName || ''} placeholder={STIKER_RUBRIKS[value.mkRubrik as keyof typeof STIKER_RUBRIKS]?.tag || 'Berita'} on:change={e => set('mkRubrikName', e.currentTarget.value.trim() || undefined)} />
    <span class="text-muted-foreground text-xs">Kosongkan untuk memakai nama rubrik. Warna, font, dan ukuran tag ada di Tipografi → Kategori.</span>
  </label>
  <label class="ins-check" data-task="kategori"><input type="checkbox" checked={value.categoryVisible !== false} on:change={e => set('categoryVisible', e.currentTarget.checked)} />Tampilkan tag rubrik</label>
  {#if stikerLayout === 'kyc' || stikerLayout === 'ulasan' || stikerLayout === 'berita' || stikerLayout === 'reels'}
    <label class="ins-label" data-task="warna">Tema<select class="{ui.select}" aria-label="Tema Stiker" value={value.mkTheme || 'kertas'} on:change={e => set('mkTheme', e.currentTarget.value)}><option value="kertas">Kertas (terang)</option><option value="tinta">Tinta (gelap)</option></select></label>
  {/if}
  <div data-task="warna"><HexColorControl label="Warna halaman" value={value.backgroundColor || pageColor} on:change={e => set('backgroundColor', e.detail)} /></div>
  <label class="ins-label" data-task="judul">Penekanan judul<select class="{ui.select}" aria-label="Penekanan judul Stiker" value={value.mkEmphasis || 'auto'} on:change={e => set('mkEmphasis', e.currentTarget.value)}><option value="auto">Otomatis</option><option value="sorot">Blok kuning</option><option value="italic">Miring</option></select></label>
  {@render pictureSize()}
  <p class="text-muted-foreground text-xs" data-task="judul">Font, ukuran, warna, dan perataan tiap teks ada di Tipografi. Tulis satu kata kunci judul di antara **dua bintang**: blok warna atau miring.</p>
  <ElementPositionControls {value} height={canvasHeight} parts={[{ part: 'text', task: 'judul' }, { part: 'category', task: 'kategori', label: 'Tag rubrik' }, { part: 'source', task: 'sumber' }, { part: 'media', task: 'media', label: 'Foto' }, { part: 'logo', task: 'logo' }]} on:change={e => dispatch('change', e.detail)} />
</section>
{:else if cahaya}
{@const look = resolveCahayaStyle(value)}
<section class="ins-section design-controls" aria-label="Tema dan rubrik Cahaya">
  <label class="ins-label" data-task="warna">Tema<select class="{ui.select}" aria-label="Tema Cahaya" value={look.theme} on:change={e => set('chTheme', e.currentTarget.value)}><option value="gelap">Gelap</option><option value="terang">Terang</option></select></label>
  <div class="ins-heading" data-task="kategori"><h3>Rubrik</h3></div>
  <div class="palettes palettes--3" data-task="kategori" role="radiogroup" aria-label="Rubrik Cahaya">
    {#each Object.entries(CAHAYA_RUBRIKS) as [id, rubrik] (id)}
      <button type="button" role="radio" aria-checked={look.rubrik === id} class="palette" class:palette--on={look.rubrik === id} on:click={() => set('chRubrik', id)}>
        <span class="palette__swatch" style:background={look.theme === 'gelap' ? '#0C0D0D' : '#FFFFFA'} style:color={look.theme === 'gelap' ? '#FFFFFA' : '#141414'}><strong>Aa</strong><i style:background={rubrik[look.theme].bar}></i></span>{rubrik.name}
      </button>
    {/each}
  </div>
  <label class="ins-label" data-task="kategori">Nama rubrik
    <input type="text" class="{ui.input}" maxlength={RUBRIK_NAME_MAX} value={value.chRubrikName || ''} placeholder={CAHAYA_RUBRIKS[look.rubrik].name} on:change={e => set('chRubrikName', e.currentTarget.value.trim() || undefined)} />
    <span class="text-muted-foreground text-xs">Kosongkan untuk memakai nama rubrik. Halaman isi menampilkan nomor halaman.</span>
  </label>
  <label class="ins-check" data-task="kategori"><input type="checkbox" checked={value.categoryVisible !== false} on:change={e => set('categoryVisible', e.currentTarget.checked)} />Tampilkan pita rubrik</label>
  {@render mascot(look)}
  <p class="text-muted-foreground text-xs" data-task="judul">Tulis satu kata kunci judul di antara **dua bintang**: kuning di tema gelap, blok kuning di tema terang.</p>
  <ElementPositionControls {value} height={canvasHeight} parts={[{ part: 'category', task: 'kategori', label: 'Pita rubrik' }, { part: 'source', task: 'sumber' }, { part: 'logo', task: 'logo' }]} on:change={e => dispatch('change', e.detail)} />
</section>
{:else if arcade}
{@const look = resolveArcadeStyle(value)}
<section class="ins-section design-controls" aria-label="Rubrik Arcade">
  <div class="ins-heading" data-task="kategori"><h3>Rubrik</h3></div>
  <div class="palettes palettes--3" data-task="kategori" role="radiogroup" aria-label="Rubrik Arcade">
    {#each Object.entries(ARCADE_RUBRIKS) as [id, rubrik] (id)}
      <button type="button" role="radio" aria-checked={look.rubrik === id} class="palette" class:palette--on={look.rubrik === id} on:click={() => set('arRubrik', id)}>
        <span class="palette__swatch" style:background={rubrik.tile} style:color="#141414"><svg viewBox="0 0 8 8" width="20" height="20" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true"><path d={pixelIconPath(rubrik.icon)} /></svg></span>{rubrik.name}
      </button>
    {/each}
  </div>
  <label class="ins-label" data-task="kategori">Nama rubrik
    <input type="text" class="{ui.input}" maxlength={RUBRIK_NAME_MAX} value={value.arRubrikName || ''} placeholder={ARCADE_RUBRIKS[look.rubrik].name} on:change={e => set('arRubrikName', e.currentTarget.value.trim() || undefined)} />
    <span class="text-muted-foreground text-xs">Kosongkan untuk memakai nama rubrik.</span>
  </label>
  <label class="ins-check" data-task="kategori"><input type="checkbox" checked={value.categoryVisible !== false} on:change={e => set('categoryVisible', e.currentTarget.checked)} />Tampilkan ikon dan nama rubrik</label>
  {@render mascot(look)}
  <p class="text-muted-foreground text-xs" data-task="logo">Logo desain ini diunggah di Brand → Identitas (“Logo untuk desain Arcade”). Tanpa itu, logo utama yang tampil.</p>
</section>
{:else if bincang}
<section class="ins-section design-controls" aria-label="Palet dan logo Bincang">
  <div class="ins-heading"><h3>Palet</h3></div>
  <div class="palettes palettes--3" data-task="warna" role="radiogroup" aria-label="Palet Bincang">
    {#each Object.entries(BINCANG_PALETTES) as [id, palette] (id)}
      <button type="button" role="radio" aria-checked={(value.nkPalette || 'sambal') === id} class="palette" class:palette--on={(value.nkPalette || 'sambal') === id} on:click={() => set('nkPalette', id)}>
        <span class="palette__swatch" style:background={palette.utama} style:color={palette.onUtama}><strong>Aa</strong><i style:background={palette.label}></i></span>{palette.name}
      </button>
    {/each}
  </div>
  <div data-task="logo"><LogoField choices={bincangLogo.choices} choice={photoLogoChoice(bincangLogo, value)} onchoice={(choice) => dispatch("change", { ...value, ...photoLogoPatch(bincangLogo, choice) })} /></div>
  {#if bincangLabel}
    <label class="ins-label" data-task="kategori">Warna label<select class="{ui.select}" aria-label="Warna label Bincang" value={value.nkLabel || 'auto'} on:change={e => set('nkLabel', e.currentTarget.value)}>{#each Object.entries(BINCANG_LABEL_COLORS) as [id, name] (id)}<option value={id}>{name}</option>{/each}</select></label>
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
  {#if quoteCard}
    <SizeField label="Tinggi foto" value={value.photoHeight ?? 62} min={35} max={75} unit="%" data-task="media" data-task-adv onchange={(next) => set('photoHeight',next)} />
    <SizeField label="Gradasi foto ke latar" value={value.gradientStrength ?? 70} min={0} max={100} step={5} unit="%" data-task="media" data-task-adv onchange={(next) => set('gradientStrength',next)} />
    <SizeField label="Jarak kutipan ke label sumber" value={value.sourceGap ?? 16} min={0} max={120} step={2} data-task="sumber" data-task-adv onchange={(next) => set('sourceGap',next)} />
  {/if}
  {#if singleImage}
    <SizeField label="Tinggi foto" value={value.photoHeight ?? 58} min={35} max={75} unit="%" data-task="media" data-task-adv onchange={(next) => set('photoHeight',next)} />
    <SizeField label="Gradasi foto ke panel" value={value.gradientStrength ?? 60} min={0} max={100} step={5} unit="%" data-task="media" data-task-adv onchange={(next) => set('gradientStrength',next)} />
    <SizeField label="Jarak judul ke sumber" value={value.sourceGap ?? 16} min={0} max={120} step={2} data-task="sumber" data-task-adv onchange={(next) => set('sourceGap',next)} />
    <SizeField label="Jarak sumber ke byline" value={value.bylineGap ?? 56} min={0} max={240} step={4} data-task="sumber" data-task-adv onchange={(next) => set('bylineGap',next)} />
  {/if}
  {#if !quoteCard && !tweetCard}
  <SizeField label="Sudut gambar" value={value.mediaRadius ?? 24} min={0} max={100} data-task="media" data-task-adv onchange={(next) => set('mediaRadius',next)} />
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
