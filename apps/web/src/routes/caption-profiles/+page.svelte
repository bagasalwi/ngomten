<script lang="ts">
  import { page } from "$app/stores";
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import { assembleCaptionSystemPrompt } from "@mokusocial/caption-engine";
  import { EMPTY_CAPTION_STYLE, normalizeCaptionStyle, sameCaptionStyle, type CaptionStyle } from "@mokusocial/caption-engine/src/style";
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

  // Gaya awal di editor (caption_style_defaults): the same store as the editor's "Ingat gaya ini".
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

<svelte:head><title>Profil caption · Mokusocial</title></svelte:head>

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
      <Button variant="outline" onclick={createStarter} disabled={busy === "new"}><Icon name="plus" />Profil baru</Button>
    {/snippet}
  </PageHeader>

  <Card.Root>
    <Card.Header>
      <Card.Title>Gaya awal di editor</Card.Title>
      <Card.Description>Nada, panjang, dan catatan yang sudah terisi saat anggota membuat caption. Anggota bisa menggantinya dari editor dengan “Ingat gaya ini”. Prompt profil tidak berubah.</Card.Description>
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
