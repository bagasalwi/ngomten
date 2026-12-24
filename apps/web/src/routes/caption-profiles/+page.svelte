<script lang="ts">
  import { page } from "$app/stores";
  import { untrack, type Snippet } from "svelte";
  import { invalidateAll } from "$app/navigation";
  import { toRuns } from "$lib/bold-text";
  import { toast } from "svelte-sonner";
  import { assembleCaptionSystemPrompt } from "@ngomten/caption-engine";
  import { CONTENT_TYPE_IDS, DEFAULT_CONTENT_TYPES, type ContentTypeId } from "@ngomten/caption-engine/src/content-types";
  import { DEFAULT_WORK_KINDS, WORK_KIND_IDS, type WorkKindId } from "@ngomten/caption-engine/src/work-kinds";
  import { EDITORIAL_MAX_RETRIES, EDITORIAL_RULES, defaultEditorialSwitches, type EditorialSwitches } from "@ngomten/caption-engine/src/editorial-rules";
  import type { FranchiseCopyright } from "@ngomten/caption-engine/src/franchise-copyright";
  import FoldCard from "$lib/components/FoldCard.svelte";
  import EmptyState from "$lib/components/EmptyState.svelte";
  import { Switch } from "$lib/components/ui/switch/index.js";
  import { EMPTY_CAPTION_STYLE, normalizeCaptionStyle, sameCaptionStyle, type CaptionStyle } from "@ngomten/caption-engine/src/style";
  import CaptionStyleFields from "$lib/components/caption/CaptionStyleFields.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import Segmented from "$lib/components/Segmented.svelte";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as NativeSelect from "$lib/components/ui/native-select/index.js";
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";

  let { data } = $props();
  let profiles = $state<any[]>(untrack(() => [...data.profiles]));
  // Generation uses the oldest active profile.
  const usedId = $derived(profiles.find((profile) => profile.isActive)?.id || "");
  const workspaceName = $derived($page.data?.workspace?.name || "workspace ini");

  const LANGUAGES = [
    { id: "id", label: "Indonesia" }, { id: "en", label: "Inggris" }, { id: "ja", label: "Jepang" }, { id: "ko", label: "Korea" }, { id: "ms", label: "Melayu" },
  ];
  const languageLabel = (id: string) => LANGUAGES.find((language) => language.id === id)?.label || id;

  let busy = $state("");

  // Edit dialog
  let editOpen = $state(false);
  let editingProfile = $state<any>(null);
  let isSaving = $state(false);
  let saveError = $state("");
  let form = $state({ name: "", trigger: "", language: "id", description: "", systemPrompt: "", formatInstruction: "", styleInstruction: "", footerInstruction: "", disclaimer: "" });
  // What the AI receives with these fields (the same assembly the caption engine uses).
  const assembled = $derived(assembleCaptionSystemPrompt(form));

  function openEditModal(profile: any) {
    editingProfile = profile;
    form = {
      name: profile.name || "", trigger: profile.trigger || "", language: profile.language || "id", description: profile.description || "",
      systemPrompt: profile.systemPrompt || "", formatInstruction: profile.formatInstruction || "", styleInstruction: profile.styleInstruction || "",
      footerInstruction: profile.footerInstruction || "", disclaimer: profile.disclaimer || "",
    };
    saveError = "";
    editOpen = true;
  }

  async function request(url: string, method: string, body?: unknown) {
    const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.error) throw new Error(payload.error || payload.message || "Permintaan gagal. Coba lagi.");
    return payload;
  }

  async function handleSaveProfile(event: SubmitEvent) {
    event.preventDefault();
    if (!editingProfile) return;
    if (!form.name.trim() || !form.trigger.trim() || !form.systemPrompt.trim()) {
      saveError = "Nama, trigger, dan system prompt wajib diisi.";
      return;
    }
    isSaving = true;
    saveError = "";
    try {
      const result = await request(`/api/caption-profiles/${editingProfile.id}`, "PATCH", { ...form, name: form.name.trim(), trigger: form.trigger.trim(), description: form.description.trim() });
      profiles = profiles.map((profile) => (profile.id === editingProfile.id ? result.profile : profile));
      toast.success(`Profil “${result.profile.name}” disimpan.`);
      editOpen = false;
    } catch (err: any) {
      saveError = err.message || "Profil gagal disimpan.";
    } finally {
      isSaving = false;
    }
  }

  async function useProfile(profile: any) {
    busy = profile.id;
    try {
      const result = await request(`/api/caption-profiles/${profile.id}`, "PATCH", { isActive: true });
      profiles = profiles.map((item) => (item.id === profile.id ? result.profile : { ...item, isActive: false }));
      toast.success(`Caption baru memakai “${profile.name}”.`);
    } catch (err: any) {
      toast.error(err.message || "Profil gagal dipilih.");
    } finally {
      busy = "";
    }
  }

  // Caption pertama (workspace_prefs: firstCaption): the AI's best of three is used by itself, or the three are shown to pick from.
  let firstCaption = $state<"auto" | "choose">(untrack(() => data.firstCaption));
  let savingFirst = $state(false);
  async function saveFirstCaption(next: "auto" | "choose") {
    if (next === firstCaption) return;
    const previous = firstCaption;
    firstCaption = next;
    savingFirst = true;
    try {
      await request("/api/workspace-prefs", "PATCH", { firstCaption: next });
      toast.success(next === "choose" ? "Konten baru menampilkan 3 pilihan caption." : "Caption pertama dipilih otomatis.");
    } catch (err: any) {
      firstCaption = previous;
      toast.error(err.message || "Belum tersimpan. Coba lagi.");
    } finally {
      savingFirst = false;
    }
  }

  // Belajar dari hasil editan (workspace_prefs: learnFromEdits): finished titles and captions as examples of the next draft.
  let learning = $state(untrack(() => data.learning.on));
  let savingLearning = $state(false);
  async function saveLearning(next: boolean) {
    learning = next;
    savingLearning = true;
    try {
      await request("/api/workspace-prefs", "PATCH", { learnFromEdits: next });
      toast.success(next ? "Draft berikutnya meniru hasil editan Anda." : "Draft berikutnya tidak lagi meniru hasil editan.");
      await invalidateAll();
    } catch (err: any) {
      learning = !next;
      toast.error(err.message || "Belum tersimpan. Coba lagi.");
    } finally {
      savingLearning = false;
    }
  }

  // Gaya awal di editor (caption_style_defaults): what a first caption and the caption panel start with in place of the type's mode.
  let savedStyle = $state<CaptionStyle | null>(untrack(() => data.captionStyle ?? null));
  let styleDraft = $state<CaptionStyle>(normalizeCaptionStyle(untrack(() => data.captionStyle ?? EMPTY_CAPTION_STYLE)));
  let styleBusy = $state(false);
  const styleChanged = $derived(!sameCaptionStyle(styleDraft, savedStyle ?? EMPTY_CAPTION_STYLE));

  async function saveStyle() {
    styleBusy = true;
    try {
      const result = await request("/api/caption-style", "PUT", styleDraft);
      savedStyle = result.style;
      styleDraft = normalizeCaptionStyle(result.style ?? EMPTY_CAPTION_STYLE);
      toast.success(result.style ? "Gaya awal disimpan. Editor memakainya untuk caption berikutnya." : "Gaya awal dikosongkan.");
    } catch (err: any) {
      toast.error(err.message || "Gaya caption gagal disimpan.");
    } finally {
      styleBusy = false;
    }
  }

  async function forgetStyle() {
    styleBusy = true;
    try {
      await request("/api/caption-style", "DELETE");
      savedStyle = null;
      styleDraft = normalizeCaptionStyle(EMPTY_CAPTION_STYLE);
      toast.success("Gaya awal dihapus. Editor mulai dari profil caption.");
    } catch (err: any) {
      toast.error(err.message || "Gaya caption gagal dihapus.");
    } finally {
      styleBusy = false;
    }
  }

  // --- Tipe konten presets and style rules (app_settings, /api/caption-rules) ---
  const presetDraft = $state<Record<ContentTypeId, { headline: string; caption: string; tagline: string | null; category: string | null }>>(untrack(() => Object.fromEntries(CONTENT_TYPE_IDS.map((id) => [id, { headline: data.presets[id].headline, caption: data.presets[id].caption, tagline: data.presets[id].tagline, category: data.presets[id].category }])) as any));
  let presetsBusy = $state(false);
  let savedPresets = $state(untrack(() => JSON.stringify(presetDraft)));
  const presetsDirty = $derived(JSON.stringify(presetDraft) !== savedPresets);
  const presetChanged = (id: ContentTypeId) => (["headline", "caption", "tagline"] as const).some((key) => (presetDraft[id][key] ?? null) !== (DEFAULT_CONTENT_TYPES[id][key] ?? null));
  // Jenis karya (work-kinds.ts): how a caption is written per kind and its filler hashtags, per workspace.
  const kindDraft = $state<Record<WorkKindId, { guidance: string; hashtags: string }>>(untrack(() => Object.fromEntries(WORK_KIND_IDS.map((id) => [id, { guidance: data.kinds[id].guidance, hashtags: data.kinds[id].hashtags.join(" ") }])) as any));
  let kindsBusy = $state(false);
  let savedKinds = $state(untrack(() => JSON.stringify(kindDraft)));
  const kindsDirty = $derived(JSON.stringify(kindDraft) !== savedKinds);
  const kindChanged = (id: WorkKindId) => kindDraft[id].guidance !== DEFAULT_WORK_KINDS[id].guidance || kindDraft[id].hashtags !== DEFAULT_WORK_KINDS[id].hashtags.join(" ");
  async function saveKinds() {
    kindsBusy = true;
    try {
      const body = await request("/api/caption-rules", "PUT", { kinds: kindDraft });
      for (const id of WORK_KIND_IDS) kindDraft[id] = { guidance: body.kinds[id].guidance, hashtags: body.kinds[id].hashtags.join(" ") };
      savedKinds = JSON.stringify(kindDraft);
      toast.success("Jenis karya disimpan.");
    } catch (err: any) { toast.error(err.message || "Preset jenis karya gagal disimpan."); } finally { kindsBusy = false; }
  }
  function resetKind(id: WorkKindId) {
    kindDraft[id] = { guidance: DEFAULT_WORK_KINDS[id].guidance, hashtags: DEFAULT_WORK_KINDS[id].hashtags.join(" ") };
  }
  async function savePresets() {
    presetsBusy = true;
    try {
      await request("/api/caption-rules", "PUT", { presets: presetDraft });
      savedPresets = JSON.stringify(presetDraft);
      toast.success("Tipe konten disimpan. Caption berikutnya memakainya.");
    } catch (err: any) { toast.error(err.message || "Preset gagal disimpan."); } finally { presetsBusy = false; }
  }
  function resetPreset(id: ContentTypeId) {
    presetDraft[id] = { headline: DEFAULT_CONTENT_TYPES[id].headline, caption: DEFAULT_CONTENT_TYPES[id].caption, tagline: DEFAULT_CONTENT_TYPES[id].tagline, category: DEFAULT_CONTENT_TYPES[id].category };
  }
  let bannedText = $state(untrack(() => data.rules.banned.join("\n")));
  let savedBanned = $state(untrack(() => bannedText));
  const bannedDirty = $derived(bannedText !== savedBanned);
  let examples = $state<any[]>(untrack(() => [...data.rules.examples].reverse()));
  let rulesBusy = $state(false);
  async function saveBanned() {
    rulesBusy = true;
    try {
      const result = await request("/api/caption-rules", "PUT", { banned: bannedText.split("\n").map((line) => line.trim()).filter(Boolean) });
      bannedText = result.rules.banned.join("\n");
      savedBanned = bannedText;
      toast.success("Daftar larangan disimpan.");
    } catch (err: any) { toast.error(err.message || "Daftar larangan gagal disimpan."); } finally { rulesBusy = false; }
  }
  // Aturan redaksi: the editorial bans, each switchable per Tipe konten.
  function copyOf<T>(value: T): T {
    return JSON.parse(JSON.stringify(value));
  }
  let editorialDraft = $state<EditorialSwitches>(untrack(() => copyOf(data.rules.editorial)));
  let savedEditorial = $state(untrack(() => JSON.stringify(data.rules.editorial)));
  const editorialChanged = $derived(JSON.stringify(editorialDraft) !== savedEditorial);
  let editorialBusy = $state(false);
  async function saveEditorial() {
    editorialBusy = true;
    try {
      const result = await request("/api/caption-rules", "PUT", { editorial: $state.snapshot(editorialDraft) });
      editorialDraft = copyOf(result.rules.editorial);
      savedEditorial = JSON.stringify(result.rules.editorial);
      toast.success("Aturan redaksi disimpan. Caption berikutnya memakainya.");
    } catch (err: any) { toast.error(err.message || "Aturan redaksi gagal disimpan."); } finally { editorialBusy = false; }
  }

  // Hak cipta per franchise: the only copyright lines a caption may write besides verified facts and web results about the work.
  type FranchiseRow = { id: string; match: string; copyright: string };
  const toRows = (list: FranchiseCopyright[]): FranchiseRow[] => list.map((item) => ({ id: item.id, match: item.match.join(", "), copyright: item.copyright }));
  let franchiseRows = $state<FranchiseRow[]>(untrack(() => toRows(data.rules.franchises)));
  let savedFranchises = $state(untrack(() => JSON.stringify(toRows(data.rules.franchises))));
  const franchisesChanged = $derived(JSON.stringify(franchiseRows) !== savedFranchises);
  const incompleteRow = (row: FranchiseRow) => !row.match.trim() !== !row.copyright.trim();
  let franchisesBusy = $state(false);
  let franchiseError = $state("");
  let franchiseSeq = 0;
  function addFranchise() {
    franchiseSeq += 1;
    franchiseRows.push({ id: `fr_${Date.now().toString(36)}${franchiseSeq}`, match: "", copyright: "" });
  }
  async function saveFranchises() {
    franchiseError = "";
    if (franchiseRows.some(incompleteRow)) {
      franchiseError = "Isi kata pencocok dan baris hak cipta di setiap baris, atau hapus barisnya.";
      return;
    }
    franchisesBusy = true;
    try {
      const rows = franchiseRows.filter((row) => row.match.trim() && row.copyright.trim());
      const result = await request("/api/caption-rules", "PUT", { franchises: rows.map((row) => ({ id: row.id, match: row.match.split(","), copyright: row.copyright })) });
      franchiseRows = toRows(result.rules.franchises);
      savedFranchises = JSON.stringify(franchiseRows);
      toast.success(result.rules.franchises.length ? "Hak cipta franchise disimpan." : "Daftar hak cipta franchise dikosongkan.");
    } catch (err: any) { toast.error(err.message || "Hak cipta franchise gagal disimpan."); } finally { franchisesBusy = false; }
  }

  async function removeExample(id: string) {
    try {
      await request("/api/caption-rules/examples", "DELETE", { id });
      examples = examples.filter((example) => example.id !== id);
      toast.success("Contoh dihapus.");
    } catch (err: any) { toast.error(err.message || "Contoh gagal dihapus."); }
  }

  async function createStarter() {
    busy = "new";
    try {
      const result = await request("/api/caption-profiles", "POST");
      profiles = [...profiles, result.profile];
      toast.success("Profil awal dibuat. Sesuaikan gaya dan penutupnya.");
      openEditModal(result.profile);
    } catch (err: any) {
      toast.error(err.message || "Profil gagal dibuat.");
    } finally {
      busy = "";
    }
  }
