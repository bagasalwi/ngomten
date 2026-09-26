<script lang="ts">
  import { createEventDispatcher } from "svelte";
  import { EDITORIAL_FONT_OPTIONS, type EditorialStyleOverrides } from "@mokusocial/template-engine";

  export let value: EditorialStyleOverrides | Record<string, any> = {};
  export let source = "";
  export let sourceSuggestion = "";
  export let showSource = true;
  export let showSourceInput = true;
  export let showLogo = true;
  export let compact = false;
  export let adaptiveHeadline = false;

  const dispatch = createEventDispatcher<{ change: EditorialStyleOverrides; sourceChange: string; applySource: string }>();
  const defaults = {
    headline: { fontFamily: "inter", fontSize: 66, fontWeight: 700, color: "#FAF4E3", lineHeight: 1.1, letterSpacing: -0.8, textAlign: "left", autoFit: false },
    category: { fontFamily: "inter", fontSize: 24, fontWeight: 700, color: "#000000", backgroundColor: "#F1FF32", textAlign: "left" },
    source: { fontFamily: "inter", fontSize: 21, fontWeight: 500, color: "#FAF4E3", letterSpacing: 0, textAlign: "left" },
  };

  function section(name: "headline" | "category" | "source") {
    const overrides = (value as any)?.[name] || {};
    return { ...defaults[name], ...Object.fromEntries(Object.entries(overrides).filter(([, item]) => item !== undefined)) };
  }

  $: headline = section("headline");
  $: category = section("category");
  $: sourceStyle = section("source");

  function setStyle(name: "headline" | "category" | "source", key: string, next: any) {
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

<div class="space-y-3 {compact ? 'text-[11px]' : 'text-xs'}">
  <div class="flex items-center justify-between gap-3">
    <div>
      <h3 class="font-bold text-neutral-900 dark:text-white">Teks & Copy</h3>
      <p class="mt-0.5 text-[10px] text-neutral-500 dark:text-slate-400">Atur tampilan tulisan tanpa mengubah isi.</p>
    </div>
    <button type="button" on:click={reset} class="min-h-11 px-3 rounded-lg border border-neutral-300 dark:border-white/20 font-semibold text-neutral-700 dark:text-slate-200 hover:border-black dark:hover:border-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black dark:focus-visible:outline-white">Reset</button>
  </div>

  <details open>
    <summary class="min-h-11 flex cursor-pointer items-center justify-between gap-3 border-y border-neutral-100 py-3 font-semibold text-neutral-800 dark:border-white/10 dark:text-slate-200">
      <span>Judul</span><span class="text-[10px] font-normal text-neutral-500">Tipografi</span>
    </summary>
    <div class="grid grid-cols-1 gap-3 py-3 sm:grid-cols-2">
      <label class="space-y-1">Font
        <select value={headline.fontFamily} on:change={(event) => setStyle("headline", "fontFamily", event.currentTarget.value)} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 text-neutral-900 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white">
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
          <span class="block text-[10px] leading-relaxed text-neutral-500 dark:text-slate-400">Gambar mengecil lebih dulu. Judul hanya diperkecil otomatis jika ruang masih tidak cukup.</span>
        </label>
      {:else}
        <label class="space-y-1">Ukuran (px)
          <input type="number" min="10" max="140" step="1" value={headline.fontSize} on:input={(event) => setStyle("headline", "fontSize", Number(event.currentTarget.value))} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 text-neutral-900 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white" />
        </label>
      {/if}
      <label class="space-y-1">Warna judul
        <div class="flex gap-2"><input type="color" value={headline.color} aria-label="Warna judul" on:input={(event) => setStyle("headline", "color", event.currentTarget.value)} class="h-11 w-12 rounded border border-neutral-300 p-1" /><input type="text" value={headline.color} aria-label="Kode warna judul" on:input={(event) => setStyle("headline", "color", event.currentTarget.value)} class="min-h-11 min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-2 uppercase text-neutral-900 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white" /></div>
      </label>
      <label class="space-y-1">Ketebalan
        <select value={headline.fontWeight} on:change={(event) => setStyle("headline", "fontWeight", Number(event.currentTarget.value))} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 text-neutral-900 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white"><option value="400">Regular</option><option value="500">Medium</option><option value="600">Semibold</option><option value="700">Bold</option><option value="800">Extra bold</option><option value="900">Black</option></select>
      </label>
      <label class="space-y-1">Line height <span class="font-mono text-neutral-500">{Number(headline.lineHeight).toFixed(2)}</span>
        <input type="range" min="0.8" max="2" step="0.05" value={headline.lineHeight} aria-label="Line height judul" on:input={(event) => setStyle("headline", "lineHeight", Number(event.currentTarget.value))} class="mt-2 w-full accent-black dark:accent-white" />
      </label>
      <label class="space-y-1">Jarak huruf <span class="font-mono text-neutral-500">{Number(headline.letterSpacing).toFixed(1)}px</span>
        <input type="range" min="-6" max="10" step="0.1" value={headline.letterSpacing} aria-label="Jarak huruf judul" on:input={(event) => setStyle("headline", "letterSpacing", Number(event.currentTarget.value))} class="mt-2 w-full accent-black dark:accent-white" />
      </label>
      {#if !adaptiveHeadline}
        <label class="flex min-h-11 items-center gap-2 sm:col-span-2"><input type="checkbox" checked={!headline.autoFit} on:change={(event) => setStyle("headline", "autoFit", !event.currentTarget.checked)} class="h-5 w-5 accent-black dark:accent-white" /> Gunakan ukuran judul persis seperti angka di atas</label>
      {/if}
    </div>
  </details>

  <details>
    <summary class="min-h-11 flex cursor-pointer items-center justify-between gap-3 border-b border-neutral-100 py-3 font-semibold text-neutral-800 dark:border-white/10 dark:text-slate-200"><span>Kategori</span><span class="text-[10px] font-normal text-neutral-500">Badge</span></summary>
    <div class="grid grid-cols-1 gap-3 py-3 sm:grid-cols-2">
      <label class="space-y-1">Font
        <select value={category.fontFamily} on:change={(event) => setStyle("category", "fontFamily", event.currentTarget.value)} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white">{#each EDITORIAL_FONT_OPTIONS as font}<option value={font.id}>{font.label}</option>{/each}</select>
      </label>
      <label class="space-y-1">Ukuran (px)<input type="number" min="10" max="80" step="1" value={category.fontSize} on:input={(event) => setStyle("category", "fontSize", Number(event.currentTarget.value))} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white" /></label>
      <label class="space-y-1">Ketebalan
        <select value={category.fontWeight} on:change={(event) => setStyle("category", "fontWeight", Number(event.currentTarget.value))} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white"><option value="400">Regular</option><option value="500">Medium</option><option value="600">Semibold</option><option value="700">Bold</option><option value="800">Extra bold</option><option value="900">Black</option></select>
      </label>
      <label class="space-y-1">Warna teks<div class="flex gap-2"><input type="color" value={category.color} aria-label="Warna teks kategori" on:input={(event) => setStyle("category", "color", event.currentTarget.value)} class="h-11 w-12 rounded border p-1" /><input type="text" value={category.color} aria-label="Kode warna kategori" on:input={(event) => setStyle("category", "color", event.currentTarget.value)} class="min-h-11 min-w-0 flex-1 rounded-lg border px-2 uppercase dark:bg-[#0B0D11] dark:text-white" /></div></label>
      <label class="space-y-1">Warna latar<div class="flex gap-2"><input type="color" value={category.backgroundColor} aria-label="Warna latar kategori" on:input={(event) => setStyle("category", "backgroundColor", event.currentTarget.value)} class="h-11 w-12 rounded border p-1" /><input type="text" value={category.backgroundColor} aria-label="Kode warna latar kategori" on:input={(event) => setStyle("category", "backgroundColor", event.currentTarget.value)} class="min-h-11 min-w-0 flex-1 rounded-lg border px-2 uppercase dark:bg-[#0B0D11] dark:text-white" /></div></label>
    </div>
  </details>

  {#if showSource}
    <details>
      <summary class="min-h-11 flex cursor-pointer items-center justify-between gap-3 border-b border-neutral-100 py-3 font-semibold text-neutral-800 dark:border-white/10 dark:text-slate-200"><span>Sumber & Copyright</span><span class="text-[10px] font-normal text-neutral-500">Kredit media</span></summary>
      <div class="space-y-3 py-3">
        {#if showSourceInput}
          <label class="space-y-1">Sumber Post / Copyright
            <input type="text" value={source} aria-label="Sumber Post atau Copyright" on:input={(event) => dispatch("sourceChange", event.currentTarget.value)} placeholder="© Pemilik karya / sumber media" class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 text-neutral-900 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white" />
          </label>
          {#if sourceSuggestion}
            <button type="button" on:click={() => dispatch("applySource", sourceSuggestion)} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-neutral-50 px-3 text-left text-[11px] text-neutral-800 hover:border-black dark:border-white/20 dark:bg-white/5 dark:text-slate-200 dark:hover:border-white">Gunakan sumber terdeteksi: {sourceSuggestion}</button>
          {/if}
        {/if}
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label class="space-y-1">Font
            <select value={sourceStyle.fontFamily} on:change={(event) => setStyle("source", "fontFamily", event.currentTarget.value)} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white">{#each EDITORIAL_FONT_OPTIONS as font}<option value={font.id}>{font.label}</option>{/each}</select>
          </label>
          <label class="space-y-1">Ukuran (px)<input type="number" min="10" max="60" step="1" value={sourceStyle.fontSize} on:input={(event) => setStyle("source", "fontSize", Number(event.currentTarget.value))} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white" /></label>
          <label class="space-y-1">Ketebalan
            <select value={sourceStyle.fontWeight} on:change={(event) => setStyle("source", "fontWeight", Number(event.currentTarget.value))} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white"><option value="400">Regular</option><option value="500">Medium</option><option value="600">Semibold</option><option value="700">Bold</option><option value="800">Extra bold</option><option value="900">Black</option></select>
          </label>
          <label class="space-y-1">Warna<div class="flex gap-2"><input type="color" value={sourceStyle.color} aria-label="Warna sumber" on:input={(event) => setStyle("source", "color", event.currentTarget.value)} class="h-11 w-12 rounded border p-1" /><input type="text" value={sourceStyle.color} aria-label="Kode warna sumber" on:input={(event) => setStyle("source", "color", event.currentTarget.value)} class="min-h-11 min-w-0 flex-1 rounded-lg border px-2 uppercase dark:bg-[#0B0D11] dark:text-white" /></div></label>
        </div>
      </div>
    </details>
  {/if}

  {#if showLogo}
    <div class="grid grid-cols-1 gap-3 border-t border-neutral-100 pt-3 dark:border-white/10 sm:grid-cols-3">
      <label class="space-y-1">Ukuran logo <span class="font-mono text-neutral-500">{Math.round(Number(value.logoScale ?? 1) * 100)}%</span>
        <input type="range" min="0.4" max="1.8" step="0.05" value={value.logoScale ?? 1} aria-label="Ukuran logo" on:input={(event) => setTop("logoScale", Number(event.currentTarget.value))} class="mt-2 w-full accent-black dark:accent-white" />
      </label>
      <label class="space-y-1">Posisi logo
        <select value={value.logoPosition || "left"} aria-label="Posisi logo" on:change={(event) => setTop("logoPosition", event.currentTarget.value)} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-2 text-neutral-900 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white"><option value="left">Kiri atas</option><option value="center">Tengah atas</option><option value="right">Kanan atas</option></select>
      </label>
      <label class="flex min-h-11 items-center gap-2"><input type="checkbox" checked={value.logoVisible !== false} on:change={(event) => setTop("logoVisible", event.currentTarget.checked)} class="h-5 w-5 accent-black dark:accent-white" /> Tampilkan logo</label>
    </div>
  {/if}
</div>
