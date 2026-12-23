<script lang="ts">
  import { page } from "$app/stores";
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import { assembleCaptionSystemPrompt } from "@ngomten/caption-engine";
  import { CONTENT_TYPE_IDS, DEFAULT_CONTENT_TYPES, type ContentTypeId } from "@ngomten/caption-engine/src/content-types";
  import { DEFAULT_WORK_KINDS, WORK_KIND_IDS, type WorkKindId } from "@ngomten/caption-engine/src/work-kinds";
  import { EDITORIAL_MAX_RETRIES, EDITORIAL_RULES, defaultEditorialSwitches, type EditorialSwitches } from "@ngomten/caption-engine/src/editorial-rules";
  import type { FranchiseCopyright } from "@ngomten/caption-engine/src/franchise-copyright";
  import { Switch } from "$lib/components/ui/switch/index.js";
  import { EMPTY_CAPTION_STYLE, normalizeCaptionStyle, sameCaptionStyle, type CaptionStyle } from "@ngomten/caption-engine/src/style";
  import CaptionStyleFields from "$lib/components/caption/CaptionStyleFields.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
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
  // Jenis karya (work-kinds.ts): how a caption is written per kind and its filler hashtags, per workspace.
  const kindDraft = $state<Record<WorkKindId, { guidance: string; hashtags: string }>>(untrack(() => Object.fromEntries(WORK_KIND_IDS.map((id) => [id, { guidance: data.kinds[id].guidance, hashtags: data.kinds[id].hashtags.join(" ") }])) as any));
  let kindsBusy = $state(false);
  async function saveKinds() {
    kindsBusy = true;
    try {
      const body = await request("/api/caption-rules", "PUT", { kinds: kindDraft });
      for (const id of WORK_KIND_IDS) kindDraft[id] = { guidance: body.kinds[id].guidance, hashtags: body.kinds[id].hashtags.join(" ") };
      toast.success("Preset jenis karya tersimpan.");
    } catch (err: any) { toast.error(err.message || "Preset jenis karya gagal disimpan."); } finally { kindsBusy = false; }
  }
  function resetKind(id: WorkKindId) {
    kindDraft[id] = { guidance: DEFAULT_WORK_KINDS[id].guidance, hashtags: DEFAULT_WORK_KINDS[id].hashtags.join(" ") };
  }
  async function savePresets() {
    presetsBusy = true;
    try {
      await request("/api/caption-rules", "PUT", { presets: presetDraft });
      toast.success("Preset tipe konten disimpan. Caption berikutnya memakainya.");
    } catch (err: any) { toast.error(err.message || "Preset gagal disimpan."); } finally { presetsBusy = false; }
  }
  function resetPreset(id: ContentTypeId) {
    presetDraft[id] = { headline: DEFAULT_CONTENT_TYPES[id].headline, caption: DEFAULT_CONTENT_TYPES[id].caption, tagline: DEFAULT_CONTENT_TYPES[id].tagline, category: DEFAULT_CONTENT_TYPES[id].category };
  }
  let bannedText = $state(untrack(() => data.rules.banned.join("\n")));
  let examples = $state<any[]>(untrack(() => [...data.rules.examples].reverse()));
  let rulesBusy = $state(false);
  async function saveBanned() {
    rulesBusy = true;
    try {
      const result = await request("/api/caption-rules", "PUT", { banned: bannedText.split("\n").map((line) => line.trim()).filter(Boolean) });
      bannedText = result.rules.banned.join("\n");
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
    <pre class="bg-muted mt-2 max-h-80 overflow-y-auto rounded-lg border p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap">{text}</pre>
  </details>
{/snippet}

<div data-slot="page" class="grid gap-6">
  <PageHeader title="Profil caption" description={`Gaya caption untuk ${workspaceName}: prompt, format, gaya bahasa, penutup, dan kalimat penafian. Profil yang dipakai berlaku untuk setiap caption baru di workspace ini. Provider AI (model, kunci, pencarian web) diatur App Admin.`}>
    {#snippet actions()}
      {#if profiles.length}<Button variant="outline" onclick={createStarter} disabled={busy === "new"}><Icon name="plus" />Profil baru</Button>{/if}
    {/snippet}
  </PageHeader>

  <Card.Root>
    <Card.Header>
      <Card.Title>Gaya awal di editor</Card.Title>
      <Card.Description>Nada, panjang, dan catatan untuk caption pertama dan isian awal di editor, menggantikan mode bawaan tipe konten (Berita untuk berita, Informatif untuk lainnya). Kosongkan agar mode itu yang dipakai. Prompt profil tidak berubah.</Card.Description>
    </Card.Header>
    <Card.Content>
      <CaptionStyleFields bind:style={styleDraft} idPrefix="profile-style" disabled={styleBusy}>
        {#snippet footer()}
          <div class="flex flex-wrap items-center justify-end gap-2">
            {#if styleChanged}<span class="text-muted-foreground me-auto inline-flex items-center gap-1.5 text-xs"><span class="size-2 rounded-full bg-amber-500" aria-hidden="true"></span>Belum disimpan</span>{/if}
            {#if savedStyle}<Button variant="ghost" size="sm" onclick={forgetStyle} disabled={styleBusy}>Hapus gaya</Button>{/if}
            <Button size="sm" onclick={saveStyle} disabled={styleBusy || !styleChanged}>{styleBusy ? "Menyimpan…" : "Simpan gaya"}</Button>
          </div>
        {/snippet}
      </CaptionStyleFields>
    </Card.Content>
  </Card.Root>

  <!-- What a new content's first caption does (workspace_prefs: firstCaption). -->
  <Card.Root>
    <Card.Header>
      <Card.Title id="first-caption-title">Caption pertama</Card.Title>
      <Card.Description>Saat konten baru dibuat, AI menulis 3 pilihan caption sekaligus. Tentukan apakah satu langsung dipakai, atau ketiganya ditampilkan untuk Anda pilih.</Card.Description>
    </Card.Header>
    <Card.Content class="grid gap-2">
      <div class="bg-muted grid h-9 max-w-sm grid-cols-2 rounded-lg p-[3px] max-sm:h-11" role="radiogroup" aria-labelledby="first-caption-title">
        {#each [["auto", "Pilih otomatis"], ["choose", "Tampilkan 3 pilihan"]] as const as [id, label] (id)}
          <button type="button" role="radio" aria-checked={firstCaption === id} disabled={savingFirst} data-testid={`first-caption-${id}`} onclick={() => void saveFirstCaption(id)} class="text-muted-foreground aria-checked:bg-background aria-checked:text-foreground rounded-md text-sm font-medium aria-checked:shadow-sm">{label}</button>
        {/each}
      </div>
      <p class="text-muted-foreground text-xs">{firstCaption === "auto"
        ? "AI memakai pilihan yang paling cocok. Dua lainnya tetap bisa dibuka di Caption."
        : "Ketiga pilihan terbuka di atas panel Caption begitu konten siap. Saran AI dipakai sementara supaya judul desain terisi, sampai Anda memilih."}</p>
    </Card.Content>
  </Card.Root>

  <Card.Root role="region" aria-labelledby="types-heading">
    <Card.Header>
      <Card.Title id="types-heading">Tipe konten</Card.Title>
      <Card.Description>Dipilih saat Buat konten (Berita, Reupload adegan, Fan / AI) dan bisa diubah di Caption → Opsi lain, atau ditulis di Referensi (“Tipe: berita”). Tiap tipe mengatur pola judul, aturan caption, dan tagline desain; badge kedua (Anime / Film) ikut Identitas.</Card.Description>
    </Card.Header>
    <Card.Content class="grid gap-4">
      {#each CONTENT_TYPE_IDS as id (id)}
        <fieldset class="grid gap-3 rounded-lg border p-3 sm:grid-cols-12" data-testid={`preset-${id}`}>
          <legend class="px-1 text-sm font-semibold">{DEFAULT_CONTENT_TYPES[id].label}</legend>
          <p class="text-muted-foreground -mt-1 text-xs sm:col-span-12">{DEFAULT_CONTENT_TYPES[id].hint}</p>
          <div class="grid gap-1.5 sm:col-span-6"><Label for={`preset-${id}-headline`}>Pola judul (instruksi untuk AI)</Label><Textarea id={`preset-${id}-headline`} rows={3} bind:value={presetDraft[id].headline} /></div>
          <div class="grid gap-1.5 sm:col-span-6"><Label for={`preset-${id}-caption`}>Aturan caption</Label><Textarea id={`preset-${id}-caption`} rows={3} bind:value={presetDraft[id].caption} /></div>
          <div class="grid gap-1.5 sm:col-span-4">
            <Label for={`preset-${id}-tagline`}>Tagline desain</Label>
            <Input id={`preset-${id}-tagline`} value={presetDraft[id].tagline ?? ""} placeholder="Kosong = tanpa tagline" disabled={presetDraft[id].tagline === null} oninput={(event) => (presetDraft[id].tagline = event.currentTarget.value)} />
            <label class="text-muted-foreground inline-flex items-center gap-2 text-xs"><input type="checkbox" class="accent-primary size-3.5" checked={presetDraft[id].tagline === null} onchange={(event) => (presetDraft[id].tagline = event.currentTarget.checked ? null : "")} />Pakai tagline brand (diatur di halaman Brand)</label>
          </div>
          <div class="flex items-end justify-end sm:col-span-8"><Button variant="ghost" size="sm" onclick={() => resetPreset(id)}>Kembalikan bawaan</Button></div>
        </fieldset>
      {/each}
      <div class="flex justify-end"><Button size="sm" onclick={savePresets} disabled={presetsBusy}>{presetsBusy ? "Menyimpan…" : "Simpan preset"}</Button></div>
    </Card.Content>
  </Card.Root>

  <Card.Root role="region" aria-labelledby="kinds-heading">
    <Card.Header>
      <Card.Title id="kinds-heading">Jenis karya</Card.Title>
      <Card.Description>Ditulis di Referensi (“Anime: Frieren”), dipilih di Caption → Opsi lain, atau ditebak dari teks bila kosong. Tiap jenis mengatur cara caption ditulis dan hashtag pengisi; blok data karya (Anime/Film, Studio, Genre/Status, Release) hanya untuk Anime dan Film. Badge kedua desain ikut jenisnya (Anime, Film, Series, Music, Game).</Card.Description>
    </Card.Header>
    <Card.Content class="grid gap-4">
      {#each WORK_KIND_IDS as id (id)}
        <fieldset class="grid gap-3 rounded-lg border p-3 sm:grid-cols-12" data-testid={`kind-${id}`}>
          <legend class="px-1 text-sm font-semibold">{DEFAULT_WORK_KINDS[id].label}</legend>
          <p class="text-muted-foreground -mt-1 text-xs sm:col-span-12">{DEFAULT_WORK_KINDS[id].hint}{DEFAULT_WORK_KINDS[id].dataBlock ? " · dengan blok data karya" : " · tanpa blok data karya"}{DEFAULT_WORK_KINDS[id].badge ? ` · badge ${DEFAULT_WORK_KINDS[id].badge}` : ""}</p>
          <div class="grid gap-1.5 sm:col-span-8"><Label for={`kind-${id}-guidance`}>Cara menulis caption (instruksi untuk AI)</Label><Textarea id={`kind-${id}-guidance`} rows={4} bind:value={kindDraft[id].guidance} /></div>
          <div class="grid gap-1.5 sm:col-span-4">
            <Label for={`kind-${id}-hashtags`}>Hashtag pengisi</Label>
            <Input id={`kind-${id}-hashtags`} bind:value={kindDraft[id].hashtags} placeholder="#jpop #musikjepang" />
            <span class="text-muted-foreground text-xs">Dipakai bila AI menulis kurang dari 5 hashtag. Pisahkan dengan spasi.</span>
          </div>
          <div class="flex items-end justify-end sm:col-span-12"><Button variant="ghost" size="sm" onclick={() => resetKind(id)}>Kembalikan bawaan</Button></div>
        </fieldset>
      {/each}
      <div class="flex justify-end"><Button size="sm" onclick={saveKinds} disabled={kindsBusy}>{kindsBusy ? "Menyimpan…" : "Simpan jenis karya"}</Button></div>
    </Card.Content>
  </Card.Root>

  <Card.Root role="region" aria-labelledby="rules-heading">
    <Card.Header>
      <Card.Title id="rules-heading">Gaya: larangan dan contoh yang disetujui</Card.Title>
      <Card.Description>Frasa di daftar ini tidak boleh ditulis AI; yang lolos ditandai "Frasa klise" di pilihan caption. Emoji hanya untuk nada Jenaka, penafian bahasa Inggris selalu dibuang. Contoh yang disetujui (dari "Tandai contoh bagus" di editor) dikirim ke AI sebagai acuan nada, maksimal 3 per caption, tipe yang sama didahulukan; contoh yang melanggar Aturan redaksi tidak dikirim.</Card.Description>
    </Card.Header>
    <Card.Content class="grid gap-5 lg:grid-cols-2">
      <div class="grid gap-2">
        <Label for="banned-phrases">Larangan (satu per baris)</Label>
        <Textarea id="banned-phrases" rows={10} bind:value={bannedText} class="font-mono text-xs" />
        <div class="flex flex-wrap items-center justify-end gap-2">
          <Button variant="ghost" size="sm" onclick={() => (bannedText = data.defaultBanned.join("\n"))}>Kembalikan bawaan</Button>
          <Button size="sm" onclick={saveBanned} disabled={rulesBusy}>{rulesBusy ? "Menyimpan…" : "Simpan larangan"}</Button>
        </div>
      </div>
      <div class="grid content-start gap-2">
        <p class="text-sm font-medium">Contoh yang disetujui ({examples.length})</p>
        {#if !examples.length}
          <p class="text-muted-foreground text-sm">Belum ada. Di editor, buka caption yang kamu anggap bagus lalu tekan "Tandai contoh bagus".</p>
        {:else}
          <ul class="grid gap-2">
            {#each examples as example (example.id)}
              <li class="bg-muted/50 grid gap-1 rounded-lg border p-3 text-sm">
                <div class="flex flex-wrap items-center gap-2">
                  {#if example.type}<Badge variant="secondary">{DEFAULT_CONTENT_TYPES[example.type as ContentTypeId]?.label ?? example.type}</Badge>{/if}
                  {#if example.kind}<Badge variant="outline">{DEFAULT_WORK_KINDS[example.kind as WorkKindId]?.label ?? example.kind}</Badge>{/if}
                  <span class="min-w-0 truncate font-medium">{example.headline || "(tanpa judul)"}</span>
                  <Button variant="ghost" size="sm" class="ms-auto" onclick={() => removeExample(example.id)}>Hapus</Button>
                </div>
                <p class="text-muted-foreground line-clamp-3 whitespace-pre-wrap">{example.caption}</p>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    </Card.Content>
  </Card.Root>

  <Card.Root role="region" aria-labelledby="editorial-heading" data-testid="editorial-rules">
    <Card.Header>
      <Card.Title id="editorial-heading">Aturan redaksi</Card.Title>
      <Card.Description>Caption ditulis seolah konten milik media sendiri. Larangan yang aktif dikirim ke AI; pilihan caption yang melanggar ditulis ulang otomatis (paling banyak {EDITORIAL_MAX_RETRIES} kali), lalu kalimat yang masih melanggar dibuang. Matikan per tipe konten bila perlu, misalnya kredit @akun untuk Fan / AI.</Card.Description>
    </Card.Header>
    <Card.Content class="grid gap-3">
      {#each EDITORIAL_RULES as rule (rule.id)}
        <div role="group" aria-labelledby={`editorial-${rule.id}-label`} aria-describedby={`editorial-${rule.id}-hint`} class="grid gap-3 rounded-lg border p-3 md:grid-cols-12 md:items-center" data-testid={`editorial-${rule.id}`}>
          <div class="grid gap-0.5 md:col-span-5">
            <span id={`editorial-${rule.id}-label`} class="text-sm font-medium">{rule.label}</span>
            <span id={`editorial-${rule.id}-hint`} class="text-muted-foreground text-xs leading-snug">{rule.hint}</span>
          </div>
          <div class="flex flex-wrap gap-x-5 gap-y-3 md:col-span-7 md:justify-end">
            {#each CONTENT_TYPE_IDS as type (type)}
              <div class="flex min-h-9 items-center gap-2">
                <Switch id={`editorial-${rule.id}-${type}`} bind:checked={editorialDraft[rule.id][type]} disabled={editorialBusy} />
                <Label for={`editorial-${rule.id}-${type}`} class="font-normal">{DEFAULT_CONTENT_TYPES[type].label}</Label>
              </div>
            {/each}
          </div>
        </div>
      {/each}
      <div class="flex flex-wrap items-center justify-end gap-2">
        {#if editorialChanged}<span class="text-muted-foreground me-auto inline-flex items-center gap-1.5 text-xs"><span class="size-2 rounded-full bg-amber-500" aria-hidden="true"></span>Belum disimpan</span>{/if}
        <Button variant="ghost" size="sm" onclick={() => (editorialDraft = defaultEditorialSwitches())} disabled={editorialBusy}>Kembalikan bawaan</Button>
        <Button size="sm" onclick={saveEditorial} disabled={editorialBusy || !editorialChanged}>{editorialBusy ? "Menyimpan…" : "Simpan aturan"}</Button>
      </div>
    </Card.Content>
  </Card.Root>

  <Card.Root role="region" aria-labelledby="franchise-heading" data-testid="franchise-copyright">
    <Card.Header>
      <Card.Title id="franchise-heading">Hak cipta per franchise</Card.Title>
      <Card.Description>Baris © di caption hanya diambil dari fakta terverifikasi, dari daftar ini (bila judul karya memuat salah satu kata pencocok), atau dari hasil pencarian web tentang karya itu sendiri. Selain itu dikosongkan, tidak ditebak.</Card.Description>
    </Card.Header>
    <Card.Content class="grid gap-3">
      {#if franchiseError}<Alert.Root variant="destructive"><Icon name="x-circle" /><Alert.Description>{franchiseError}</Alert.Description></Alert.Root>{/if}
      {#if !franchiseRows.length}
        <p class="text-muted-foreground text-sm">Belum ada. Tambahkan franchise yang hak ciptanya sudah Anda pastikan.</p>
      {:else}
        <ul class="grid gap-2">
          {#each franchiseRows as row, index (row.id)}
            <li class="grid gap-2 rounded-lg border p-3 sm:grid-cols-12 sm:items-end">
              <div class="grid gap-1.5 sm:col-span-4">
                <Label for={`franchise-${row.id}-match`} class="text-xs">Kata pencocok (pisahkan dengan koma)</Label>
                <Input id={`franchise-${row.id}-match`} bind:value={row.match} placeholder="Mis. Pokémon, Pokemon" aria-invalid={franchiseError && incompleteRow(row) ? "true" : undefined} />
              </div>
              <div class="grid gap-1.5 sm:col-span-7">
                <Label for={`franchise-${row.id}-copyright`} class="text-xs">Baris hak cipta</Label>
                <Input id={`franchise-${row.id}-copyright`} bind:value={row.copyright} placeholder="Mis. © Pokémon/Nintendo/Creatures/GAME FREAK" aria-invalid={franchiseError && incompleteRow(row) ? "true" : undefined} />
              </div>
              <div class="flex justify-end sm:col-span-1">
                <Button variant="ghost" size="icon" aria-label={`Hapus franchise ${index + 1}`} onclick={() => (franchiseRows = franchiseRows.filter((item) => item.id !== row.id))} disabled={franchisesBusy}><Icon name="trash" /></Button>
              </div>
            </li>
          {/each}
        </ul>
      {/if}
      <div class="flex flex-wrap items-center justify-end gap-2">
        {#if franchisesChanged}<span class="text-muted-foreground me-auto inline-flex items-center gap-1.5 text-xs"><span class="size-2 rounded-full bg-amber-500" aria-hidden="true"></span>Belum disimpan</span>{/if}
        <Button variant="outline" size="sm" onclick={addFranchise} disabled={franchisesBusy}><Icon name="plus" />Tambah franchise</Button>
        <Button size="sm" onclick={saveFranchises} disabled={franchisesBusy || !franchisesChanged}>{franchisesBusy ? "Menyimpan…" : "Simpan hak cipta"}</Button>
      </div>
    </Card.Content>
  </Card.Root>

  {#if profiles.length}
    <div class="grid gap-4">
      {#each profiles as prof (prof.id)}
        <Card.Root role="region" aria-label={`Caption profile ${prof.name}`}>
          <Card.Header class="flex flex-wrap items-start gap-3">
            <div class="grid min-w-0 gap-1.5">
              <div class="flex flex-wrap items-center gap-2">
                {#if prof.id === usedId}<Badge>Dipakai untuk caption</Badge>{/if}
                <Badge variant="secondary" class="font-mono uppercase">Trigger: {prof.trigger}</Badge>
                <span class="text-muted-foreground text-xs">{languageLabel(prof.language)} · versi {prof.version}</span>
              </div>
              <Card.Title class="text-lg">{prof.name}</Card.Title>
            </div>
            <div class="ml-auto flex gap-2">
              {#if prof.id !== usedId}<Button variant="ghost" onclick={() => useProfile(prof)} disabled={busy === prof.id}>Pakai profil ini</Button>{/if}
              <Button variant="outline" onclick={() => openEditModal(prof)}><Icon name="pen" />Ubah</Button>
            </div>
          </Card.Header>
          <Card.Content class="grid gap-4">
            {#if prof.description}<p class="text-muted-foreground text-sm">{prof.description}</p>{/if}
            <dl class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {#each [["Instruksi format", prof.formatInstruction], ["Instruksi gaya", prof.styleInstruction], ["Instruksi penutup", prof.footerInstruction], ["Kalimat penafian", prof.disclaimer]] as [label, value] (label)}
                <div class="bg-muted/50 grid content-start gap-1 rounded-lg border p-3">
                  <dt class="text-muted-foreground text-xs font-medium">{label}</dt>
                  <dd class="text-sm">{value || "–"}</dd>
                </div>
              {/each}
            </dl>
            {@render promptPreview(assembleCaptionSystemPrompt(prof))}
          </Card.Content>
        </Card.Root>
      {/each}
    </div>
  {:else}
    <Empty.Root class="border">
      <Empty.Header>
        <Empty.Media variant="icon"><Icon name="captions" /></Empty.Media>
        <Empty.Title>Belum ada caption profile</Empty.Title>
        <Empty.Description>Tanpa profil, caption memakai gaya standar. Buat profil awal lalu sesuaikan dengan suara media Anda.</Empty.Description>
      </Empty.Header>
      <Empty.Content><Button onclick={createStarter} disabled={busy === "new"}><Icon name="plus" />Buat profil awal</Button></Empty.Content>
    </Empty.Root>
  {/if}
</div>

<Dialog.Root bind:open={editOpen} onOpenChange={(open) => { if (!open) saveError = ""; }}>
  <Dialog.Content class="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
    <form class="grid gap-6" onsubmit={handleSaveProfile} novalidate>
      <Dialog.Header>
        <Dialog.Title>Ubah caption profile</Dialog.Title>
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
        <Button type="button" variant="outline" onclick={() => (editOpen = false)} disabled={isSaving}>Batal</Button>
        <Button type="submit" disabled={isSaving}>
          {#if isSaving}<Icon name="loader" class="animate-spin" />Menyimpan…{:else}<Icon name="check" />Simpan perubahan{/if}
        </Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
