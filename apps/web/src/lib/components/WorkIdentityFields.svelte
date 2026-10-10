<script lang="ts">
  import type { WorkIdentity } from "@mokusocial/shared";
  export let value: WorkIdentity = { title: "", entityType: "anime", season: "" };
  export let disabled = false;
</script>

<fieldset {disabled}>
  <legend class="form-label fw-bold">Identitas Anime / Film</legend>
  <p class="form-hint mb-3">Opsional. Isi judul dan format yang Anda ketahui; identitas ini disimpan dan digunakan untuk caption.</p>
  <div class="row g-3">
    <div class="col-12">
      <label class="form-label" for="work-identity-title">Judul anime / film / topik</label>
      <input id="work-identity-title" type="text" maxlength="512" bind:value={value.title} placeholder="Contoh: Another" class="form-control" />
    </div>
    <div class="col-sm-6">
      <label class="form-label" for="work-identity-type">Tipe</label>
      <select id="work-identity-type" bind:value={value.entityType} on:change={() => { if (value.entityType === 'general') value.season = ''; }} class="form-select">
        <option value="anime">Anime</option><option value="film">Film</option><option value="general">Berita / topik umum</option>
      </select>
    </div>
    <div class="col-sm-6">
      <label class="form-label" for="work-identity-season">Season / Format</label>
      <select id="work-identity-season" bind:value={value.season} disabled={disabled || value.entityType === 'general'} class="form-select">
        <option value="">Tidak ada / umum</option>
        {#each ['Season 1', 'Season 2', 'Season 3', 'Season 4', 'OVA', 'Movie', 'Short Anime'] as season}<option value={season}>{season}</option>{/each}
      </select>
    </div>
  </div>
</fieldset>