</script>

<svelte:head><title>Profil caption · Ngomten</title></svelte:head>

{#snippet promptPreview(text: string)}
  <details class="group">
    <summary class="hover:text-foreground flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium">
      <Icon name="chevron-right" class="transition-transform group-open:rotate-90" />Prompt yang dikirim ke AI <span class="text-muted-foreground font-mono text-xs">({text.length} karakter)</span>
    </summary>
    <pre class="box-note mt-2 max-h-80 overflow-y-auto font-mono text-xs leading-relaxed whitespace-pre-wrap">{text}</pre>
  </details>
{/snippet}

{#snippet unsaved()}<span class="text-muted-foreground me-auto inline-flex items-center gap-1.5 text-xs"><span class="size-2 rounded-full bg-amber-500" aria-hidden="true"></span>Belum disimpan</span>{/snippet}

<!-- A setting among others: one row with what it is set to, opened to change it. -->
{#snippet foldRow(id: string, title: string, hint: string, changed: boolean, body: Snippet)}
  <details class="group" data-testid={id}>
    <summary class="hover:bg-muted/40 flex min-h-12 cursor-pointer list-none items-center gap-3 px-3 py-2 [&::-webkit-details-marker]:hidden">
      <span class="grid min-w-0 flex-1 gap-0.5"><span class="text-sm font-medium">{title}</span><span class="text-muted-foreground text-xs">{hint}</span></span>
      {#if changed}<Badge variant="secondary">Diubah</Badge>{/if}
      <Icon name="chevron-down" size={16} class="text-muted-foreground shrink-0 transition-transform group-open:rotate-180" />
    </summary>
    <div class="grid gap-3 px-3 pt-1 pb-3">{@render body()}</div>
  </details>
{/snippet}

<div data-slot="page">
  <PageHeader title="Profil caption" description={`Cara AI menulis caption di ${workspaceName}. Berlaku untuk caption berikutnya; provider AI-nya diatur App Admin.`}>
    {#snippet actions()}
      {#if profiles.length}<Button variant="outline" onclick={createStarter} disabled={busy === "new"}><Icon name="plus" />Profil baru</Button>{/if}
    {/snippet}
  </PageHeader>

  <!-- The profile first: it is what every caption is written with. -->
  {#if profiles.length}
    {#each profiles as prof (prof.id)}
      <FoldCard title={prof.name} titleId={`profile-${prof.id}`} note={prof.id === usedId ? "Dipakai untuk caption" : "Tidak dipakai"} data-testid="caption-profile">
        {#snippet description()}{prof.description || `${languageLabel(prof.language)}, versi ${prof.version}`}{/snippet}
        <div class="flex flex-wrap items-center gap-2">
          <Badge variant={prof.id === usedId ? "secondary" : "outline"}>{prof.id === usedId ? "Dipakai untuk caption" : "Tidak dipakai"}</Badge>
          <Badge variant="outline" class="font-mono font-normal">{prof.trigger}</Badge>
          <span class="text-muted-foreground text-xs">{languageLabel(prof.language)} · versi {prof.version}</span>
          <span class="flex gap-2 sm:ms-auto">
            {#if prof.id !== usedId}<Button variant="ghost" size="sm" onclick={() => useProfile(prof)} disabled={busy === prof.id}>Pakai profil ini</Button>{/if}
            <Button variant="outline" size="sm" onclick={() => openEditModal(prof)}><Icon name="pen" />Ubah</Button>
          </span>
        </div>
        <dl class="box-flush divide-y text-sm">
          {#each [["Format", prof.formatInstruction], ["Gaya", prof.styleInstruction], ["Penutup", prof.footerInstruction], ["Kalimat penafian", prof.disclaimer]] as [label, value] (label)}
            <div class="grid gap-x-4 gap-y-0.5 px-3 py-2.5 sm:grid-cols-[9rem_minmax(0,1fr)]"><dt class="text-muted-foreground">{label}</dt><dd>{value || "Belum diisi"}</dd></div>
          {/each}
        </dl>
        {@render promptPreview(assembleCaptionSystemPrompt(prof))}
      </FoldCard>
    {/each}
  {:else}
    <EmptyState card icon="captions" text="Belum ada profil caption, jadi caption memakai gaya standar."><Button variant="outline" onclick={createStarter} disabled={busy === "new"}><Icon name="plus" />Buat profil</Button></EmptyState>
  {/if}

  <!-- What a new content's first caption does (workspace_prefs: firstCaption). -->
  <FoldCard title="Caption pertama" titleId="first-caption-title" note={firstCaption === "auto" ? "Pilih otomatis" : "Tampilkan 3 pilihan"}
    description="Untuk konten baru AI menulis tiga caption sekaligus: satu langsung dipakai, atau ketiganya ditampilkan untuk Anda pilih.">
    <div class="grid gap-2">
      <Segmented role="radiogroup" labelledby="first-caption-title" fill="phone" value={firstCaption} onselect={(next) => void saveFirstCaption(next)} disabled={savingFirst}
        items={[{ value: "auto", label: "Pilih otomatis", testid: "first-caption-auto" }, { value: "choose", label: "Tampilkan 3 pilihan", testid: "first-caption-choose" }]} />
      <p class="text-muted-foreground text-xs">{firstCaption === "auto"
        ? "AI memakai pilihan yang paling cocok. Dua lainnya tetap bisa dibuka di Caption."
        : "Ketiga pilihan terbuka di atas panel Caption begitu konten siap. Saran AI dipakai sementara supaya judul desain terisi, sampai Anda memilih."}</p>
    </div>
  </FoldCard>

  <!-- The next draft learns from what was rendered (content-engine/finished-work.ts). -->
  <FoldCard title="Belajar dari hasil editan" titleId="learning-title" note={learning ? (data.learning.count ? `${data.learning.count} judul` : "Belum ada contoh") : "Mati"} data-testid="learning"
    description="AI meniru judul dan caption yang akhirnya Anda pakai: cara menulisnya, panjangnya, dan bagian yang ditebalkan. Isinya tidak disalin.">
    <div class="grid gap-3">
      <div class="flex items-center justify-between gap-4">
        <Label for="learn-from-edits" class="leading-snug">Pakai konten yang sudah dirender sebagai contoh</Label>
        <Switch id="learn-from-edits" checked={learning} onCheckedChange={(next) => void saveLearning(next)} disabled={savingLearning} />
      </div>
      {#if learning && data.learning.titles.length}
        <div class="grid gap-1.5">
          <p class="text-muted-foreground text-xs">Judul terbaru yang ditiru</p>
          <ul class="box-flush divide-y text-sm">
            {#each data.learning.titles as title (title)}<li class="px-3 py-2 leading-snug">{#each toRuns(title) as part, index (index)}{#if part.bold}<strong>{part.text}</strong>{:else}{part.text}{/if}{/each}</li>{/each}
          </ul>
        </div>
      {:else if learning}
        <p class="text-muted-foreground text-xs">Belum ada konten yang dirender di workspace ini. Contohnya terkumpul sendiri mulai dari tiga judul.</p>
      {/if}
      <p class="text-muted-foreground text-xs">Caption yang Anda tandai bagus tetap didahulukan.</p>
    </div>
  </FoldCard>

  <FoldCard title="Gaya awal di editor" note={savedStyle ? "Diatur sendiri" : "Ikut tipe konten"}
    description="Nada, panjang, dan catatan yang sudah terisi saat menulis caption. Kosongkan supaya mengikuti tipe kontennya.">
    <CaptionStyleFields bind:style={styleDraft} idPrefix="profile-style" disabled={styleBusy}>
      {#snippet footer()}
        <div class="flex flex-wrap items-center justify-end gap-2">
          {#if styleChanged}{@render unsaved()}{/if}
          {#if savedStyle}<Button variant="ghost" size="sm" onclick={forgetStyle} disabled={styleBusy}>Hapus gaya</Button>{/if}
          <Button size="sm" variant={styleChanged ? "default" : "outline"} onclick={saveStyle} disabled={styleBusy || !styleChanged}>{styleBusy ? "Menyimpan…" : "Simpan gaya"}</Button>
        </div>
      {/snippet}
    </CaptionStyleFields>
  </FoldCard>

  <FoldCard title="Tipe konten" note={`${CONTENT_TYPE_IDS.length} tipe`} description="Pola judul, aturan caption, dan tagline desain untuk tiap tipe yang dipilih saat Buat konten.">
    <div class="box-flush divide-y">
      {#each CONTENT_TYPE_IDS as id (id)}
        {#snippet body()}
          <div class="grid gap-3 md:grid-cols-2">
            <div class="grid content-start gap-1.5"><Label for={`preset-${id}-headline`}>Pola judul (instruksi untuk AI)</Label><Textarea id={`preset-${id}-headline`} rows={3} bind:value={presetDraft[id].headline} /></div>
            <div class="grid content-start gap-1.5"><Label for={`preset-${id}-caption`}>Aturan caption</Label><Textarea id={`preset-${id}-caption`} rows={3} bind:value={presetDraft[id].caption} /></div>
            <div class="grid content-start gap-1.5">
              <Label for={`preset-${id}-tagline`}>Tagline desain</Label>
              <Input id={`preset-${id}-tagline`} value={presetDraft[id].tagline ?? ""} placeholder="Kosong = tanpa tagline" disabled={presetDraft[id].tagline === null} oninput={(event) => (presetDraft[id].tagline = event.currentTarget.value)} />
              <label class="text-muted-foreground inline-flex items-center gap-2 text-xs"><input type="checkbox" class="accent-primary size-3.5" checked={presetDraft[id].tagline === null} onchange={(event) => (presetDraft[id].tagline = event.currentTarget.checked ? null : "")} />Pakai tagline brand (diatur di halaman Brand)</label>
            </div>
          </div>
          {#if presetChanged(id)}<Button variant="ghost" size="sm" class="justify-self-end" onclick={() => resetPreset(id)}>Kembalikan bawaan</Button>{/if}
        {/snippet}
        {@render foldRow(`preset-${id}`, DEFAULT_CONTENT_TYPES[id].label, DEFAULT_CONTENT_TYPES[id].hint, presetChanged(id), body)}
      {/each}
    </div>
    <div class="flex items-center justify-end gap-2">{#if presetsDirty}{@render unsaved()}{/if}<Button size="sm" variant={presetsDirty ? "default" : "outline"} onclick={savePresets} disabled={presetsBusy || !presetsDirty}>{presetsBusy ? "Menyimpan…" : "Simpan tipe konten"}</Button></div>
  </FoldCard>

  <FoldCard title="Jenis karya" note={`${WORK_KIND_IDS.length} jenis`} description="Cara caption ditulis dan hashtag pengisi untuk tiap jenis karya (Anime, Film, Musik, …), ditebak dari teksnya atau dipilih di Caption.">
    <div class="box-flush divide-y">
      {#each WORK_KIND_IDS as id (id)}
        {#snippet body()}
          <div class="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div class="grid content-start gap-1.5"><Label for={`kind-${id}-guidance`}>Cara menulis caption (instruksi untuk AI)</Label><Textarea id={`kind-${id}-guidance`} rows={4} bind:value={kindDraft[id].guidance} /></div>
            <div class="grid content-start gap-1.5">
              <Label for={`kind-${id}-hashtags`}>Hashtag pengisi</Label>
              <Input id={`kind-${id}-hashtags`} bind:value={kindDraft[id].hashtags} placeholder="#jpop #musikjepang" />
              <span class="text-muted-foreground text-xs">Dipakai bila AI menulis kurang dari 5 hashtag. Pisahkan dengan spasi.</span>
            </div>
          </div>
          <p class="text-muted-foreground text-xs">{DEFAULT_WORK_KINDS[id].dataBlock ? "Caption memuat blok data karya" : "Tanpa blok data karya"}{DEFAULT_WORK_KINDS[id].badge ? `, badge desain ${DEFAULT_WORK_KINDS[id].badge}` : ""}.</p>
          {#if kindChanged(id)}<Button variant="ghost" size="sm" class="justify-self-end" onclick={() => resetKind(id)}>Kembalikan bawaan</Button>{/if}
        {/snippet}
        {@render foldRow(`kind-${id}`, DEFAULT_WORK_KINDS[id].label, DEFAULT_WORK_KINDS[id].hint, kindChanged(id), body)}
      {/each}
    </div>
    <div class="flex items-center justify-end gap-2">{#if kindsDirty}{@render unsaved()}{/if}<Button size="sm" variant={kindsDirty ? "default" : "outline"} onclick={saveKinds} disabled={kindsBusy || !kindsDirty}>{kindsBusy ? "Menyimpan…" : "Simpan jenis karya"}</Button></div>
  </FoldCard>

  <FoldCard title="Larangan dan contoh" note={`${examples.length} contoh disetujui`} description="Frasa yang tidak boleh ditulis AI, dan caption yang ditiru nadanya (dari “Tandai contoh bagus” di editor, paling banyak 3 per caption).">
    <div class="grid gap-5 lg:grid-cols-2">
      <div class="grid content-start gap-2">
        <Label for="banned-phrases">Larangan (satu per baris)</Label>
        <Textarea id="banned-phrases" rows={8} bind:value={bannedText} class="font-mono text-xs" />
        <div class="flex flex-wrap items-center justify-end gap-2">
          {#if bannedDirty}{@render unsaved()}{/if}
          <Button variant="ghost" size="sm" onclick={() => (bannedText = data.defaultBanned.join("\n"))}>Kembalikan bawaan</Button>
          <Button size="sm" variant={bannedDirty ? "default" : "outline"} onclick={saveBanned} disabled={rulesBusy || !bannedDirty}>{rulesBusy ? "Menyimpan…" : "Simpan larangan"}</Button>
        </div>
      </div>
      <div class="grid content-start gap-2">
        <p class="text-sm font-medium">Contoh yang disetujui</p>
        {#if !examples.length}
          <p class="text-muted-foreground text-sm">Belum ada. Di editor, buka caption yang Anda anggap bagus lalu tekan “Tandai contoh bagus”.</p>
        {:else}
          <ul class="box-flush divide-y">
            {#each examples as example (example.id)}
              <li class="grid gap-1 px-3 py-2.5 text-sm">
                <div class="flex items-center gap-2">
                  <span class="min-w-0 flex-1 truncate font-medium">{example.headline || "(tanpa judul)"}</span>
                  <Button variant="ghost" size="icon-sm" class="text-muted-foreground -my-1 -me-1.5" onclick={() => removeExample(example.id)} aria-label={`Hapus contoh ${example.headline || "tanpa judul"}`}><Icon name="close" size={14} /></Button>
                </div>
                <p class="text-muted-foreground line-clamp-2 whitespace-pre-wrap">{example.caption}</p>
                {#if example.type || example.kind}<span class="flex gap-1">{#if example.type}<Badge variant="outline" class="font-normal">{DEFAULT_CONTENT_TYPES[example.type as ContentTypeId]?.label ?? example.type}</Badge>{/if}{#if example.kind}<Badge variant="outline" class="font-normal">{DEFAULT_WORK_KINDS[example.kind as WorkKindId]?.label ?? example.kind}</Badge>{/if}</span>{/if}
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    </div>
  </FoldCard>

  <FoldCard title="Aturan redaksi" titleId="editorial-heading" note={`${EDITORIAL_RULES.length} aturan`} data-testid="editorial-rules"
    description={`Yang aktif dikirim ke AI. Pilihan yang melanggar ditulis ulang otomatis (paling banyak ${EDITORIAL_MAX_RETRIES} kali), lalu kalimat yang masih melanggar dibuang.`}>
    <div class="box-flush divide-y">
      {#each EDITORIAL_RULES as rule (rule.id)}
        <div role="group" aria-labelledby={`editorial-${rule.id}-label`} aria-describedby={`editorial-${rule.id}-hint`} class="grid gap-x-6 gap-y-2 px-3 py-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center" data-testid={`editorial-${rule.id}`}>
          <div class="grid gap-0.5">
            <span id={`editorial-${rule.id}-label`} class="text-sm font-medium">{rule.label}</span>
            <span id={`editorial-${rule.id}-hint`} class="text-muted-foreground text-xs leading-snug">{rule.hint}</span>
          </div>
          <div class="flex flex-wrap gap-x-5 gap-y-1">
            {#each CONTENT_TYPE_IDS as type (type)}
              <div class="flex min-h-9 items-center gap-2">
                <Switch id={`editorial-${rule.id}-${type}`} bind:checked={editorialDraft[rule.id][type]} disabled={editorialBusy} />
                <Label for={`editorial-${rule.id}-${type}`} class="font-normal">{DEFAULT_CONTENT_TYPES[type].label}</Label>
              </div>
            {/each}
          </div>
        </div>
      {/each}
    </div>
    <div class="flex flex-wrap items-center justify-end gap-2">
      {#if editorialChanged}{@render unsaved()}{/if}
      <Button variant="ghost" size="sm" onclick={() => (editorialDraft = defaultEditorialSwitches())} disabled={editorialBusy}>Kembalikan bawaan</Button>
      <Button size="sm" variant={editorialChanged ? "default" : "outline"} onclick={saveEditorial} disabled={editorialBusy || !editorialChanged}>{editorialBusy ? "Menyimpan…" : "Simpan aturan"}</Button>
    </div>
  </FoldCard>

  <FoldCard title="Hak cipta per franchise" titleId="franchise-heading" note={franchiseRows.length ? `${franchiseRows.length} franchise` : "Belum ada"} data-testid="franchise-copyright"
    description="Baris © di caption diambil dari daftar ini, dari fakta terverifikasi, atau dari hasil pencarian web tentang karyanya. Selain itu dikosongkan, tidak ditebak.">
    {#if franchiseError}<Alert.Root variant="destructive"><Icon name="x-circle" /><Alert.Description>{franchiseError}</Alert.Description></Alert.Root>{/if}
    {#if !franchiseRows.length}
      <p class="text-muted-foreground text-sm">Belum ada. Tambahkan franchise yang hak ciptanya sudah Anda pastikan.</p>
    {:else}
      <ul class="box-flush divide-y">
        {#each franchiseRows as row, index (row.id)}
          <li class="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 px-3 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_auto]">
            <div class="grid gap-1.5 max-sm:col-span-full">
              <Label for={`franchise-${row.id}-match`} class="text-xs">Kata pencocok (pisahkan dengan koma)</Label>
              <Input id={`franchise-${row.id}-match`} bind:value={row.match} placeholder="Mis. Pokémon, Pokemon" aria-invalid={franchiseError && incompleteRow(row) ? "true" : undefined} />
            </div>
            <div class="grid gap-1.5">
              <Label for={`franchise-${row.id}-copyright`} class="text-xs">Baris hak cipta</Label>
              <Input id={`franchise-${row.id}-copyright`} bind:value={row.copyright} placeholder="Mis. © Pokémon/Nintendo/Creatures/GAME FREAK" aria-invalid={franchiseError && incompleteRow(row) ? "true" : undefined} />
            </div>
            <Button variant="ghost" size="icon" class="text-muted-foreground" aria-label={`Hapus franchise ${index + 1}`} onclick={() => (franchiseRows = franchiseRows.filter((item) => item.id !== row.id))} disabled={franchisesBusy}><Icon name="close" /></Button>
          </li>
        {/each}
      </ul>
    {/if}
    <div class="flex flex-wrap items-center justify-end gap-2">
      {#if franchisesChanged}{@render unsaved()}{/if}
      <Button variant="outline" size="sm" onclick={addFranchise} disabled={franchisesBusy}><Icon name="plus" />Tambah franchise</Button>
      <Button size="sm" variant={franchisesChanged ? "default" : "outline"} onclick={saveFranchises} disabled={franchisesBusy || !franchisesChanged}>{franchisesBusy ? "Menyimpan…" : "Simpan hak cipta"}</Button>
    </div>
  </FoldCard>
</div>

<Dialog.Root bind:open={editOpen} onOpenChange={(open) => { if (!open) saveError = ""; }}>
  <Dialog.Content class="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
    <form class="grid gap-6" onsubmit={handleSaveProfile} novalidate>
      <Dialog.Header>
        <Dialog.Title>Ubah profil caption</Dialog.Title>
        <Dialog.Description>Gaya dan susunan caption untuk {workspaceName}</Dialog.Description>
      </Dialog.Header>
      {#if saveError}<Alert.Root variant="destructive"><Icon name="x-circle" /><Alert.Description>{saveError}</Alert.Description></Alert.Root>{/if}
      <div class="grid gap-4 sm:grid-cols-12">
        <div class="grid gap-2 sm:col-span-8"><Label for="profile-name">Nama profil</Label><Input id="profile-name" bind:value={form.name} maxlength={120} placeholder="Contoh: Caption berita" /></div>
        <div class="grid gap-2 sm:col-span-4">
          <Label for="profile-language">Bahasa caption</Label>
          <NativeSelect.Root id="profile-language" class="w-full" bind:value={form.language}>
            {#each LANGUAGES as language (language.id)}<NativeSelect.Option value={language.id}>{language.label}</NativeSelect.Option>{/each}
          </NativeSelect.Root>
        </div>
        <div class="grid gap-2 sm:col-span-6"><Label for="profile-trigger">Trigger</Label><Input id="profile-trigger" class="font-mono uppercase" bind:value={form.trigger} maxlength={80} placeholder="Contoh: CAPTION" /></div>
        <div class="grid gap-2 sm:col-span-6"><Label for="profile-description">Deskripsi singkat</Label><Input id="profile-description" bind:value={form.description} maxlength={500} placeholder="Untuk apa profil ini dipakai" /></div>
        <div class="grid gap-2 sm:col-span-12">
          <Label for="profile-system-prompt">System prompt</Label>
          <Textarea id="profile-system-prompt" rows={10} class="font-mono" bind:value={form.systemPrompt} placeholder="Instruksi lengkap untuk AI: susunan caption, gaya, dan aturan fakta." />
          <p class="text-muted-foreground text-xs">Tulis <code class="bg-muted rounded px-1 font-mono">{"{{disclaimer}}"}</code> di tempat kalimat penafian harus muncul.</p>
        </div>
        <div class="grid gap-2 sm:col-span-4"><Label for="profile-format">Instruksi format</Label><Textarea id="profile-format" rows={3} bind:value={form.formatInstruction} /></div>
        <div class="grid gap-2 sm:col-span-4"><Label for="profile-style">Instruksi gaya</Label><Textarea id="profile-style" rows={3} bind:value={form.styleInstruction} /></div>
        <div class="grid gap-2 sm:col-span-4"><Label for="profile-footer">Instruksi penutup</Label><Textarea id="profile-footer" rows={3} bind:value={form.footerInstruction} /></div>
        <div class="grid gap-2 sm:col-span-12">
          <Label for="profile-disclaimer">Kalimat penafian</Label>
          <Input id="profile-disclaimer" bind:value={form.disclaimer} maxlength={300} placeholder="Contoh: Konten ini dibuat untuk informasi dan hiburan." />
          <p class="text-muted-foreground text-xs">Dipasang apa adanya sebelum hashtag di setiap caption. Kosongkan bila tidak perlu.</p>
        </div>
        <div class="sm:col-span-12">{@render promptPreview(assembled)}</div>
      </div>
      <Dialog.Footer>
        <Button type="button" variant="ghost" onclick={() => (editOpen = false)} disabled={isSaving}>Batal</Button>
        <Button type="submit" disabled={isSaving}>
          {#if isSaving}<Icon name="loader" class="animate-spin" />Menyimpan…{:else}<Icon name="check" />Simpan perubahan{/if}
        </Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
