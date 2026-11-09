<script lang="ts">
  import type { WorkIdentity } from "@mokusocial/shared";
  import { SEASON_IDENTITY_TYPES, WORK_IDENTITY_TYPES } from "@mokusocial/shared/src/work-identity";
  import { DEFAULT_WORK_KINDS } from "@mokusocial/caption-engine/src/work-kinds";
  import * as Field from "$lib/components/ui/field/index.js";
  import * as NativeSelect from "$lib/components/ui/native-select/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";

  /** `legend={false}`: a folding card around the fields already names them (the caption panel). */
  let { value = $bindable({ title: "", entityType: "anime", season: "" }), disabled = false, legend = true }: { value?: WorkIdentity; disabled?: boolean; legend?: boolean } = $props();
  const SEASONS = ["Season 1", "Season 2", "Season 3", "Season 4", "OVA", "Movie", "Short Anime"];
  const hasSeason = $derived(SEASON_IDENTITY_TYPES.includes(value.entityType));
  const PLACEHOLDER: Record<string, string> = { anime: "Contoh: Another", film: "Contoh: Perfect Blue", series: "Contoh: Alice in Borderland", music: "Contoh: milet", game: "Contoh: Monster Hunter Wilds", person: "Contoh: Kana Hanazawa", event: "Contoh: Anime Festival Asia Jakarta", general: "Contoh: Tren cosplay 2026" };
</script>

<Field.Set {disabled} class="min-w-0 gap-4">
  <div class="grid gap-1">
    <Field.Legend class={legend ? "mb-0 text-sm font-semibold" : "sr-only"}>Identitas karya</Field.Legend>
    <Field.Description class="text-xs">Opsional. Apa yang dibahas: anime, film, serial, musik, game, tokoh, event, atau topik umum. Caption dan badge desain mengikutinya; tanpa isian, jenisnya ditebak dari teks.</Field.Description>
  </div>
  <div class="grid gap-4 sm:grid-cols-2">
    <div class="grid gap-2 sm:col-span-2">
      <Label for="work-identity-title">Judul / nama</Label>
      <Input id="work-identity-title" type="text" maxlength={512} bind:value={value.title} placeholder={PLACEHOLDER[value.entityType] ?? "Contoh: Another"} />
    </div>
    <div class="grid min-w-0 gap-2">
      <Label for="work-identity-type">Jenis</Label>
      <NativeSelect.Root id="work-identity-type" class="w-full" bind:value={value.entityType} onchange={(event) => { if (!SEASON_IDENTITY_TYPES.includes(event.currentTarget.value as WorkIdentity["entityType"])) value.season = ""; }}>
        {#each WORK_IDENTITY_TYPES as kind (kind)}<NativeSelect.Option value={kind}>{DEFAULT_WORK_KINDS[kind].label}</NativeSelect.Option>{/each}
      </NativeSelect.Root>
      <span class="text-muted-foreground text-xs">{DEFAULT_WORK_KINDS[value.entityType]?.hint ?? ""}</span>
    </div>
    <div class="grid min-w-0 gap-2">
      <Label for="work-identity-season">Season / Format</Label>
      <NativeSelect.Root id="work-identity-season" class="w-full" bind:value={value.season} disabled={disabled || !hasSeason}>
        <NativeSelect.Option value="">Tidak ada / umum</NativeSelect.Option>
        {#each SEASONS as season (season)}<NativeSelect.Option value={season}>{season}</NativeSelect.Option>{/each}
      </NativeSelect.Root>
    </div>
  </div>
</Field.Set>
