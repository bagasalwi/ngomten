<script lang="ts">
  import type { WorkIdentity } from "@mokusocial/shared";
  import * as Field from "$lib/components/ui/field/index.js";
  import * as NativeSelect from "$lib/components/ui/native-select/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";

  /** `legend={false}`: a folding card around the fields already names them (the caption panel). */
  let { value = $bindable({ title: "", entityType: "anime", season: "" }), disabled = false, legend = true }: { value?: WorkIdentity; disabled?: boolean; legend?: boolean } = $props();
  const SEASONS = ["Season 1", "Season 2", "Season 3", "Season 4", "OVA", "Movie", "Short Anime"];
</script>

<Field.Set {disabled} class="min-w-0 gap-4">
  <div class="grid gap-1">
    <Field.Legend class={legend ? "mb-0 text-sm font-semibold" : "sr-only"}>Identitas Anime / Film</Field.Legend>
    <Field.Description class="text-xs">Opsional. Isi judul dan format yang Anda ketahui; identitas ini disimpan dan digunakan untuk caption.</Field.Description>
  </div>
  <div class="grid gap-4 sm:grid-cols-2">
    <div class="grid gap-2 sm:col-span-2">
      <Label for="work-identity-title">Judul anime / film / topik</Label>
      <Input id="work-identity-title" type="text" maxlength={512} bind:value={value.title} placeholder="Contoh: Another" />
    </div>
    <div class="grid min-w-0 gap-2">
      <Label for="work-identity-type">Tipe</Label>
      <NativeSelect.Root id="work-identity-type" class="w-full" bind:value={value.entityType} onchange={(event) => { if (event.currentTarget.value === "general") value.season = ""; }}>
        <NativeSelect.Option value="anime">Anime</NativeSelect.Option>
        <NativeSelect.Option value="film">Film</NativeSelect.Option>
        <NativeSelect.Option value="general">Berita / topik umum</NativeSelect.Option>
      </NativeSelect.Root>
    </div>
    <div class="grid min-w-0 gap-2">
      <Label for="work-identity-season">Season / Format</Label>
      <NativeSelect.Root id="work-identity-season" class="w-full" bind:value={value.season} disabled={disabled || value.entityType === "general"}>
        <NativeSelect.Option value="">Tidak ada / umum</NativeSelect.Option>
        {#each SEASONS as season (season)}<NativeSelect.Option value={season}>{season}</NativeSelect.Option>{/each}
      </NativeSelect.Root>
    </div>
  </div>
</Field.Set>
