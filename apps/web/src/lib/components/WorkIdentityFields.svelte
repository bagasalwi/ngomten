<script lang="ts">
  import type { WorkIdentity } from "@mokusocial/shared";
  export let value: WorkIdentity = { title: "", entityType: "anime", season: "" };
  export let disabled = false;
</script>

<fieldset {disabled} class="space-y-3">
  <legend class="text-sm font-semibold text-neutral-900 dark:text-white">Identitas Anime / Film</legend>
  <p class="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">Opsional. Isi judul dan format yang Anda ketahui; identitas ini disimpan dan digunakan untuk caption.</p>
  <div class="grid gap-3 sm:grid-cols-2">
    <label class="block min-w-0 sm:col-span-2">
      <span class="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300">Judul anime / film / topik</span>
      <input type="text" maxlength="512" bind:value={value.title} placeholder="Contoh: Another" class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-base text-neutral-900 focus-visible:outline-2 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white" />
    </label>
    <label class="block min-w-0">
      <span class="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300">Tipe</span>
      <select bind:value={value.entityType} on:change={() => { if (value.entityType === 'general') value.season = ''; }} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm text-neutral-900 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white">
        <option value="anime">Anime</option><option value="film">Film</option><option value="general">Berita / topik umum</option>
      </select>
    </label>
    <label class="block min-w-0">
      <span class="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-300">Season / Format</span>
      <select bind:value={value.season} disabled={disabled || value.entityType === 'general'} class="min-h-11 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm text-neutral-900 disabled:opacity-50 dark:border-white/20 dark:bg-[#0B0D11] dark:text-white">
        <option value="">Tidak ada / umum</option>
        {#each ['Season 1', 'Season 2', 'Season 3', 'Season 4', 'OVA', 'Movie', 'Short Anime'] as season}<option value={season}>{season}</option>{/each}
      </select>
    </label>
  </div>
</fieldset>
